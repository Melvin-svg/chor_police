import { Server as SocketIOServer, type Socket } from "socket.io";
import type { Server as HttpServer } from "node:http";
import {
  SOCKET_EVENTS,
  gameEmoteSchema,
  gameGuessSchema,
  gamePickChitSchema,
  gameSecretClueSchema,
  lobbyReadySchema,
  playerHelloSchema,
  queueJoinSchema,
  roomCreateSchema,
  roomJoinSchema,
  roomKickSchema,
  type ClientToServerEvents,
  type MatchResultPayload,
  type PublicRevealEntry,
  type PublicRoomState,
  type RoundResultPayload,
  type SecretCluePayload,
  type ServerToClientEvents,
  type YourRolePayload,
} from "@rrcs/shared";
import type { SessionService } from "../auth/session.service.js";
import type { InternalRoomState } from "../game/game.state.js";
import type { GameBroadcaster, GameService } from "../game/game.service.js";
import type { MatchmakingNotifier, MatchmakingService } from "../matchmaking/matchmaking.service.js";
import type { SlidingWindowRateLimiter } from "../middleware/rate-limit.js";
import { RoomError, type RoomService } from "../rooms/room.service.js";
import { logger } from "../utils/logger.js";

interface SocketData {
  playerId?: string;
  nickname?: string;
}

export type TypedSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

export type TypedIO = SocketIOServer<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

export function createSocketBroadcaster(io: TypedIO): GameBroadcaster & MatchmakingNotifier {
  return {
    emitRoomState(room: InternalRoomState, state: PublicRoomState): void {
      io.to(room.roomId).emit(SOCKET_EVENTS.SERVER.ROOM_STATE, state);
    },
    emitPrivateRole(socketId: string, payload: YourRolePayload): void {
      // Security critical: emit ONLY to the individual player's socket ID, never to the room
      io.to(socketId).emit(SOCKET_EVENTS.SERVER.GAME_YOUR_ROLE, payload);
    },
    emitPublicReveal(roomId: string, payload: PublicRevealEntry): void {
      io.to(roomId).emit(SOCKET_EVENTS.SERVER.GAME_PUBLIC_REVEAL, payload);
    },
    emitGuessResult(
      roomId: string,
      payload: { correct: boolean; guessedPlayerId: string | null; sipahiPlayerId: string }
    ): void {
      io.to(roomId).emit(SOCKET_EVENTS.SERVER.GAME_GUESS_RESULT, payload);
    },
    emitSecretClue(socketId: string, payload: SecretCluePayload): void {
      io.to(socketId).emit(SOCKET_EVENTS.SERVER.GAME_SECRET_CLUE, payload);
    },
    emitRoundResult(roomId: string, payload: RoundResultPayload): void {
      io.to(roomId).emit(SOCKET_EVENTS.SERVER.ROUND_RESULT, payload);
    },
    emitMatchResult(roomId: string, payload: MatchResultPayload): void {
      io.to(roomId).emit(SOCKET_EVENTS.SERVER.MATCH_RESULT, payload);
    },
    emitQueueStatus(socketId, payload): void {
      io.to(socketId).emit(SOCKET_EVENTS.SERVER.QUEUE_STATUS, payload);
    },
    emitMatchFound(socketId: string, roomId: string): void {
      io.to(socketId).emit(SOCKET_EVENTS.SERVER.MATCH_FOUND, { roomId });
    },
    joinSocketToRoom(socketId: string, roomId: string): void {
      const sock = io.sockets.sockets.get(socketId);
      if (sock) {
        void sock.join(roomId);
      }
    },
  };
}

