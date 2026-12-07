# Raja Rani Chor Sipahi

## Game Setup, Product Specification, and Technical Architecture

**Document type:** Project architecture and implementation guide\
**Version:** 1.0\
**Date:** 7 December 2026\
**Target:** Browser-based real-time multiplayer party game

------------------------------------------------------------------------

## 1. Project overview

Raja Rani Chor Sipahi is a browser-based multiplayer recreation of the
childhood role-and-guessing game. Players can either:

1.  **Quick Play:** Join a public matchmaking queue and be grouped with
    available players.
2.  **Private Room:** Create a room and invite friends using a short
    room code or shareable link.

Each round assigns five secret roles:

-   Raja (King)
-   Rani (Queen)
-   Mantri (Minister)
-   Sipahi (Police)
-   Chor (Robber)

The Sipahi must identify the player assigned Chor. The server validates
the guess and calculates points. Scores accumulate across rounds, and
the player with the highest total score wins the match.

The implementation must preserve the secrecy of role assignments. The
server is authoritative: clients must never decide roles, validate
guesses, or calculate scores.

### Product goals

-   Fast entry into a game with minimal registration friction.
-   Reliable real-time state synchronization.
-   Fair random role assignment.
-   Private and public matchmaking.
-   Clear round transitions and score presentation.
-   Responsive desktop and mobile browser support.
-   Protection against role leakage, forged actions, and score
    manipulation.

### Initial release scope

**MVP includes:**

-   Guest nickname entry.
-   Quick Play matchmaking.
-   Private room creation and room-code joining.
-   Five active roles per round.
-   Lobby player list and ready status.
-   Server-side random role assignment.
-   Private role reveal.
-   Police guess submission.
-   Server-side scoring.
-   Match scoreboard and next-round flow.
-   Reconnection handling for temporary network interruptions.
-   Basic rate limiting and input validation.

**Later releases may add:**

-   Registered accounts and persistent profiles.
-   Friends list and invitations.
-   Spectator mode.
-   Chat, reactions, and emotes.
-   Multiple languages.
-   More game variants and configurable scoring.
-   Match history, achievements, and seasonal leaderboards.
-   Moderation tools and reporting.

------------------------------------------------------------------------

## 2. Rules and game design

### 2.1 Roles and default points

The following is a proposed initial scoring table. Keep the values in
configuration so they can be changed without rewriting game logic.

  Role     Meaning      Default points
  -------- ---------- ----------------
  Raja     King                  1,000
  Rani     Queen                   900
  Mantri   Minister                800
  Sipahi   Police                  500
  Chor     Robber                    0

The player receives the points associated with the role they were
assigned. The police may receive an additional outcome bonus or penalty,
depending on whether the guess is correct.

### 2.2 Recommended MVP round sequence

1.  The lobby reaches the required number of active players.
2.  The host or matchmaking service starts the round.
3.  The server randomly assigns each of the five roles to a different
    active player.
4.  Each player receives only their own role through a private server
    event.
5.  Raja, Rani, and Mantri are revealed according to the chosen reveal
    sequence.
6.  The Sipahi is identified and asked to name the Chor.
7.  The Sipahi submits one guess.
8.  The server checks the guess against the secret role assignment.
9.  The server calculates points and publishes the round result.
10. The match scoreboard is updated.
11. Players ready themselves for the next round.
12. The next round begins with a fresh role shuffle.

**Important rule clarification:** The current agreed gameplay concept is
that the Police/Sipahi identifies the Robber/Chor. The exact traditional
reveal sequence and any special Minister action have not yet been
confirmed. Keep those details configurable rather than hard-coding
assumptions.

### 2.3 Guessing and scoring policy

Recommended MVP policy:

-   Only the player assigned Sipahi can submit a guess.
-   The Sipahi gets one guess per round.
-   A guess must identify one of the other four active players.
-   A correct guess awards the configured correct-guess bonus.
-   An incorrect guess awards the configured incorrect-guess score,
    initially zero.
-   Role points are awarded separately from the guess bonus.
-   The server records the role points, guess outcome, bonus, and final
    round total separately.
-   All score changes are calculated once by the server and stored as an
    immutable round result.

Suggested initial configuration:

``` ts
export const GAME_RULES = {
  activePlayersPerRound: 5,
  roles: {
    RAJA: { points: 1000 },
    RANI: { points: 900 },
    MANTRI: { points: 800 },
    SIPAHI: { points: 500 },
    CHOR: { points: 0 },
  },
  policeGuess: {
    attempts: 1,
    correctBonus: 500,
    incorrectBonus: 0,
  },
  round: {
    lobbyCountdownSeconds: 10,
    roleRevealSeconds: 5,
    guessDurationSeconds: 30,
    resultDisplaySeconds: 10,
  },
} as const;
```

These are starting values for playtesting, not immutable rules.

### 2.4 Player count

The game requires five active players to fill the five roles.

Recommended initial behavior:

-   A match starts when five eligible players are available.
-   Private rooms may contain more than five connected players in a
    later version.
-   For the first MVP, cap a room at five players to keep the rules
    simple.
-   If supporting more than five people, use five active players per
    round and explicitly define what happens to remaining players:
    rotate them into the next round or let them spectate.
