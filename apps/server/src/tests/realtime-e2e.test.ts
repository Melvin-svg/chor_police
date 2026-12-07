import { afterEach, describe, expect, it } from "vitest";
import { io as ioc, type Socket } from "socket.io-client";
import {
  GAME_RULES,
  SOCKET_EVENTS,
  type ClientToServerEvents,
  type ErrorPayload,
  type MatchResultPayload,
  type PublicRoomState,
  type RoundResultPayload,
  type SecretCluePayload,
  type ServerToClientEvents,
  type YourRolePayload,
} from "@rrcs/shared";
import { createServerApp, type AppInstance } from "../index.js";

type TestClient = Socket<ServerToClientEvents, ClientToServerEvents>;

function waitForEvent<T>(socket: TestClient, event: keyof ServerToClientEvents): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for event: ${String(event)}`));
    }, 5000);
    socket.once(event, ((payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    }) as never);
  });
}

async function connectPlayer(
  baseUrl: string,
  nickname: string
): Promise<{
  socket: TestClient;
  playerId: string;
  sessionToken: string;
}> {
  const socket: TestClient = ioc(baseUrl, {
    transports: ["websocket"],
    forceNew: true,
  });

  await new Promise<void>((resolve, reject) => {
    socket.once("connect", () => resolve());
    socket.once("connect_error", (err) => reject(err));
  });
  const sessionPromise = waitForEvent<{
    playerId: string;
    sessionToken: string;
    nickname: string;
  }>(socket, SOCKET_EVENTS.SERVER.SESSION_READY);

  socket.emit(SOCKET_EVENTS.CLIENT.PLAYER_HELLO, { nickname });
  const session = await sessionPromise;
  return { socket, playerId: session.playerId, sessionToken: session.sessionToken };
}

describe("5-client realtime game flow & security", () => {
  const instances: AppInstance[] = [];
  const clients: TestClient[] = [];

  // Speed up timers for integration tests while restoring defaults afterward
  const originalCountdown = GAME_RULES.round.lobbyCountdownSeconds;
  const originalReveal = GAME_RULES.round.roleRevealSeconds;
  const originalGuess = GAME_RULES.round.guessDurationSeconds;

  afterEach(async () => {
    (GAME_RULES.round as { lobbyCountdownSeconds: number }).lobbyCountdownSeconds =
      originalCountdown;
    (GAME_RULES.round as { roleRevealSeconds: number }).roleRevealSeconds = originalReveal;
    (GAME_RULES.round as { guessDurationSeconds: number }).guessDurationSeconds = originalGuess;

    for (const c of clients) {
      c.disconnect();
    }
    clients.length = 0;

    for (const inst of instances) {
      await new Promise<void>((resolve) => inst.httpServer.close(() => resolve()));
      inst.io.close();
    }
    instances.length = 0;
  });

  async function startTestServer(): Promise<{ app: AppInstance; baseUrl: string }> {
    const app = createServerApp("*");
    instances.push(app);
    await new Promise<void>((resolve) => {
      app.httpServer.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = app.httpServer.address();
    if (!addr || typeof addr === "string") {
      throw new Error("Expected numeric port");
    }
    return { app, baseUrl: `http://127.0.0.1:${addr.port}` };
  }

  it("completes a private 5-player round with strict role secrecy and guess authorization", async () => {
    (GAME_RULES.round as { lobbyCountdownSeconds: number }).lobbyCountdownSeconds = 0.05;
    (GAME_RULES.round as { roleRevealSeconds: number }).roleRevealSeconds = 0.05;

    const { baseUrl } = await startTestServer();

    const p1 = await connectPlayer(baseUrl, "RajaHost");
    const p2 = await connectPlayer(baseUrl, "PlayerTwo");
    const p3 = await connectPlayer(baseUrl, "PlayerThree");
    const p4 = await connectPlayer(baseUrl, "PlayerFour");
    const p5 = await connectPlayer(baseUrl, "PlayerFive");
    const all = [p1, p2, p3, p4, p5];
    clients.push(...all.map((p) => p.socket));

    const latestState = new Map<string, PublicRoomState>();
    const myRoles = new Map<string, YourRolePayload>();
    const roleEventsCount = new Map<string, number>();

    for (const p of all) {
      roleEventsCount.set(p.playerId, 0);
      p.socket.on(SOCKET_EVENTS.SERVER.ROOM_STATE, (state) => {
        // Security check: room:state must never contain roleAssignment
        expect((state as unknown as Record<string, unknown>).roleAssignment).toBeUndefined();
        latestState.set(p.playerId, state);
      });
      p.socket.on(SOCKET_EVENTS.SERVER.GAME_YOUR_ROLE, (rolePayload) => {
        myRoles.set(p.playerId, rolePayload);
        roleEventsCount.set(p.playerId, (roleEventsCount.get(p.playerId) ?? 0) + 1);
      });
    }

    // Host creates private room
    const createdStatePromise = waitForEvent<PublicRoomState>(
      p1.socket,
      SOCKET_EVENTS.SERVER.ROOM_STATE
    );
    p1.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_CREATE, { maxRounds: 2 });
    const createdState = await createdStatePromise;
    expect(createdState.roomCode).toHaveLength(6);

    const roomCode = createdState.roomCode!;

    // Join remaining 4 players
    for (const p of [p2, p3, p4, p5]) {
      const joinedPromise = waitForEvent<PublicRoomState>(
        p.socket,
        SOCKET_EVENTS.SERVER.ROOM_STATE
      );
      p.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_JOIN, { roomCode });
      await joinedPromise;
    }

    // Reject a 6th player trying to join full room
    const p6 = await connectPlayer(baseUrl, "Intruder");
    clients.push(p6.socket);
    const fullErrorPromise = waitForEvent<ErrorPayload>(
      p6.socket,
      SOCKET_EVENTS.SERVER.ERROR_MESSAGE
    );
    p6.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_JOIN, { roomCode });
    const fullError = await fullErrorPromise;
    expect(fullError.code).toBe("ROOM_FULL");

    // All 5 players mark ready
    for (const p of all) {
      p.socket.emit(SOCKET_EVENTS.CLIENT.LOBBY_READY, { ready: true });
    }
    await new Promise((r) => setTimeout(r, 50));

    // Host starts match; wait for GUESSING state
    const guessingPromises = all.map(
      (p) =>
        new Promise<PublicRoomState>((resolve) => {
          const handler = (s: PublicRoomState) => {
            if (s.status === "GUESSING") {
              p.socket.off(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
              resolve(s);
            }
          };
          p.socket.on(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
        })
    );

    p1.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_START, {});
    await Promise.all(guessingPromises);

    // Verify every player got exactly ONE private role event and all 5 roles are unique
    const assignedRoles = all.map((p) => {
      expect(roleEventsCount.get(p.playerId)).toBe(1);
      return myRoles.get(p.playerId)!.role;
    });
    expect(new Set(assignedRoles).size).toBe(5);

    const sipahi = all.find((p) => myRoles.get(p.playerId)!.role === "SIPAHI")!;
    const chor = all.find((p) => myRoles.get(p.playerId)!.role === "CHOR")!;
    const raja = all.find((p) => myRoles.get(p.playerId)!.role === "RAJA")!;

    // Security check: Non-Sipahi cannot submit a guess
    const nonSipahiErrPromise = waitForEvent<ErrorPayload>(
      raja.socket,
      SOCKET_EVENTS.SERVER.ERROR_MESSAGE
    );
    raja.socket.emit(SOCKET_EVENTS.CLIENT.GAME_GUESS, { targetPlayerId: chor.playerId });
    const nonSipahiErr = await nonSipahiErrPromise;
    expect(nonSipahiErr.code).toBe("FORBIDDEN");

    // Security check: Sipahi cannot guess themselves
    const selfGuessErrPromise = waitForEvent<ErrorPayload>(
      sipahi.socket,
      SOCKET_EVENTS.SERVER.ERROR_MESSAGE
    );
    sipahi.socket.emit(SOCKET_EVENTS.CLIENT.GAME_GUESS, { targetPlayerId: sipahi.playerId });
    const selfGuessErr = await selfGuessErrPromise;
    expect(selfGuessErr.code).toBe("INVALID_TARGET");

    // Valid guess by Sipahi
    const roundResultPromises = all.map((p) =>
      waitForEvent<RoundResultPayload>(p.socket, SOCKET_EVENTS.SERVER.ROUND_RESULT)
    );
    sipahi.socket.emit(SOCKET_EVENTS.CLIENT.GAME_GUESS, { targetPlayerId: chor.playerId });
    const results = await Promise.all(roundResultPromises);

    for (const res of results) {
      expect(res.isCorrect).toBe(true);
      expect(res.chorPlayerId).toBe(chor.playerId);
      const sipahiScore = res.scores.find((s) => s.playerId === sipahi.playerId)!;
      expect(sipahiScore.roundTotal).toBe(1000);
    }

    // Duplicate guess must be rejected
    const dupErrPromise = waitForEvent<ErrorPayload>(
      sipahi.socket,
      SOCKET_EVENTS.SERVER.ERROR_MESSAGE
    );
    sipahi.socket.emit(SOCKET_EVENTS.CLIENT.GAME_GUESS, { targetPlayerId: chor.playerId });
    const dupErr = await dupErrPromise;
    expect(dupErr.code).toBe("INVALID_STATE");
  });

  it("matches 5 Quick Play players into a public room automatically", async () => {
    const { baseUrl } = await startTestServer();

    const players = await Promise.all([
      connectPlayer(baseUrl, "QP1"),
      connectPlayer(baseUrl, "QP2"),
      connectPlayer(baseUrl, "QP3"),
      connectPlayer(baseUrl, "QP4"),
      connectPlayer(baseUrl, "QP5"),
    ]);
    clients.push(...players.map((p) => p.socket));

    const matchFoundPromises = players.map((p) =>
      waitForEvent<{ roomId: string }>(p.socket, SOCKET_EVENTS.SERVER.MATCH_FOUND)
    );

    for (const p of players) {
      p.socket.emit(SOCKET_EVENTS.CLIENT.QUEUE_JOIN, { mode: "QUICK_PLAY" });
    }

    const matches = await Promise.all(matchFoundPromises);
    const roomIds = new Set(matches.map((m) => m.roomId));
    expect(roomIds.size).toBe(1);
  });

  it("allows a disconnected player to reconnect and recover room state + private role", async () => {
    (GAME_RULES.round as { lobbyCountdownSeconds: number }).lobbyCountdownSeconds = 0.05;
    (GAME_RULES.round as { roleRevealSeconds: number }).roleRevealSeconds = 0.05;

    const { baseUrl } = await startTestServer();
    const players = await Promise.all([
      connectPlayer(baseUrl, "Rec1"),
      connectPlayer(baseUrl, "Rec2"),
      connectPlayer(baseUrl, "Rec3"),
      connectPlayer(baseUrl, "Rec4"),
      connectPlayer(baseUrl, "Rec5"),
    ]);
    clients.push(...players.map((p) => p.socket));

    const createdPromise = waitForEvent<PublicRoomState>(
      players[0].socket,
      SOCKET_EVENTS.SERVER.ROOM_STATE
    );
    players[0].socket.emit(SOCKET_EVENTS.CLIENT.ROOM_CREATE, {});
    const created = await createdPromise;

    for (const p of players.slice(1)) {
      const joined = waitForEvent<PublicRoomState>(p.socket, SOCKET_EVENTS.SERVER.ROOM_STATE);
      p.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_JOIN, { roomCode: created.roomCode! });
      await joined;
    }

    for (const p of players) {
      p.socket.emit(SOCKET_EVENTS.CLIENT.LOBBY_READY, { ready: true });
    }
    await new Promise((r) => setTimeout(r, 40));

    const player2RolePromise = waitForEvent<YourRolePayload>(
      players[1].socket,
      SOCKET_EVENTS.SERVER.GAME_YOUR_ROLE
    );

    const guessingPromise = new Promise<void>((resolve) => {
      const handler = (s: PublicRoomState) => {
        if (s.status === "GUESSING") {
          players[0].socket.off(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
          resolve();
        }
      };
      players[0].socket.on(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
    });

    players[0].socket.emit(SOCKET_EVENTS.CLIENT.ROOM_START, {});
    const [, player2OriginalRole] = await Promise.all([guessingPromise, player2RolePromise]);
    expect(player2OriginalRole).not.toBeNull();

    // Disconnect player 2 and reconnect with same sessionToken
    players[1].socket.disconnect();
    await new Promise((r) => setTimeout(r, 50));

    const reconnectedSocket: TestClient = ioc(baseUrl, {
      transports: ["websocket"],
      forceNew: true,
      auth: { sessionToken: players[1].sessionToken },
    });
    clients.push(reconnectedSocket);

    const resyncedRolePromise = waitForEvent<YourRolePayload>(
      reconnectedSocket,
      SOCKET_EVENTS.SERVER.GAME_YOUR_ROLE
    );
    const resyncedStatePromise = waitForEvent<PublicRoomState>(
      reconnectedSocket,
      SOCKET_EVENTS.SERVER.ROOM_STATE
    );

    const [resyncedRole, resyncedState] = await Promise.all([
      resyncedRolePromise,
      resyncedStatePromise,
    ]);

    expect(resyncedRole.role).toBe(player2OriginalRole!.role);
    expect(resyncedState.roomId).toBe(created.roomId);
    expect(resyncedState.status).toBe("GUESSING");
  });

  it("supports solo practice in a private room filled with AI bots", async () => {
    (GAME_RULES.round as { lobbyCountdownSeconds: number }).lobbyCountdownSeconds = 0.05;
    (GAME_RULES.round as { roleRevealSeconds: number }).roleRevealSeconds = 0.05;
    (GAME_RULES.round as { guessDurationSeconds: number }).guessDurationSeconds = 1.5;

    const { baseUrl } = await startTestServer();
    const host = await connectPlayer(baseUrl, "SoloHost");
    clients.push(host.socket);

    const createdPromise = waitForEvent<PublicRoomState>(
      host.socket,
      SOCKET_EVENTS.SERVER.ROOM_STATE
    );
    host.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_CREATE, { maxRounds: 1 });
    await createdPromise;

    const filledPromise = waitForEvent<PublicRoomState>(
      host.socket,
      SOCKET_EVENTS.SERVER.ROOM_STATE
    );
    host.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_FILL_BOTS, {});
    const filled = await filledPromise;
    expect(filled.players).toHaveLength(5);
    expect(filled.players.filter((p) => p.isBot)).toHaveLength(4);

    host.socket.emit(SOCKET_EVENTS.CLIENT.LOBBY_READY, { ready: true });
    await new Promise((r) => setTimeout(r, 40));

    let myRole: YourRolePayload | null = null;
    host.socket.on(SOCKET_EVENTS.SERVER.GAME_YOUR_ROLE, (r) => {
      myRole = r;
    });

    const guessingPromise = new Promise<PublicRoomState>((resolve) => {
      const handler = (s: PublicRoomState) => {
        if (s.status === "GUESSING") {
          host.socket.off(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
          resolve(s);
        }
      };
      host.socket.on(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
    });

    const roundResultPromise = waitForEvent<RoundResultPayload>(
      host.socket,
      SOCKET_EVENTS.SERVER.ROUND_RESULT
    );

    host.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_START, {});
    const guessingState = await guessingPromise;
    expect(myRole).not.toBeNull();

    // If host drew SIPAHI, submit guess; otherwise wait for AI bot SIPAHI to guess automatically
    if (myRole!.role === "SIPAHI") {
      const target = guessingState.players.find((p) => p.playerId !== host.playerId)!;
      host.socket.emit(SOCKET_EVENTS.CLIENT.GAME_GUESS, { targetPlayerId: target.playerId });
    }

    const roundResult = await roundResultPromise;
    expect(roundResult.scores).toHaveLength(5);
  });

  it("supports tactile chit picking, secret Sipahi spyglass clue, and target-score match victory", async () => {
    (GAME_RULES.round as { lobbyCountdownSeconds: number }).lobbyCountdownSeconds = 0.05;
    (GAME_RULES.round as { roleRevealSeconds: number }).roleRevealSeconds = 0.25;

    const { baseUrl } = await startTestServer();
    const players = await Promise.all([
      connectPlayer(baseUrl, "Chit1"),
      connectPlayer(baseUrl, "Chit2"),
      connectPlayer(baseUrl, "Chit3"),
      connectPlayer(baseUrl, "Chit4"),
      connectPlayer(baseUrl, "Chit5"),
    ]);
    clients.push(...players.map((p) => p.socket));

    const myRoles = new Map<string, YourRolePayload>();
    for (const p of players) {
      p.socket.on(SOCKET_EVENTS.SERVER.GAME_YOUR_ROLE, (r) => myRoles.set(p.playerId, r));
    }

    const createdPromise = waitForEvent<PublicRoomState>(
      players[0].socket,
      SOCKET_EVENTS.SERVER.ROOM_STATE
    );
    players[0].socket.emit(SOCKET_EVENTS.CLIENT.ROOM_CREATE, {
      winCondition: "TARGET_SCORE",
      targetScore: 1000,
      wrongGuessRule: "CHOR_STEALS_SIPAHI",
    });
    const created = await createdPromise;

    for (const p of players.slice(1)) {
      const joined = waitForEvent<PublicRoomState>(p.socket, SOCKET_EVENTS.SERVER.ROOM_STATE);
      p.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_JOIN, { roomCode: created.roomCode! });
      await joined;
    }

    for (const p of players) {
      p.socket.emit(SOCKET_EVENTS.CLIENT.LOBBY_READY, { ready: true });
    }
    await new Promise((r) => setTimeout(r, 40));

    const revealPromise = new Promise<void>((resolve) => {
      const handler = (s: PublicRoomState) => {
        if (s.status === "ROLE_REVEAL") {
          players[0].socket.off(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
          resolve();
        }
      };
      players[0].socket.on(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
    });

    const guessingPromise = new Promise<void>((resolve) => {
      const handler = (s: PublicRoomState) => {
        if (s.status === "GUESSING") {
          players[0].socket.off(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
          resolve();
        }
      };
      players[0].socket.on(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
    });

    players[0].socket.emit(SOCKET_EVENTS.CLIENT.ROOM_START, {});
    await revealPromise;

    // Players manually pick chits 0..4
    for (let i = 0; i < players.length; i++) {
      players[i].socket.emit(SOCKET_EVENTS.CLIENT.GAME_PICK_CHIT, { chitIndex: i });
    }

    await guessingPromise;
    expect(myRoles.size).toBe(5);

    const sipahi = players.find((p) => myRoles.get(p.playerId)!.role === "SIPAHI")!;
    const chor = players.find((p) => myRoles.get(p.playerId)!.role === "CHOR")!;

    // Secret Sipahi clue easter egg clears one innocent player
    const cluePromise = waitForEvent<SecretCluePayload>(
      sipahi.socket,
      SOCKET_EVENTS.SERVER.GAME_SECRET_CLUE
    );
    sipahi.socket.emit(SOCKET_EVENTS.CLIENT.GAME_SECRET_CLUE, {});
    const clue = await cluePromise;
    expect(clue.clearedPlayerId).not.toBe(chor.playerId);
    expect(clue.clearedPlayerId).not.toBe(sipahi.playerId);

    // Sipahi catches Chor -> hits 1000 targetScore -> ends match with awards!
    const matchResultPromise = waitForEvent<MatchResultPayload>(
      players[0].socket,
      SOCKET_EVENTS.SERVER.MATCH_RESULT
    );
    sipahi.socket.emit(SOCKET_EVENTS.CLIENT.GAME_GUESS, { targetPlayerId: chor.playerId });
    for (const p of players) {
      p.socket.emit(SOCKET_EVENTS.CLIENT.ROUND_READY, {});
    }
    const matchResult = await matchResultPromise;
    expect(matchResult.roundsPlayed).toBe(1);
    expect(matchResult.awards.length).toBeGreaterThan(0);

    // Check /api/v1/network-info endpoint
    const netRes = await fetch(`${baseUrl}/api/v1/network-info`);
    expect(netRes.ok).toBe(true);
    const netJson = (await netRes.json()) as { port: number; lanUrls: string[] };
    expect(Array.isArray(netJson.lanUrls)).toBe(true);
  });

  it("frees all 5 players when host closes a room mid-round and supports guessing emotes", async () => {
    (GAME_RULES.round as { lobbyCountdownSeconds: number }).lobbyCountdownSeconds = 0.05;
    (GAME_RULES.round as { roleRevealSeconds: number }).roleRevealSeconds = 0.05;

    const { baseUrl } = await startTestServer();
    const players = await Promise.all([
      connectPlayer(baseUrl, "Lab1"),
      connectPlayer(baseUrl, "Lab2"),
      connectPlayer(baseUrl, "Lab3"),
      connectPlayer(baseUrl, "Lab4"),
      connectPlayer(baseUrl, "Lab5"),
    ]);
    clients.push(...players.map((p) => p.socket));

    const createdPromise = waitForEvent<PublicRoomState>(
      players[0].socket,
      SOCKET_EVENTS.SERVER.ROOM_STATE
    );
    players[0].socket.emit(SOCKET_EVENTS.CLIENT.ROOM_CREATE, {});
    const created = await createdPromise;

    for (const p of players.slice(1)) {
      const joined = waitForEvent<PublicRoomState>(p.socket, SOCKET_EVENTS.SERVER.ROOM_STATE);
      p.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_JOIN, { roomCode: created.roomCode! });
      await joined;
    }

    for (const p of players) {
      p.socket.emit(SOCKET_EVENTS.CLIENT.LOBBY_READY, { ready: true });
    }
    await new Promise((r) => setTimeout(r, 40));

    const guessingPromise = new Promise<void>((resolve) => {
      const handler = (s: PublicRoomState) => {
        if (s.status === "GUESSING") {
          players[0].socket.off(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
          resolve();
        }
      };
      players[0].socket.on(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
    });

    players[0].socket.emit(SOCKET_EVENTS.CLIENT.ROOM_START, {});
    await guessingPromise;

    // Player 2 sends a bluff emote during GUESSING
    const emoteStatePromise = waitForEvent<PublicRoomState>(
      players[0].socket,
      SOCKET_EVENTS.SERVER.ROOM_STATE
    );
    players[1].socket.emit(SOCKET_EVENTS.CLIENT.GAME_EMOTE, { emote: "SWEATING" });
    const emoteState = await emoteStatePromise;
    expect(emoteState.recentEmotes.some((e) => e.playerId === players[1].playerId && e.emote === "SWEATING")).toBe(true);

    // Host closes room mid-round (Reset Lab behavior) -> all players receive room:closed and can create a fresh room
    const closedPromises = players.map((p) =>
      waitForEvent<{ roomId: string; reason: string }>(p.socket, SOCKET_EVENTS.SERVER.ROOM_CLOSED)
    );
    players[0].socket.emit(SOCKET_EVENTS.CLIENT.ROOM_CLOSE, {});
    await Promise.all(closedPromises);

    const newRoomPromise = waitForEvent<PublicRoomState>(
      players[0].socket,
      SOCKET_EVENTS.SERVER.ROOM_STATE
    );
    players[0].socket.emit(SOCKET_EVENTS.CLIENT.ROOM_CREATE, {});
    const newRoom = await newRoomPromise;
    expect(newRoom.roomId).not.toBe(created.roomId);
  });

  it("handles malformed HTTP JSON cleanly and closes bot rooms when the only human grace-expires", async () => {
    (GAME_RULES.round as { lobbyCountdownSeconds: number }).lobbyCountdownSeconds = 0.05;
    (GAME_RULES.round as { disconnectGraceSeconds: number }).disconnectGraceSeconds = 0.05;
    const originalGrace = 30;

    try {
      const { app, baseUrl } = await startTestServer();

      // Malformed JSON should return structured 400 JSON instead of HTML stack trace
      const badJsonRes = await fetch(`${baseUrl}/api/v1/guest/session`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{bad-json",
      });
      expect(badJsonRes.status).toBe(400);
      const errBody = (await badJsonRes.json()) as { code: string };
      expect(errBody.code).toBe("INVALID_JSON");

      // Solo human + 4 bots: when human disconnects mid-round and grace expires, room closes cleanly
      const host = await connectPlayer(baseUrl, "SoloGrace");
      clients.push(host.socket);

      const filledPromise = new Promise<PublicRoomState>((resolve) => {
        const handler = (s: PublicRoomState) => {
          if (s.players.length === 5) {
            host.socket.off(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
            resolve(s);
          }
        };
        host.socket.on(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
      });

      const revealPromise = new Promise<void>((resolve) => {
        const handler = (s: PublicRoomState) => {
          if (s.status === "ROLE_REVEAL") {
            host.socket.off(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
            resolve();
          }
        };
        host.socket.on(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
      });

      host.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_CREATE, {});
      await new Promise((r) => setTimeout(r, 30));
      host.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_FILL_BOTS, {});
      const filled = await filledPromise;

      host.socket.emit(SOCKET_EVENTS.CLIENT.LOBBY_READY, { ready: true });
      await new Promise((r) => setTimeout(r, 30));
      host.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_START, {});
      await revealPromise;

      host.socket.disconnect();
      await new Promise((r) => setTimeout(r, 140));

      expect(app.roomService.getRoomById(filled.roomId)).toBeNull();
    } finally {
      (GAME_RULES.round as { disconnectGraceSeconds: number }).disconnectGraceSeconds =
        originalGrace;
    }
  });

  it("frees a player who leaves mid-round without crashing or locking them out, and closes bot rooms when Sipahi grace-expires", async () => {
    (GAME_RULES.round as { lobbyCountdownSeconds: number }).lobbyCountdownSeconds = 0.05;
    (GAME_RULES.round as { roleRevealSeconds: number }).roleRevealSeconds = 0.05;
    (GAME_RULES.round as { guessDurationSeconds: number }).guessDurationSeconds = 5;
    (GAME_RULES.round as { disconnectGraceSeconds: number }).disconnectGraceSeconds = 0.05;

    try {
      const { app, baseUrl } = await startTestServer();
      const players = await Promise.all([
        connectPlayer(baseUrl, "Mid1"),
        connectPlayer(baseUrl, "Mid2"),
        connectPlayer(baseUrl, "Mid3"),
        connectPlayer(baseUrl, "Mid4"),
        connectPlayer(baseUrl, "Mid5"),
      ]);
      clients.push(...players.map((p) => p.socket));

      const createdPromise = waitForEvent<PublicRoomState>(
        players[0].socket,
        SOCKET_EVENTS.SERVER.ROOM_STATE
      );
      players[0].socket.emit(SOCKET_EVENTS.CLIENT.ROOM_CREATE, {});
      const created = await createdPromise;

      for (const p of players.slice(1)) {
        const joined = waitForEvent<PublicRoomState>(p.socket, SOCKET_EVENTS.SERVER.ROOM_STATE);
        p.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_JOIN, { roomCode: created.roomCode! });
        await joined;
      }

      for (const p of players) {
        p.socket.emit(SOCKET_EVENTS.CLIENT.LOBBY_READY, { ready: true });
      }
      await new Promise((r) => setTimeout(r, 40));

      const guessingStatePromise = new Promise<PublicRoomState>((resolve) => {
        const handler = (s: PublicRoomState) => {
          if (s.status === "GUESSING") {
            players[0].socket.off(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
            resolve(s);
          }
        };
        players[0].socket.on(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
      });

      players[0].socket.emit(SOCKET_EVENTS.CLIENT.ROOM_START, {});
      const guessingState = await guessingStatePromise;

      // Pick the current Police (Sipahi) and have them leave mid-round
      const sipahiId = guessingState.publicReveals.find((r) => r.role === "SIPAHI")!.playerId;
      const leaver = players.find((p) => p.playerId === sipahiId)!;
      const stayer = players.find((p) => p.playerId !== sipahiId)!;

      const roundFinishedByBotPromise = waitForEvent<RoundResultPayload>(
        stayer.socket,
        SOCKET_EVENTS.SERVER.ROUND_RESULT
      );

      leaver.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_LEAVE, {});
      await new Promise((r) => setTimeout(r, 30));

      // Leaver can immediately create a fresh room without ALREADY_IN_ROOM
      const freshRoomPromise = waitForEvent<PublicRoomState>(
        leaver.socket,
        SOCKET_EVENTS.SERVER.ROOM_STATE
      );
      leaver.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_CREATE, {});
      const freshRoom = await freshRoomPromise;
      expect(freshRoom.roomId).not.toBe(created.roomId);

      // Stand-in bot for the departed Police completes the guess smoothly for the remaining 4 players
      const roundResult = await roundFinishedByBotPromise;
      expect(roundResult.roundNumber).toBe(1);

      // Solo human + 4 bots: even if grace expires during GUESSING while human is Police, room closes cleanly
      const solo = await connectPlayer(baseUrl, "SoloSipahi");
      clients.push(solo.socket);

      const filledPromise = new Promise<PublicRoomState>((resolve) => {
        const handler = (s: PublicRoomState) => {
          if (s.players.length === 5) {
            solo.socket.off(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
            resolve(s);
          }
        };
        solo.socket.on(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
      });

      const soloGuessingPromise = new Promise<PublicRoomState>((resolve) => {
        const handler = (s: PublicRoomState) => {
          if (s.status === "GUESSING") {
            solo.socket.off(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
            resolve(s);
          }
        };
        solo.socket.on(SOCKET_EVENTS.SERVER.ROOM_STATE, handler);
      });

      solo.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_CREATE, {});
      await new Promise((r) => setTimeout(r, 30));
      solo.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_FILL_BOTS, {});
      const soloFilled = await filledPromise;
      solo.socket.emit(SOCKET_EVENTS.CLIENT.LOBBY_READY, { ready: true });
      await new Promise((r) => setTimeout(r, 30));
      solo.socket.emit(SOCKET_EVENTS.CLIENT.ROOM_START, {});
      await soloGuessingPromise;

      solo.socket.disconnect();
      await new Promise((r) => setTimeout(r, 150));
      expect(app.roomService.getRoomById(soloFilled.roomId)).toBeNull();
    } finally {
      (GAME_RULES.round as { disconnectGraceSeconds: number }).disconnectGraceSeconds = 30;
    }
  });
});
