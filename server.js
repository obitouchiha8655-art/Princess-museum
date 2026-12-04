const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 2 * 1024 * 1024,
  cors: { origin: true, methods: ['GET', 'POST'] },
  pingInterval: 25000,
  pingTimeout: 20000
});
const PORT = process.env.PORT || 10000;
const rooms = new Map();
const ALLOWED_COLLECTIONS = new Set(['chat', 'frames', 'tv']);

app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_req, res) => res.json({ ok: true, service: 'princess-museum' }));
app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

function cleanRoom(value) {
  return String(value || 'princess-museum').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'princess-museum';
}
function getRoom(id) {
  if (!rooms.has(id)) rooms.set(id, { peers: new Map(), collections: new Map(), subscriptions: new Map() });
  return rooms.get(id);
}
function emitRoomState(roomId) {
  const room = getRoom(roomId);
  io.to(roomId).emit('room:state', [...room.peers.entries()].map(([id, p]) => ({ id, presence: p.presence })));
}
function snapshotFor(room, collection, id) {
  const rows = room.collections.get(collection) || new Map();
  if (id) return { collection, id, data: rows.get(id) || null };
  return { collection, id: null, docs: [...rows.entries()].map(([docId, data]) => ({ id: docId, data })) };
}

io.on('connection', socket => {
  socket.on('room:join', (payload = {}, ack) => {
    const roomId = cleanRoom(payload.roomId);
    const room = getRoom(roomId);
    if (socket.data.roomId && socket.data.roomId !== roomId) {
      const old = getRoom(socket.data.roomId);
      old.peers.delete(socket.id);
      socket.leave(socket.data.roomId);
      emitRoomState(socket.data.roomId);
    }
    if (!room.peers.has(socket.id) && room.peers.size >= 2) {
      if (typeof ack === 'function') ack({ ok: false, error: 'This room already has two players.' });
      socket.emit('room:full');
      return;
    }
    socket.data.roomId = roomId;
    socket.join(roomId);
    room.peers.set(socket.id, { role: payload.role === 'T' ? 'T' : 'R', name: String(payload.name || 'Player').slice(0, 16), presence: null });
    emitRoomState(roomId);
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('presence', (payload = {}) => {
    const roomId = cleanRoom(payload.roomId);
    if (!socket.data.roomId || socket.data.roomId !== roomId) return;
    const room = getRoom(roomId);
    const peer = room.peers.get(socket.id);
    if (!peer || !payload.presence) return;
    const p = payload.presence;
    peer.presence = {
      x: Number(p.x) || 0, z: Number(p.z) || 0, yaw: Number(p.yaw) || 0,
      role: peer.role, name: peer.name
    };
    emitRoomState(roomId);
  });

  socket.on('db:subscribe', (payload = {}) => {
    const roomId = cleanRoom(payload.roomId);
    const collection = String(payload.collection || '');
    if (socket.data.roomId !== roomId || !ALLOWED_COLLECTIONS.has(collection)) return;
    const id = payload.id ? String(payload.id).slice(0, 100) : null;
    const room = getRoom(roomId);
    socket.emit('db:snapshot', snapshotFor(room, collection, id));
  });

  socket.on('db:set', (payload = {}, ack) => {
    const roomId = cleanRoom(payload.roomId);
    const collection = String(payload.collection || '');
    const id = String(payload.id || '').slice(0, 100);
    if (socket.data.roomId !== roomId || !ALLOWED_COLLECTIONS.has(collection) || !id) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Invalid room or data collection.' });
      return;
    }
    const room = getRoom(roomId);
    let rows = room.collections.get(collection);
    if (!rows) { rows = new Map(); room.collections.set(collection, rows); }
    const data = payload.data && typeof payload.data === 'object' ? payload.data : {};
    if (collection === 'chat') {
      data.n = String(data.n || 'Player').slice(0, 16);
      data.x = String(data.x || '').slice(0, 300);
      data.t = Number(data.t) || Date.now();
      data.r = data.r === 'T' ? 'T' : 'R';
      if (!data.x.trim()) { if (typeof ack === 'function') ack({ ok: false, error: 'Empty message.' }); return; }
    }
    if (collection === 'tv') {
      data.videoId = String(data.videoId || '').slice(0, 11);
      if (!/^[A-Za-z0-9_-]{11}$/.test(data.videoId)) { if (typeof ack === 'function') ack({ ok: false, error: 'Invalid YouTube video ID.' }); return; }
      data.playing = !!data.playing;
      data.at = Math.max(0, Number(data.at) || 0);
      data.updatedAt = Number(data.updatedAt) || Date.now();
    }
    if (collection === 'frames') {
      data.url = String(data.url || '');
      if (!data.url.startsWith('data:image/')) { if (typeof ack === 'function') ack({ ok: false, error: 'Only image uploads are accepted.' }); return; }
      if (data.url.length > 1_500_000) { if (typeof ack === 'function') ack({ ok: false, error: 'Image is too large. Choose a smaller image.' }); return; }
    }
    rows.set(id, data);
    const update = snapshotFor(room, collection, id);
    io.to(roomId).emit('db:snapshot', update);
    if (collection === 'chat') io.to(roomId).emit('db:snapshot', snapshotFor(room, collection, null));
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('disconnect', () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = getRoom(roomId);
    room.peers.delete(socket.id);
    emitRoomState(roomId);
    // Remove empty rooms to keep the small in-memory service tidy.
    if (room.peers.size === 0) setTimeout(() => {
      const current = rooms.get(roomId);
      if (current && current.peers.size === 0) rooms.delete(roomId);
    }, 5 * 60 * 1000);
  });
});

server.listen(PORT, '0.0.0.0', () => console.log(`Princess Museum server listening on ${PORT}`));