-   Do not silently assign duplicate roles.

### 2.5 Match and winner

A match consists of a configurable number of rounds. Recommended
default: five rounds.

At the end of the match:

-   Sum each player's round scores.
-   Sort by total score, descending.
-   Display the winner and final standings.
-   If two or more players tie, show a tie rather than inventing a
    hidden tiebreak rule.
-   Offer a rematch using the same room, with fresh role assignment.

------------------------------------------------------------------------

## 3. User journeys

### 3.1 First-time player

1.  Open the game website.
2.  Enter a nickname.
3.  Receive a temporary guest identity.
4.  Choose Quick Play or Private Room.
5.  Join a lobby.
6.  Mark Ready.
7.  Play the round.
8.  View the scoreboard.
9.  Continue or leave.

No password or account should be required for the MVP.

### 3.2 Quick Play

1.  Player selects **Quick Play**.
2.  Client sends a matchmaking request.
3.  Server validates the player and places them in a queue.
4.  Matchmaker groups five eligible players.
5.  Server creates a public game room.
6.  All five players receive a match-found event.
7.  Players enter the lobby and confirm readiness.
8.  Server starts the game when all required conditions are satisfied.

If a player cancels while queued, remove them from the queue. If a
player disconnects before the game starts, apply a short grace period
and then replace them or dissolve the incomplete match.

### 3.3 Private room

1.  Host selects **Create Private Room**.
2.  Server creates a room and generates a unique, hard-to-guess room
    code.
3.  Host sees the code and a shareable invite link.
4.  Friends enter the code or open the link.
5.  Server validates the room, capacity, and match state.
6.  Players join the lobby and mark Ready.
7.  Host starts the game when the room is eligible.

Room codes are identifiers, not authentication secrets. Apply rate
limits to code-guessing attempts. A private room should not appear in
public matchmaking.

------------------------------------------------------------------------

## 4. Functional requirements

  ID      Requirement                                       Priority
  ------- ------------------------------------------------- ----------
  FR-01   Create a guest player identity                    P0
  FR-02   Validate and store a nickname                     P0
  FR-03   Create a private room                             P0
  FR-04   Join a private room using a code                  P0
  FR-05   Join and leave Quick Play matchmaking             P0
  FR-06   Show lobby members and ready states               P0
  FR-07   Assign five unique roles randomly on the server   P0
  FR-08   Reveal each role only to its owner                P0
  FR-09   Accept a guess only from Sipahi                   P0
  FR-10   Validate and score the round on the server        P0
  FR-11   Display round and match leaderboards              P0
  FR-12   Support next round and rematch                    P0
  FR-13   Recover from temporary disconnects                P1
  FR-14   Provide basic moderation and room controls        P1
  FR-15   Persist registered-user match history             P2

### Non-functional requirements

-   **Consistency:** A room has one authoritative game state.
-   **Latency:** Aim for responsive interactions under normal network
    conditions; do not make correctness depend on a specific latency.
-   **Security:** Never expose all role assignments to every client.
-   **Availability:** A temporary client disconnect should not
    automatically destroy an active match.
-   **Scalability:** Keep matchmaking and room state separable so
    multiple server instances can be introduced.
-   **Accessibility:** Support keyboard navigation, readable contrast,
    and mobile-sized controls.
-   **Observability:** Log room lifecycle events, failures, disconnects,
    and scoring decisions without logging private secrets unnecessarily.

------------------------------------------------------------------------

## 5. Recommended technology stack

### 5.1 MVP stack

  -----------------------------------------------------------------------
  Layer                   Technology              Responsibility
  ----------------------- ----------------------- -----------------------
  Frontend                React + TypeScript +    Game UI and client
                          Vite                    state

  Styling                 Tailwind CSS            Responsive visual
                                                  system

  UI animation            Framer Motion           Role reveals and
                                                  transitions

  Backend                 Node.js + TypeScript +  API and application
                          Express                 services

  Real-time transport     Socket.IO               Lobby and game events

  Game state              Server-side in-memory   Live room state
                          state for local         
                          development; Redis when 
                          scaling                 

  Database                PostgreSQL              Players, rooms,
                                                  matches, rounds, score
                                                  records

  ORM                     Prisma                  Database schema and
                                                  migrations

  Cache / queue           Redis                   Matchmaking queue,
                                                  distributed presence,
                                                  room coordination

  Validation              Zod                     Validate API and socket
                                                  payloads

  Testing                 Vitest + Playwright     Unit, integration, and
                                                  browser tests

  Deployment              Vercel frontend +       Web delivery and
                          persistent Node.js      real-time server
                          hosting                 

  Monitoring              Structured logs and     Diagnostics
                          error monitoring        
  -----------------------------------------------------------------------

**Why not use serverless functions for the Socket.IO game server?** A
real-time game server needs persistent connections and coordinated room
state. Use a persistent Node.js service for Socket.IO. The frontend can
still be deployed to Vercel.

### 5.2 Alternative managed backend

Firebase can be used for guest authentication, persistent player data,
and other application features. However, the game engine should still
enforce role secrecy and scoring on a trusted server. Do not let clients
write their own roles or scores directly to the database.

