# Raja Rani Chor Sipahi

Browser-based real-time 5-player multiplayer party game built from [raja-rani-chor-sipahi-architecture.md](./raja-rani-chor-sipahi-architecture.md).

## Workspace Layout

- `packages/shared` — Shared TypeScript types, role metadata, `GAME_RULES`, Zod validation schemas, and Socket.IO event contracts.
- `apps/server` — Authoritative Node.js + Express + Socket.IO game server (crypto role assignment, state machine, scoring, private rooms, Quick Play matchmaking, rate limiting).
- `apps/web` — React + Vite + Tailwind CSS + Framer Motion royal-court UI.
- `prisma/schema.prisma` — PostgreSQL schema ready for durable persistence.
- `infra/docker/docker-compose.yml` — Local PostgreSQL 16 and Redis 7 services.

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Build the shared package:
   ```bash
   npm run build --workspace=@rrcs/shared
   ```
3. Run tests:
   ```bash
   npm test
   ```
4. Start both server (`http://localhost:4000`) and web client (`http://localhost:5173`):
   ```bash
   npm run dev:server
   npm run dev:web
   ```

To test 5 players locally on one machine, open five browser tabs to `http://localhost:5173` (guest sessions use per-tab `sessionStorage` so each tab acts as an independent player).
