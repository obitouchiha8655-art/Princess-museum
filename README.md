# My Princess Birthday Special — Render Multiplayer Edition

A two-player 3D romantic museum game. This version removes all Claude-specific APIs and uses an Express + Socket.IO server.

## Deploy on Render from GitHub

1. Upload the entire contents of this folder to a new GitHub repository. Keep `server.js`, `package.json`, `render.yaml`, and the `public` folder at the repository root.
2. In Render, choose **New → Blueprint** and connect the repository (Render reads `render.yaml`), or choose **New → Web Service**.
3. For a manual Web Service use: Runtime `Node`; Build Command `npm install`; Start Command `npm start`.
4. Wait for the deploy to finish and open the `onrender.com` URL.
5. Choose Ritesh or Tanvi. Copy the same page URL and send it to the other player. Both players must open the same URL including the same `?room=` value.

## Room links

The default room is `princess-museum`. You can create another room by adding a query parameter, for example `https://YOUR-SERVICE.onrender.com/?room=our-special-room`. Share the exact same room link with the other player. A room allows up to two connected players.

## Features in this build

- Four original museum rooms, romantic decor, mobile movement/look controls, and 3D avatars.
- Real-time player presence and movement via Socket.IO.
- Live chat and emoji insertion.
- Shared photo frames for small image uploads while the server process is running.
- Shared YouTube video selection and playback-state synchronization (YouTube may block embedding for some videos; autoplay may require a tap).
- Local music file playback remains local to the device; it is not streamed to the other player.

## Important hosting notes

- This is a small two-player prototype. Room/chat/photo/TV state is held in server memory. It is not permanent storage and can reset when Render restarts or redeploys the service.
- Render free web services can sleep after inactivity, so the first visit may take a little time to wake. WebSocket clients reconnect automatically.
- Uploaded gallery photos are shared as temporary in-memory data; use external object storage or a persistent database for permanent photos and chat history.
- YouTube playback is synchronized as closely as browser autoplay and YouTube's embed rules allow. Both people may need to tap the player once to allow playback.
- This server is intentionally limited to two players per room and does not include user accounts or private-room passwords. Do not put sensitive information in chat.

## Run locally

Requires Node.js 20+.

```bash
npm install
npm start
```

Open `http://localhost:10000`.