For the first implementation, the recommended baseline is React +
Node.js + Socket.IO + PostgreSQL, with Redis introduced when
multi-instance coordination or matchmaking scale requires it.

------------------------------------------------------------------------

## 6. High-level architecture

``` mermaid
flowchart TB
    A[Browser Client: React] -->|HTTPS REST| B[Express API]
    A <-->|Socket.IO| C[Realtime Game Server]
    B --> D[(PostgreSQL)]
    C --> D
    C <--> E[(Redis)]
    F[Matchmaking Worker] <--> E
    F --> C
    G[Monitoring and Logs] --- B
    G --- C
    G --- F
```

### Component responsibilities

**React client** - Renders home, matchmaking, lobby, role reveal,
guessing, results, and scoreboard screens. - Maintains transient UI
state. - Sends player actions to the server. - Displays only the role
and information the server has authorized for that player. - Reconnects
and requests a fresh authorized state snapshot after a connection
interruption.

**Express API** - Creates guest sessions. - Creates private rooms. -
Validates room-code joins where HTTP endpoints are used. - Exposes
health checks and non-real-time metadata. - Does not independently
mutate active game state in a way that bypasses the game service.

**Realtime game server** - Authenticates socket sessions. - Tracks
player presence. - Handles lobby and game events. - Owns authoritative
room state. - Assigns roles and validates guesses. - Calculates
scores. - Emits public room updates and private player events.

**PostgreSQL** - Stores durable records: players, matches, rounds,
memberships, and score results. - Supports match history and
auditability.

**Redis** - Stores matchmaking queues and short-lived presence. -
Coordinates room ownership and distributed events when more than one
game-server instance is running. - May hold ephemeral room state if a
deliberate persistence/recovery strategy is implemented.

**Matchmaking worker** - Groups compatible queued players. - Creates
matches through the game service. - Handles queue expiry and cancelled
requests. - Must prevent the same player from entering multiple active
queues or matches.

------------------------------------------------------------------------

## 7. Frontend application structure

Suggested repository layout:

``` text
raja-rani-chor-sipahi/
├── apps/
│   ├── web/
│   │   ├── public/
│   │   └── src/
│   │       ├── app/
│   │       ├── pages/
│   │       │   ├── HomePage.tsx
│   │       │   ├── QuickPlayPage.tsx
│   │       │   ├── CreateRoomPage.tsx
│   │       │   ├── JoinRoomPage.tsx
│   │       │   ├── LobbyPage.tsx
│   │       │   ├── GamePage.tsx
│   │       │   └── ResultsPage.tsx
│   │       ├── components/
│   │       │   ├── CharacterCard.tsx
│   │       │   ├── PlayerCard.tsx
│   │       │   ├── RoomCode.tsx
│   │       │   ├── Timer.tsx
│   │       │   └── Scoreboard.tsx
│   │       ├── features/
│   │       │   ├── auth/
│   │       │   ├── matchmaking/
│   │       │   ├── lobby/
│   │       │   └── game/
│   │       ├── hooks/
│   │       ├── lib/
│   │       │   ├── api.ts
│   │       │   └── socket.ts
│   │       ├── store/
│   │       ├── types/
│   │       └── main.tsx
│   └── server/
│       └── src/
│           ├── api/
│           ├── auth/
│           ├── config/
│           ├── game/
│           │   ├── game.service.ts
│           │   ├── game.state.ts
│           │   ├── role-assignment.ts
│           │   ├── scoring.ts
│           │   ├── transitions.ts
│           │   └── rules.ts
│           ├── matchmaking/
│           ├── rooms/
│           ├── realtime/
│           │   ├── socket.ts
│           │   ├── handlers/
│           │   └── events.ts
│           ├── persistence/
│           ├── middleware/
│           ├── workers/
│           ├── utils/
│           └── index.ts
├── packages/
│   └── shared/
│       ├── src/
│       │   ├── events.ts
│       │   ├── schemas.ts
│       │   ├── types.ts
│       │   └── constants.ts
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
├── infra/
│   ├── docker/
│   └── deployment/
├── .env.example
├── package.json
├── pnpm-workspace.yaml
└── README.md
```

Keep shared event types and validation schemas in `packages/shared`. The
frontend must not import server-only game logic or secrets.

------------------------------------------------------------------------

## 8. Backend game state and state machine

### 8.1 Room state

A room should have a state machine rather than loosely related booleans.

``` ts
export type RoomStatus =
  | "WAITING"
  | "COUNTDOWN"
  | "ROLE_REVEAL"
  | "GUESSING"
  | "ROUND_RESULT"
  | "MATCH_RESULT"
  | "CLOSED";

export type Role =
  | "RAJA"
  | "RANI"
  | "MANTRI"
  | "SIPAHI"
  | "CHOR";

export interface RoomPlayer {
  playerId: string;
  nickname: string;
  socketId?: string;
  connected: boolean;
  ready: boolean;
  totalScore: number;
}

export interface RoomState {
  roomId: string;
  roomCode?: string;
  visibility: "PUBLIC" | "PRIVATE";
  status: RoomStatus;
  hostPlayerId: string;
  players: RoomPlayer[];
  roundNumber: number;
  maxRounds: number;
  currentRoundId?: string;
  createdAt: number;
}
```

