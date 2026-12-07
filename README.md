# Raja Rani Chor Sipahi (v1 LAN Party Edition)

Browser-based real-time 5-player multiplayer party game inspired by [raja-rani-chor-sipahi-architecture.md](./raja-rani-chor-sipahi-architecture.md).

## Workspace Layout

- `packages/shared` — Shared TypeScript types, role metadata, `GAME_RULES`, Zod validation schemas, and Socket.IO event contracts.
- `apps/server` — Authoritative Node.js + Express + Socket.IO LAN game server (crypto role shuffle, chit picking, state machine, scoring, Royal Spyglass power-up, AI practice bots, rate limiting, and zero external database dependencies for v1).
- `apps/web` — React + Vite + Tailwind CSS + Framer Motion UI, scannable LAN QR join, Hold-to-Peek chits, and lazy-loaded 5-player test lab (`/sandbox`).

## Local & LAN Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Build packages:
   ```bash
   npm run build
   ```
3. Run tests:
   ```bash
   npm test
   ```
4. Start both server (`0.0.0.0:4000`) and Vite frontend (`http://localhost:5173`):
   ```bash
   npm run dev
   ```

Friends on the same Wi-Fi or mobile hotspot can scan the room's QR code to join directly (`http://<LAN-IP>:5173/join/<CODE>` in dev, or `http://<LAN-IP>:4000/join/<CODE>` when running `npm start` on the server).