export function attachSocketHandlers(deps: {
  httpServer: HttpServer;
  corsOrigin: string | string[];
  sessionService: SessionService;
  roomService: RoomService;
  gameService: GameService;
  matchmakingService: MatchmakingService;
  rateLimiter: SlidingWindowRateLimiter;
}): TypedIO {
  const io: TypedIO = new SocketIOServer(deps.httpServer, {
    cors: {
      origin: deps.corsOrigin,
      methods: ["GET", "POST"],
      credentials: true,
    },
    maxHttpBufferSize: 16 * 1024, // Protect against oversized socket payloads
  });

  const { sessionService, roomService, gameService, matchmakingService, rateLimiter } = deps;

  function emitError(socket: TypedSocket, code: string, message: string): void {
    socket.emit(SOCKET_EVENTS.SERVER.ERROR_MESSAGE, { code, message });
  }

  function requireAuth(socket: TypedSocket): { playerId: string; nickname: string } | null {
    if (!socket.data.playerId || !socket.data.nickname) {
      emitError(socket, "UNAUTHORIZED", "Please enter a nickname to start a guest session");
      return null;
    }
    return { playerId: socket.data.playerId, nickname: socket.data.nickname };
  }

  function checkRate(socket: TypedSocket, action: string, max = 30, windowMs = 10_000): boolean {
    const key = `sock:${action}:${socket.data.playerId ?? socket.id}`;
    if (!rateLimiter.check(key, max, windowMs)) {
      emitError(socket, "RATE_LIMITED", "Too many actions sent too quickly");
      return false;
    }
    return true;
  }

  function handleActionError(socket: TypedSocket, err: unknown): void {
    if (err instanceof RoomError) {
      emitError(socket, err.code, err.message);
      return;
    }
    logger.error("socket.action_error", {
      error: err instanceof Error ? err.message : String(err),
    });
    emitError(socket, "INTERNAL_ERROR", "Unable to complete action");
  }

  // Optional handshake authentication if client reconnects with existing sessionToken
  io.use((socket, next) => {
    const token = socket.handshake.auth?.sessionToken;
    if (typeof token === "string" && token.length > 0) {
      const session = sessionService.verifySessionToken(token);
      if (session) {
        socket.data.playerId = session.playerId;
        socket.data.nickname = session.nickname;
      }
    }
    next();
  });

  io.on("connection", (socket) => {
    // Rejoin socket room automatically if authenticated and already in a room
    if (socket.data.playerId) {
      try {
        const room = roomService.markSocketConnected(
          socket.data.playerId,
          socket.id,
          socket.data.nickname
        );
        if (room) {
          void socket.join(room.roomId);
          gameService.resyncPlayer(socket.data.playerId, socket.id);
        }
      } catch (err) {
        logger.error("socket.connection_resync_error", {
          playerId: socket.data.playerId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    socket.on(SOCKET_EVENTS.CLIENT.PLAYER_HELLO, (rawPayload) => {
      if (!checkRate(socket, "hello", 15, 30_000)) return;
      const parsed = playerHelloSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(
          socket,
          "INVALID_INPUT",
          parsed.error.issues[0]?.message ?? "Invalid nickname"
        );
        return;
      }

      try {
        const { nickname, sessionToken } = parsed.data;
        if (sessionToken) {
          const existing = sessionService.verifySessionToken(sessionToken);
          if (existing) {
            sessionService.updateNickname(existing.playerId, nickname);
            socket.data.playerId = existing.playerId;
            socket.data.nickname = existing.nickname;
            socket.emit(SOCKET_EVENTS.SERVER.SESSION_READY, {
              playerId: existing.playerId,
              sessionToken,
              nickname: existing.nickname,
            });
            const room = roomService.markSocketConnected(
              existing.playerId,
              socket.id,
              existing.nickname
            );
            if (room) {
              void socket.join(room.roomId);
              gameService.resyncPlayer(existing.playerId, socket.id);
            }
            return;
          }
        }

        const created = sessionService.createGuestSession(nickname);
        socket.data.playerId = created.playerId;
        socket.data.nickname = created.nickname;
        socket.emit(SOCKET_EVENTS.SERVER.SESSION_READY, created);
      } catch (err) {
        handleActionError(socket, err);
      }
    });

    socket.on(SOCKET_EVENTS.CLIENT.QUEUE_JOIN, (rawPayload) => {
      if (!checkRate(socket, "queue", 15, 10_000)) return;
      const auth = requireAuth(socket);
      if (!auth) return;

      const parsed = queueJoinSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(socket, "INVALID_INPUT", "Invalid queue request");
        return;
      }

      try {
        matchmakingService.joinQueue({
          playerId: auth.playerId,
          nickname: auth.nickname,
          socketId: socket.id,
        });
      } catch (err) {
        handleActionError(socket, err);
      }
    });

    socket.on(SOCKET_EVENTS.CLIENT.QUEUE_LEAVE, () => {
      if (!checkRate(socket, "queue_leave", 15, 10_000)) return;
      const auth = requireAuth(socket);
      if (!auth) return;
      matchmakingService.leaveQueue(auth.playerId, socket.id);
    });

    socket.on(SOCKET_EVENTS.CLIENT.ROOM_CREATE, (rawPayload) => {
      if (!checkRate(socket, "room_create", 10, 30_000)) return;
      const auth = requireAuth(socket);
      if (!auth) return;

      const parsed = roomCreateSchema.safeParse(rawPayload ?? {});
      if (!parsed.success) {
        emitError(socket, "INVALID_INPUT", "Invalid room creation options");
        return;
      }

      try {
        matchmakingService.leaveQueue(auth.playerId, socket.id);
        const room = roomService.createRoom({
          visibility: "PRIVATE",
          host: {
            playerId: auth.playerId,
            nickname: auth.nickname,
            socketId: socket.id,
          },
          houseRules: parsed.data,
        });
        void socket.join(room.roomId);
        gameService.broadcastState(room);
      } catch (err) {
        handleActionError(socket, err);
      }
    });

    socket.on(SOCKET_EVENTS.CLIENT.ROOM_JOIN, (rawPayload) => {
      if (!checkRate(socket, "room_join", 15, 30_000)) return;
      const auth = requireAuth(socket);
      if (!auth) return;

      const parsed = roomJoinSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(
          socket,
          "INVALID_INPUT",
          parsed.error.issues[0]?.message ?? "Invalid room code"
        );
        return;
      }

      try {
        matchmakingService.leaveQueue(auth.playerId, socket.id);
        const room = roomService.joinRoomByCode(parsed.data.roomCode, {
          playerId: auth.playerId,
          nickname: auth.nickname,
          socketId: socket.id,
        });
        void socket.join(room.roomId);
        const joinedPlayer = room.players.find((p) => p.playerId === auth.playerId);
        if (joinedPlayer) {
          io.to(room.roomId).emit(SOCKET_EVENTS.SERVER.PLAYER_JOINED, {
            playerId: joinedPlayer.playerId,
            nickname: joinedPlayer.nickname,
            seatNumber: joinedPlayer.seatNumber,
            connected: joinedPlayer.connected,
            ready: joinedPlayer.ready,
            readyForNextRound: joinedPlayer.readyForNextRound,
            totalScore: joinedPlayer.totalScore,
            isHost: joinedPlayer.playerId === room.hostPlayerId,
          });
        }
        gameService.resyncPlayer(auth.playerId, socket.id);
      } catch (err) {
        handleActionError(socket, err);
      }
    });

    socket.on(SOCKET_EVENTS.CLIENT.ROOM_LEAVE, async () => {
      const auth = requireAuth(socket);
      if (!auth) return;

      try {
        const result = roomService.leaveRoom(auth.playerId);
        if (!result) return;
        await socket.leave(result.room.roomId);

        if (result.removed) {
          io.to(result.room.roomId).emit(SOCKET_EVENTS.SERVER.PLAYER_LEFT, {
            playerId: auth.playerId,
          });
        }
        if (result.convertedToBot && !result.closed) {
          gameService.handlePlayerLeftMidRound(result.room, auth.playerId);
          return;
        }
        if (!result.closed && result.room.status !== "CLOSED") {
          gameService.broadcastState(result.room);
        }
      } catch (err) {
        handleActionError(socket, err);
      }
    });

    socket.on(SOCKET_EVENTS.CLIENT.ROOM_CLOSE, () => {
      const auth = requireAuth(socket);
      if (!auth) return;

      const room = roomService.getRoomForPlayer(auth.playerId);
      if (!room) return;
      if (room.hostPlayerId !== auth.playerId) {
        emitError(socket, "FORBIDDEN", "Only the room host can close the room");
        return;
      }

      const roomId = room.roomId;
      roomService.closeRoom(roomId, "host_closed");
      io.to(roomId).emit(SOCKET_EVENTS.SERVER.ROOM_CLOSED, {
        roomId,
        reason: "host_closed",
      });
      io.in(roomId).socketsLeave(roomId);
    });

    socket.on(SOCKET_EVENTS.CLIENT.ROOM_SYNC, () => {
      if (!checkRate(socket, "room_sync", 20, 10_000)) return;
      const auth = requireAuth(socket);
      if (!auth) return;
      gameService.resyncPlayer(auth.playerId, socket.id);
    });

    socket.on(SOCKET_EVENTS.CLIENT.ROOM_KICK, (rawPayload) => {
      if (!checkRate(socket, "room_kick", 10, 10_000)) return;
      const auth = requireAuth(socket);
      if (!auth) return;

      const parsed = roomKickSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(socket, "INVALID_INPUT", "Invalid player target");
        return;
      }

      try {
        const room = roomService.kickPlayer(auth.playerId, parsed.data.targetPlayerId);
        io.to(room.roomId).emit(SOCKET_EVENTS.SERVER.PLAYER_LEFT, {
          playerId: parsed.data.targetPlayerId,
        });
        // Notify kicked socket if connected
        for (const [, s] of io.sockets.sockets) {
          if (s.data.playerId === parsed.data.targetPlayerId) {
            void s.leave(room.roomId);
            s.emit(SOCKET_EVENTS.SERVER.ERROR_MESSAGE, {
              code: "KICKED_FROM_ROOM",
              message: "You were removed from the room by the host",
            });
          }
        }
        gameService.broadcastState(room);
      } catch (err) {
        handleActionError(socket, err);
      }
    });

    socket.on(SOCKET_EVENTS.CLIENT.ROOM_FILL_BOTS, () => {
      if (!checkRate(socket, "room_bots", 10, 10_000)) return;
      const auth = requireAuth(socket);
      if (!auth) return;

      try {
        const room = roomService.fillWithBots(auth.playerId);
        gameService.broadcastState(room);
      } catch (err) {
        handleActionError(socket, err);
      }
    });

    socket.on(SOCKET_EVENTS.CLIENT.ROOM_CLEAR_BOTS, () => {
      if (!checkRate(socket, "room_bots", 10, 10_000)) return;
      const auth = requireAuth(socket);
      if (!auth) return;

      try {
        const room = roomService.clearBots(auth.playerId);
        gameService.broadcastState(room);
      } catch (err) {
        handleActionError(socket, err);
      }
    });

    socket.on(SOCKET_EVENTS.CLIENT.LOBBY_READY, (rawPayload) => {
      if (!checkRate(socket, "lobby_ready", 20, 10_000)) return;
      const auth = requireAuth(socket);
      if (!auth) return;

      const parsed = lobbyReadySchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(socket, "INVALID_INPUT", "Invalid ready payload");
        return;
      }

      try {
        gameService.setLobbyReady(auth.playerId, parsed.data.ready);
      } catch (err) {
        handleActionError(socket, err);
      }
    });

    socket.on(SOCKET_EVENTS.CLIENT.ROOM_START, () => {
      if (!checkRate(socket, "room_start", 10, 10_000)) return;
      const auth = requireAuth(socket);
      if (!auth) return;

      try {
        gameService.startMatch(auth.playerId);
      } catch (err) {
        handleActionError(socket, err);
      }
    });

    socket.on(SOCKET_EVENTS.CLIENT.GAME_PICK_CHIT, (rawPayload) => {
      if (!checkRate(socket, "game_pick_chit", 15, 10_000)) return;
      const auth = requireAuth(socket);
      if (!auth) return;

      const parsed = gamePickChitSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(socket, "INVALID_INPUT", "Invalid chit selection");
        return;
      }

      try {
        gameService.pickChit(auth.playerId, parsed.data.chitIndex, parsed.data.roundId);
      } catch (err) {
        handleActionError(socket, err);
      }
    });

    socket.on(SOCKET_EVENTS.CLIENT.GAME_SECRET_CLUE, (rawPayload) => {
      if (!checkRate(socket, "game_secret_clue", 6, 10_000)) return;
      const auth = requireAuth(socket);
      if (!auth) return;

      const parsed = gameSecretClueSchema.safeParse(rawPayload ?? {});
      if (!parsed.success) {
        emitError(socket, "INVALID_INPUT", "Invalid clue request");
        return;
      }

      try {
        gameService.requestSecretClue(auth.playerId, parsed.data.roundId);
      } catch (err) {
        handleActionError(socket, err);
      }
    });

    socket.on(SOCKET_EVENTS.CLIENT.GAME_EMOTE, (rawPayload) => {
      if (!checkRate(socket, "game_emote", 20, 10_000)) return;
      const auth = requireAuth(socket);
      if (!auth) return;

      const parsed = gameEmoteSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(socket, "INVALID_INPUT", "Invalid emote");
        return;
      }

      try {
        gameService.sendEmote(auth.playerId, parsed.data.emote, parsed.data.roundId);
      } catch (err) {
        handleActionError(socket, err);
      }
    });

    socket.on(SOCKET_EVENTS.CLIENT.GAME_GUESS, (rawPayload) => {
      if (!checkRate(socket, "game_guess", 10, 10_000)) return;
      const auth = requireAuth(socket);
      if (!auth) return;

      const parsed = gameGuessSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(socket, "INVALID_INPUT", "Invalid guess target");
        return;
      }

      try {
        gameService.submitGuess(
          auth.playerId,
          parsed.data.targetPlayerId,
          parsed.data.roundId
        );
      } catch (err) {
        handleActionError(socket, err);
      }
    });

    socket.on(SOCKET_EVENTS.CLIENT.ROUND_READY, () => {
      if (!checkRate(socket, "round_ready", 15, 10_000)) return;
      const auth = requireAuth(socket);
      if (!auth) return;

      try {
        gameService.markReadyForNextRound(auth.playerId);
      } catch (err) {
        handleActionError(socket, err);
      }
    });

    socket.on(SOCKET_EVENTS.CLIENT.MATCH_REMATCH, () => {
      if (!checkRate(socket, "match_rematch", 10, 10_000)) return;
      const auth = requireAuth(socket);
      if (!auth) return;

      try {
        gameService.requestRematch(auth.playerId);
      } catch (err) {
        handleActionError(socket, err);
      }
    });

    socket.on("disconnect", () => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      try {
        matchmakingService.handleDisconnect(playerId);
        const room = roomService.markSocketDisconnected(playerId, socket.id, (r, pid) => {
          gameService.handleDisconnectGraceExpired(r, pid);
        });
        if (room && room.status !== "CLOSED") {
          gameService.broadcastState(room);
        }
      } catch (err) {
        logger.error("socket.disconnect_error", {
          playerId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    });
  });

  return io;
}