Do not include the complete role map in a room snapshot sent to all
players.

### 8.2 Private role assignment

Store the role mapping only in server-owned game state or a protected
persistence record.

``` ts
export type RoleAssignment = Record<string, Role>;

export function assignRoles(
  playerIds: string[],
  secureShuffle: (items: string[]) => string[]
): RoleAssignment {
  const roles: Role[] = [
    "RAJA",
    "RANI",
    "MANTRI",
    "SIPAHI",
    "CHOR",
  ];

  if (playerIds.length !== roles.length) {
    throw new Error("Exactly five active players are required");
  }

  const shuffledPlayers = secureShuffle([...playerIds]);

  return Object.fromEntries(
    shuffledPlayers.map((playerId, index) => [
      playerId,
      roles[index],
    ])
  ) as RoleAssignment;
}
```

Use Node.js `crypto` for a cryptographically secure shuffle. Do not use
`Math.random()` for role assignment in production. The injected
`secureShuffle` parameter above is intended to make the assignment logic
testable.

### 8.3 State transitions

``` mermaid
stateDiagram-v2
    [*] --> WAITING
    WAITING --> COUNTDOWN: Players ready
    COUNTDOWN --> ROLE_REVEAL: Start round
    ROLE_REVEAL --> GUESSING: Reveal phase complete
    GUESSING --> ROUND_RESULT: Valid guess or timeout
    ROUND_RESULT --> ROLE_REVEAL: More rounds
    ROUND_RESULT --> MATCH_RESULT: Final round
    MATCH_RESULT --> WAITING: Rematch
    WAITING --> CLOSED: Host closes room
    MATCH_RESULT --> CLOSED: Room expires
```

The server validates every transition. A client cannot directly set a
room to `GUESSING` or `MATCH_RESULT`.

### 8.4 Guess validation

The server must check:

-   The room exists and is in `GUESSING`.
-   The requesting player belongs to the room.
-   The requesting player has the Sipahi role.
-   The player has not already guessed.
-   The target belongs to the same active round.
-   The target is not the Sipahi.
-   The target ID is valid.
-   The request is not a duplicate or replay.

Only after all checks pass should the server record the guess and
calculate the result.

------------------------------------------------------------------------

## 9. Real-time event contract

Use consistent event names and validate every payload with Zod or an
equivalent schema.

### Client-to-server events

  Event             Payload                    Purpose
  ----------------- -------------------------- -------------------------------------------
  `player:hello`    `{ nickname }`             Create or initialize guest session
  `queue:join`      `{ mode: "QUICK_PLAY" }`   Enter matchmaking
  `queue:leave`     `{}`                       Leave matchmaking
  `room:create`     `{}`                       Create private room
  `room:join`       `{ roomCode }`             Join private room
  `room:leave`      `{}`                       Leave current room
  `lobby:ready`     `{ ready: boolean }`       Update ready state
  `room:start`      `{}`                       Host requests game start
  `game:guess`      `{ targetPlayerId }`       Sipahi submits guess
  `round:ready`     `{}`                       Player indicates readiness for next round
  `match:rematch`   `{}`                       Request a rematch

### Server-to-client events

  --------------------------------------------------------------------------------
  Event                   Payload                          Visibility
  ----------------------- -------------------------------- -----------------------
  `session:ready`         `{ playerId, sessionToken }`     Private

  `queue:status`          `{ status, position? }`          Private

  `match:found`           `{ roomId }`                     Room members

  `room:state`            Sanitized lobby/game state       Room members

  `player:joined`         Public player details            Room members

  `player:left`           `{ playerId }`                   Room members

  `game:your-role`        `{ role, roundNumber }`          Only that player

  `game:public-reveal`    `{ playerId, role }`             Room members, only when
                                                           rules permit

  `game:guess-result`     `{ correct, guessedPlayerId }`   Room members

  `round:result`          Sanitized result and scores      Room members

  `match:result`          Final leaderboard                Room members

  `error:message`         `{ code, message }`              Requesting player
  --------------------------------------------------------------------------------

Never broadcast `game:your-role` to the whole Socket.IO room. Emit it
directly to the authorized player's socket or authenticated private
channel.

### Event handling rules

-   Every action must be authenticated and authorized.
-   Validate payload shape and length.
-   Rate-limit repeated actions.
-   Make state-changing actions idempotent where possible.
-   Reject stale actions using round IDs or action IDs.
-   Do not trust player IDs supplied in a payload when the identity can
    be derived from the authenticated socket session.
-   Return structured error codes rather than raw stack traces.

------------------------------------------------------------------------

## 10. Database design

Use PostgreSQL for durable data. A suggested logical schema follows.

### 10.1 Tables

**players** - `id` UUID primary key - `nickname` VARCHAR -
`guest_token_hash` VARCHAR, nullable for later account migration -
`created_at` TIMESTAMP - `last_seen_at` TIMESTAMP

**matches** - `id` UUID primary key - `mode` ENUM (`QUICK_PLAY`,
`PRIVATE`) - `status` VARCHAR - `room_code` VARCHAR, nullable and unique
while active - `host_player_id` UUID - `max_rounds` INTEGER -
`created_at` TIMESTAMP - `ended_at` TIMESTAMP, nullable

**match_players** - `match_id` UUID - `player_id` UUID - `seat_number`
INTEGER - `joined_at` TIMESTAMP - `left_at` TIMESTAMP, nullable -
Composite primary key: (`match_id`, `player_id`)

**rounds** - `id` UUID primary key - `match_id` UUID - `round_number`
INTEGER - `status` VARCHAR - `started_at` TIMESTAMP - `ended_at`
TIMESTAMP, nullable - Unique constraint: (`match_id`, `round_number`)

**round_roles** - `round_id` UUID - `player_id` UUID - `role` VARCHAR -
Composite primary key: (`round_id`, `player_id`) - Unique constraint:
(`round_id`, `role`)

**guesses** - `id` UUID primary key - `round_id` UUID -
`sipahi_player_id` UUID - `target_player_id` UUID - `is_correct`
BOOLEAN - `created_at` TIMESTAMP - Unique constraint: (`round_id`,
`sipahi_player_id`)

**score_entries** - `id` UUID primary key - `round_id` UUID -
`player_id` UUID - `role_points` INTEGER - `guess_bonus` INTEGER -
`total_points` INTEGER - `created_at` TIMESTAMP - Unique constraint:
(`round_id`, `player_id`)

### 10.2 Data protection

Role assignments are sensitive during an active round. Do not expose
them through public API responses, generic room queries, analytics
events, or client-side state stores. Persist them only where necessary,
restrict database access, and ensure the API returns only authorized
role data.

Use database transactions when finalizing a round so guesses, score
entries, and round status cannot become partially committed.

------------------------------------------------------------------------

## 11. API endpoints

Use REST for session setup and non-real-time operations. Use Socket.IO
for live gameplay.

  Method   Endpoint                  Purpose
  -------- ------------------------- ------------------------------
  `POST`   `/api/v1/guest/session`   Create guest session
  `POST`   `/api/v1/rooms`           Create private room
  `POST`   `/api/v1/rooms/join`      Join room by code
  `GET`    `/api/v1/rooms/:roomId`   Get authorized room snapshot
  `GET`    `/api/v1/health`          Health check
  `GET`    `/api/v1/ready`           Readiness check

The room snapshot endpoint must apply the same role-visibility rules as
socket events. Do not return the full secret role mapping.

Example room creation response:

``` json
{
  "roomId": "server-generated-uuid",
  "roomCode": "K7P4QX",
  "inviteUrl": "https://game.example.com/join/K7P4QX"
}
```

Generate codes with a cryptographically secure random generator, use a
sufficiently large alphabet, enforce uniqueness, and expire codes when
the room closes.

------------------------------------------------------------------------

## 12. Security and fair-play design

### Essential protections

1.  **Server-authoritative roles:** Role assignment happens only on the
    server.
2.  **Private role delivery:** Each player receives only their own role.
3.  **Server-authoritative scoring:** Ignore any score values sent by
    clients.
4.  **Authenticated socket actions:** Associate socket connections with
    server-issued guest sessions.
5.  **Room authorization:** A player may only act in rooms they have
    joined.
6.  **Guess authorization:** Only Sipahi may submit a guess.
7.  **Replay protection:** Reject duplicate guesses and stale round
    actions.
8.  **Rate limiting:** Protect guest-session creation, room-code
    attempts, and socket actions.
9.  **Nickname validation:** Enforce length limits and sanitize display
    output.
10. **Transport security:** Use HTTPS and WSS in production.
11. **Secret management:** Keep database credentials, signing keys, and
    other secrets on the server.
12. **CORS restrictions:** Allow only the expected production and
    development origins.
13. **Abuse handling:** Provide a way to remove disruptive players from
    private rooms and report abuse in public games.

### Guest identity

For the MVP:

-   Generate a random player UUID.
-   Issue a cryptographically random session token.
-   Store only a hash of the token where practical.
-   Use a secure, HttpOnly cookie for browser sessions where the
    deployment architecture supports it.
-   Do not use a nickname as proof of identity.
-   Revalidate the session when a socket reconnects.

### Disconnect policy

Recommended initial policy:

-   Mark the player disconnected immediately.
-   Keep their seat reserved for a short grace period, such as 30
    seconds.
-   Allow the same authenticated player to reconnect.
-   Do not reveal their role to another player during reconnection.
-   If Sipahi disconnects during the guess phase, pause briefly and then
    apply a documented timeout rule.
-   If a player leaves permanently, finish or cancel the round according
    to a deterministic policy. Never silently reassign roles mid-round.

------------------------------------------------------------------------

## 13. UI and visual direction

### Theme

Use a playful Indian royal-court theme, inspired by the original paper
game:

-   Deep royal blue, maroon, and warm gold.
-   Palace-inspired panels and decorative borders.
-   Distinct illustrated character cards.
-   Large readable role names and point values.
-   Subtle animations rather than excessive effects.
-   Responsive layouts for phones, tablets, and desktop.

Avoid making the game UI visually cluttered. The current player's role,
the active action, and the round timer should always be clear.

### Main screens

1.  **Home:** Game title, Quick Play, Create Private Room, Join with
    Code.
2.  **Guest entry:** Nickname field and continue action.
3.  **Private room:** Room code, copy invite link, player list.
4.  **Quick Play:** Searching state, cancel action, queue feedback.
5.  **Lobby:** Player seats, ready indicators, host start control.
6.  **Role reveal:** Private character card and role points.
7.  **Reveal phase:** Publicly revealed roles, if permitted by final
    rules.
8.  **Police guessing:** Candidate player cards and countdown.
9.  **Round result:** Correct/incorrect result and points earned.
10. **Leaderboard:** Cumulative score, rank, and next-round action.
11. **Match result:** Winner, final standings, rematch, return home.

### Accessibility

-   Do not communicate roles through color alone.
-   Provide text labels and accessible names for controls.
-   Support keyboard navigation.
-   Respect reduced-motion preferences.
-   Use clear focus indicators and adequate contrast.
-   Make timers readable and announce important state changes
    accessibly.

------------------------------------------------------------------------

## 14. Local development setup

### Prerequisites

Install:

-   Node.js LTS
-   pnpm
-   Git
-   Docker Desktop or Docker Engine
-   PostgreSQL and Redis (or run both through Docker Compose)

Check versions:

``` bash
node --version
pnpm --version
git --version
docker --version
```

### Suggested package scripts

Root `package.json`:

``` json
{
  "name": "raja-rani-chor-sipahi",
  "private": true,
  "packageManager": "pnpm@10",
  "scripts": {
    "dev": "pnpm --parallel --filter web --filter server dev",
    "build": "pnpm -r build",
    "lint": "pnpm -r lint",
    "typecheck": "pnpm -r typecheck",
    "test": "pnpm -r test",
    "db:migrate": "pnpm --filter server prisma migrate dev",
    "db:generate": "pnpm --filter server prisma generate"
  }
}
```

Pin the actual pnpm version used by the project rather than relying on
an unpinned package-manager version.

### Environment variables

Create `.env.example`:

``` dotenv
NODE_ENV=development

WEB_ORIGIN=http://localhost:5173
API_PORT=4000
API_BASE_URL=http://localhost:4000

DATABASE_URL=postgresql://game_user:game_password@localhost:5432/raja_game
REDIS_URL=redis://localhost:6379

SESSION_SECRET=replace_with_a_long_random_secret
ROOM_CODE_SECRET=replace_with_a_different_long_random_secret

LOG_LEVEL=debug
```

Create a local `.env` from this example and replace every placeholder.
Never commit `.env`.

### Docker Compose for local services

``` yaml
services:
  postgres:
    image: postgres:16
    container_name: rrcs-postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: game_user
      POSTGRES_PASSWORD: game_password
      POSTGRES_DB: raja_game
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U game_user -d raja_game"]
      interval: 5s
      timeout: 3s
      retries: 10

  redis:
    image: redis:7-alpine
    container_name: rrcs-redis
    restart: unless-stopped
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 10

volumes:
  postgres_data:
  redis_data:
```

For local development only, the example credentials are acceptable. Use
generated secrets and managed credentials in production.

### Initial setup sequence

``` bash
# 1. Create and enter the project
mkdir raja-rani-chor-sipahi
cd raja-rani-chor-sipahi

# 2. Initialize Git
git init

# 3. Enable pnpm through Corepack, if available
corepack enable

# 4. Create the workspace structure
mkdir -p apps/web apps/server packages/shared prisma tests infra

# 5. Create environment configuration
cp .env.example .env

# 6. Start local infrastructure
docker compose up -d

# 7. Install dependencies after workspace package files are created
pnpm install

# 8. Generate Prisma client and run migrations
pnpm db:generate
pnpm db:migrate

# 9. Start frontend and backend
pnpm dev
```

The commands assume the workspace manifests, application package files,
Prisma schema, and source files have been created. They are not a
one-command scaffold by themselves.

### Suggested dependencies

Frontend:

``` bash
pnpm --filter web add react react-dom socket.io-client zod
pnpm --filter web add -D vite typescript tailwindcss @vitejs/plugin-react
```

Backend:

``` bash
pnpm --filter server add express socket.io zod dotenv cors helmet
pnpm --filter server add @prisma/client
pnpm --filter server add -D prisma typescript tsx vitest
```

Shared package:

``` bash
pnpm --filter shared add zod
```

Add Redis client and Socket.IO Redis adapter when distributed deployment
is implemented.

------------------------------------------------------------------------

## 15. Testing strategy

### Unit tests

Test the game rules independently of Socket.IO:

-   Role assignment always creates exactly five unique roles.
-   Every player gets exactly one role.
-   Role assignment is not predictable from player order.
-   Invalid player counts are rejected.
-   Only Sipahi can guess.
-   Sipahi cannot guess themselves.
-   Duplicate guesses are rejected.
-   Correct and incorrect guesses produce the configured scores.
-   Score totals are deterministic.
-   Invalid state transitions are rejected.

### Integration tests

Test the server and persistence layer:

-   Create private room.
-   Join with a valid code.
-   Reject invalid and expired codes.
-   Reject a full room.
-   Create and cancel matchmaking queue entries.
-   Match exactly five eligible players.
-   Verify role secrecy across socket connections.
-   Verify only Sipahi can submit a guess.
-   Verify a round result is stored exactly once.
-   Verify a disconnected player can reconnect within the grace period.

### End-to-end tests

Use Playwright with five independent browser contexts:

1.  Open five clients.
2.  Create a private room in client one.
3.  Join the other four clients.
4.  Mark all players Ready.
5.  Start the game.
6.  Verify each client sees only its own role.
7.  Identify the Sipahi client in the test harness.
8.  Submit a correct guess.
9.  Verify all clients see the same public result.
10. Verify the scoreboard totals.
11. Start another round and verify fresh roles.

Also test incorrect guesses, timeout, disconnect, reconnect, and
simultaneous actions.

### Security tests

-   Attempt to read another player's role.
-   Attempt to submit a guess as a non-Sipahi player.
-   Attempt duplicate guess submissions.
-   Attempt to join a private room without a valid code.
-   Attempt to reuse a session token after expiry.
-   Attempt to send malformed or oversized socket payloads.
-   Attempt to spoof player IDs and score values.

These tests should fail safely without leaking role assignments or
internal errors.

------------------------------------------------------------------------

## 16. Deployment architecture

### MVP deployment

``` mermaid
flowchart TB
    U[Players' Browsers] --> CDN[Frontend Hosting / CDN]
    U -->|HTTPS and WSS| GAME[Persistent Node.js Game Service]
    GAME --> DB[(Managed PostgreSQL)]
    GAME --> REDIS[(Managed Redis)]
    WORKER[Matchmaking Worker] --> REDIS
    WORKER --> GAME
    GAME --> OBS[Logs and Error Monitoring]
```

Suggested deployment split:

-   **Frontend:** Vercel or another static frontend host.
-   **Backend:** Persistent Node.js service on a platform that supports
    WebSockets.
-   **Database:** Managed PostgreSQL.
-   **Redis:** Managed Redis when required.
-   **Domain:** One public game domain, with API and WebSocket routing
    configured clearly.

### Production requirements

-   Configure HTTPS and WSS.
-   Configure frontend origin allowlists.
-   Set environment variables in the hosting platform.
-   Use database migrations as part of controlled releases.
-   Configure health and readiness endpoints.
-   Set request and socket timeouts appropriately.
-   Use a process manager or platform restart policy.
-   Configure structured logs and error reporting.
-   Back up PostgreSQL.
-   Set room and guest-session expiry policies.
-   Verify WebSocket proxy support and idle timeout behavior.

### Scaling beyond one game server

For multiple Node.js instances:

-   Use the Socket.IO Redis adapter for cross-instance room broadcasts.
-   Use a shared matchmaking queue in Redis.
-   Ensure a room has one authoritative owner or use a carefully
    designed distributed coordination mechanism.
-   Do not assume in-memory room state is shared between instances.
-   Use database transactions and idempotency keys for durable result
    finalization.
-   Plan recovery for a game-server crash during an active round.

Start with one persistent game-server instance. Introduce horizontal
scaling only after the room ownership and recovery model is implemented
and tested.

------------------------------------------------------------------------

## 17. Matchmaking design

### Queue model

A queue entry should include:

-   `playerId`
-   `queuedAt`
-   `region` (optional, for future use)
-   `gameMode`
-   `status`

### Matchmaking algorithm

1.  Validate the player session.
2.  Reject if the player is already in a room or queue.
3.  Add the player to the queue.
4.  Find five eligible players.
5.  Atomically reserve those players.
6.  Create a public room and match record.
7.  Notify the selected players.
8.  Remove reserved players from the queue.
9.  Release reservations if match creation fails.

For the MVP, use a single queue and no skill rating. Later, add
region-aware queues and latency-aware matching if the player population
justifies it.

### Queue edge cases

-   Player cancels while being selected.
-   Player disconnects while queued.
-   Two workers attempt to reserve the same player.
-   A match is created but one player does not join.
-   Queue has fewer than five players for a long time.

Use atomic Redis operations or a transactional queue strategy to prevent
duplicate assignment. Show a useful waiting state rather than creating
incomplete matches silently.

------------------------------------------------------------------------

## 18. Operational rules and edge cases

Define these before public launch:

  -----------------------------------------------------------------------
  Situation                           Recommended behavior
  ----------------------------------- -----------------------------------
  Host leaves private lobby           Transfer host to the earliest
                                      remaining eligible player or close
                                      room

  Player leaves lobby                 Remove player and update readiness

  Player disconnects in a round       Reserve seat during grace period

  Sipahi disconnects during guess     Pause briefly, then apply timeout
                                      policy

  Guess timer expires                 Apply configured no-guess outcome

  Player submits two guesses          Accept first valid guess only

  Room code collision                 Generate a new code

  Private room becomes empty          Close after a short expiry period

  Quick Play queue is too small       Keep players queued and allow
                                      cancellation

  Match ends in a tie                 Display tied winners

  Server restarts                     Recover persisted match state where
                                      supported, otherwise close safely
                                      and explain the interruption
  -----------------------------------------------------------------------

The server must use its own clock for deadlines. Client timers are
visual indicators only.

------------------------------------------------------------------------

## 19. Development roadmap

### Phase 0 --- Rules and design

-   Confirm exact traditional reveal sequence.
-   Confirm Minister's role.
-   Confirm whether Raja and Rani are revealed before the guess.
-   Confirm scoring and guess bonuses.
-   Confirm number of rounds per match.
-   Approve initial UI direction.

**Exit condition:** A written, unambiguous ruleset.

### Phase 1 --- Project foundation

-   Initialize monorepo and TypeScript configuration.
-   Create React frontend and Express server.
-   Configure Socket.IO.
-   Add PostgreSQL and Prisma.
-   Add Docker Compose.
-   Add shared event types and schemas.
-   Add health checks and logging.

**Exit condition:** Frontend connects to backend and database migrations
run successfully.

### Phase 2 --- Rooms and lobby

-   Guest session.
-   Private room creation.
-   Room-code joining.
-   Player list.
-   Ready state.
-   Host controls.
-   Disconnect and reconnect basics.

**Exit condition:** Five browser clients can join one private room and
see consistent lobby state.

### Phase 3 --- Core game engine

-   State machine.
-   Secure role shuffle.
-   Private role delivery.
-   Reveal phase.
-   Police guess.
-   Server-side scoring.
-   Round result and scoreboard.

**Exit condition:** Five clients can complete a full round without role
leakage or inconsistent scoring.

### Phase 4 --- Quick Play

-   Matchmaking queue.
-   Atomic player reservation.
-   Match creation.
-   Queue cancellation.
-   Player disconnect handling.

**Exit condition:** Five independent clients can be matched into a
public game.

### Phase 5 --- UX and quality

-   Character artwork and animations.
-   Mobile responsive design.
-   Sound and accessibility.
-   Error and reconnect states.
-   Playwright tests.
-   Security and load tests.

**Exit condition:** A stable, usable game on desktop and mobile
browsers.

### Phase 6 --- Production release

-   Production hosting.
-   Domain and TLS.
-   Database backups.
-   Monitoring and alerts.
-   Rate limits and abuse controls.
-   Staged beta with friends.
-   Fix issues before opening public matchmaking.

------------------------------------------------------------------------

## 20. Acceptance criteria for the MVP

The MVP is ready for a controlled beta when:

-   A player can enter using a guest nickname.
-   A player can create a private room and share its code.
-   Four other players can join that room.
-   Five players can become Ready and start a round.
-   The server assigns all five roles uniquely and randomly.
-   Each player sees only their own secret role.
-   Only Sipahi can submit a guess.
-   The server validates the target and calculates the result.
-   All players see the same round result and scoreboard.
-   The match can proceed to another round.
-   Quick Play can group five available players.
-   Invalid and duplicate actions are rejected.
-   A temporary disconnect can be recovered within the defined grace
    period.
-   Automated tests cover the core rules, role secrecy, scoring, and
    room lifecycle.

------------------------------------------------------------------------

## 21. Decisions to finalize before implementation

The following are deliberately left configurable or open because they
affect the actual childhood rules:

1.  **Minister's role:** Does Mantri simply receive their role points,
    or do they have a special action?
2.  **Reveal order:** Which characters reveal themselves, and in what
    order?
3.  **Police information:** Does Sipahi know only their own role, or
    receive any additional clue?
4.  **Guess result:** What exactly happens to the Police and Robber when
    the guess is right or wrong?
5.  **Scoring:** Are the default role points and proposed 500-point
    correct-guess bonus acceptable?
6.  **Player count:** Should the first release require exactly five
    players, or support more people with rotation?
7.  **Match length:** Should a match contain five rounds, or continue
    until players choose to stop?
8.  **Spectators:** Should extra players be allowed to watch private
    rooms?

**Recommended implementation defaults:** Five active players, five
rounds, guest nicknames, no spectator mode in the first MVP,
server-authoritative scoring, and configurable role/reveal rules.

Do not block the technical foundation on cosmetic decisions, but
finalize the rules before implementing the complete round engine.

------------------------------------------------------------------------

## 22. Immediate implementation checklist

-   [ ] Confirm the rules and scoring.
-   [ ] Choose the repository name and create the monorepo.
-   [ ] Create the React frontend.
-   [ ] Create the Node.js + Socket.IO backend.
-   [ ] Add shared TypeScript types and Zod schemas.
-   [ ] Start PostgreSQL and Redis locally.
-   [ ] Add Prisma schema and first migration.
-   [ ] Implement guest sessions.
-   [ ] Implement private rooms and lobby.
-   [ ] Implement the server-authoritative game state machine.
-   [ ] Implement private role assignment and delivery.
-   [ ] Implement guessing and scoring.
-   [ ] Implement Quick Play matchmaking.
-   [ ] Add automated five-client tests.
-   [ ] Deploy a private beta.

## 23. Final architecture recommendation

Build the first version as a TypeScript monorepo with React, Express,
Socket.IO, PostgreSQL, and Prisma. Use Redis for matchmaking and
distributed coordination when needed. Keep the game engine independent
from the transport layer so its rules can be unit-tested without browser
clients.

The most important architectural principle is **server authority with
private role delivery**. If this is correct from the beginning, private
rooms, public matchmaking, reconnects, leaderboards, and future game
variants can be added without compromising the fairness of the game.
