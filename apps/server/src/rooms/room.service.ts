import { DEFAULT_HOUSE_RULES, type HouseRulesConfig, type RoomVisibility } from "@rrcs/shared";
import { getGameRules } from "../game/rules.js";
import type { InternalPlayer, InternalRoomState } from "../game/game.state.js";
import { assertTransition } from "../game/transitions.js";
import { generateId, generateRoomCode } from "../utils/crypto.js";
import { logger } from "../utils/logger.js";

export class RoomError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "RoomError";
  }
}

export interface PlayerIdentityInput {
  playerId: string;
  nickname: string;
  socketId?: string;
}

const EMPTY_ROOM_EXPIRY_MS = 60_000;

export class RoomService {
  private readonly roomsById = new Map<string, InternalRoomState>();
  private readonly roomIdByCode = new Map<string, string>();
  private readonly roomIdByPlayerId = new Map<string, string>();
  private readonly disconnectTimers = new Map<string, NodeJS.Timeout>();

  createRoom(options: {
    visibility: RoomVisibility;
    host: PlayerIdentityInput;
    maxRounds?: number;
    houseRules?: Partial<HouseRulesConfig>;
  }): InternalRoomState {
    if (this.roomIdByPlayerId.has(options.host.playerId)) {
      throw new RoomError("ALREADY_IN_ROOM", "You are already in an active room");
    }

    const rules = getGameRules();
    const roomId = generateId();
    let roomCode: string | undefined;

    if (options.visibility === "PRIVATE") {
      roomCode = this.allocateUniqueRoomCode();
      this.roomIdByCode.set(roomCode, roomId);
    }

    const hostPlayer: InternalPlayer = {
      playerId: options.host.playerId,
      nickname: options.host.nickname,
      seatNumber: 1,
      socketId: options.host.socketId,
      connected: Boolean(options.host.socketId),
      ready: false,
      readyForNextRound: false,
      totalScore: 0,
    };

    const maxRounds = options.houseRules?.maxRounds ?? options.maxRounds ?? rules.defaultMaxRounds;
    const houseRules: HouseRulesConfig = {
      wrongGuessRule: options.houseRules?.wrongGuessRule ?? DEFAULT_HOUSE_RULES.wrongGuessRule,
      winCondition: options.houseRules?.winCondition ?? DEFAULT_HOUSE_RULES.winCondition,
      maxRounds,
      targetScore: options.houseRules?.targetScore ?? DEFAULT_HOUSE_RULES.targetScore,
    };

    const room: InternalRoomState = {
      roomId,
      roomCode,
      visibility: options.visibility,
      status: "WAITING",
      hostPlayerId: options.host.playerId,
      players: [hostPlayer],
      roundNumber: 0,
      maxRounds,
      houseRules,
      secretClueUsedInMatch: false,
      roundHistory: [],
      phaseEndsAt: null,
      createdAt: Date.now(),
    };

    this.roomsById.set(roomId, room);
    this.roomIdByPlayerId.set(options.host.playerId, roomId);

    logger.info("room.created", {
      roomId,
      visibility: room.visibility,
      hostPlayerId: room.hostPlayerId,
    });

    return room;
  }

  createMatchedPublicRoom(
    players: PlayerIdentityInput[],
    maxRoundsOverride?: number
  ): InternalRoomState {
    const rules = getGameRules();
    if (players.length !== rules.activePlayersPerRound) {
      throw new RoomError("INVALID_PLAYER_COUNT", "Quick Play match requires 5 players");
    }

    for (const p of players) {
      if (this.roomIdByPlayerId.has(p.playerId)) {
        throw new RoomError("ALREADY_IN_ROOM", "One of the matched players is already in a room");
      }
    }

    const roomId = generateId();
    const internalPlayers: InternalPlayer[] = players.map((p, index) => ({
      playerId: p.playerId,
      nickname: p.nickname,
      seatNumber: index + 1,
      socketId: p.socketId,
      connected: Boolean(p.socketId),
      ready: true,
      readyForNextRound: false,
      totalScore: 0,
    }));

    const maxRounds = maxRoundsOverride ?? rules.defaultMaxRounds;
    const room: InternalRoomState = {
      roomId,
      visibility: "PUBLIC",
      status: "WAITING",
      hostPlayerId: internalPlayers[0].playerId,
      players: internalPlayers,
      roundNumber: 0,
      maxRounds,
      houseRules: { ...DEFAULT_HOUSE_RULES, maxRounds },
      secretClueUsedInMatch: false,
      roundHistory: [],
      phaseEndsAt: null,
      createdAt: Date.now(),
    };

    this.roomsById.set(roomId, room);
    for (const p of internalPlayers) {
      this.roomIdByPlayerId.set(p.playerId, roomId);
    }

    logger.info("room.matched_created", { roomId, playerCount: internalPlayers.length });
    return room;
  }

  joinRoomByCode(roomCode: string, player: PlayerIdentityInput): InternalRoomState {
    const normalized = roomCode.trim().toUpperCase();
    const roomId = this.roomIdByCode.get(normalized);
    if (!roomId) {
      throw new RoomError("ROOM_NOT_FOUND", "No active room found with that code");
    }
    const room = this.roomsById.get(roomId);
    if (!room || room.status === "CLOSED") {
      throw new RoomError("ROOM_CLOSED", "This room is no longer active");
    }

    // Allow reconnect if active human player already belongs to this room
    const existing = room.players.find((p) => p.playerId === player.playerId && !p.isBot);
    if (existing) {
      existing.socketId = player.socketId ?? existing.socketId;
      existing.connected = true;
      existing.disconnectedAt = undefined;
      this.clearDisconnectTimer(player.playerId);
      return room;
    }

    if (this.roomIdByPlayerId.has(player.playerId)) {
      throw new RoomError("ALREADY_IN_ROOM", "Leave your current room before joining another");
    }

    if (room.status !== "WAITING") {
      throw new RoomError("MATCH_IN_PROGRESS", "Cannot join a room after the match has started");
    }

    const rules = getGameRules();
    if (room.players.length >= rules.activePlayersPerRound) {
      throw new RoomError("ROOM_FULL", "This room already has 5 players");
    }

    this.clearEmptyCleanupTimer(room);

    const usedSeats = new Set(room.players.map((p) => p.seatNumber));
    let seatNumber = 1;
    while (usedSeats.has(seatNumber)) seatNumber++;

    room.players.push({
      playerId: player.playerId,
      nickname: player.nickname,
      seatNumber,
      socketId: player.socketId,
      connected: Boolean(player.socketId),
      ready: false,
      readyForNextRound: false,
      totalScore: 0,
    });

    this.roomIdByPlayerId.set(player.playerId, room.roomId);
    logger.info("room.player_joined", { roomId: room.roomId, playerId: player.playerId });
    return room;
  }

  leaveRoom(playerId: string): {
    room: InternalRoomState;
    removed: boolean;
    closed: boolean;
    convertedToBot?: boolean;
  } | null {
    const roomId = this.roomIdByPlayerId.get(playerId);
    if (!roomId) return null;
    const room = this.roomsById.get(roomId);
    if (!room) {
      this.roomIdByPlayerId.delete(playerId);
      return null;
    }

    this.clearDisconnectTimer(playerId);

    const idx = room.players.findIndex((p) => p.playerId === playerId);
    if (idx === -1) {
      this.roomIdByPlayerId.delete(playerId);
      return null;
    }

    const isLobbyPhase = room.status === "WAITING" || room.status === "COUNTDOWN" || room.status === "MATCH_RESULT";
    if (!isLobbyPhase) {
      // Mid-round: release this user's playerId so they can join another room immediately,
      // and convert their seat into a stand-in bot so the 5-seat round stays valid for others.
      const player = room.players[idx];
      this.roomIdByPlayerId.delete(playerId);
      player.socketId = undefined;
      player.disconnectedAt = undefined;
      player.isBot = true;
      player.connected = true;
      player.ready = true;
      player.readyForNextRound = true;

      const remainingHumans = room.players.filter((p) => !p.isBot && p.connected);
      if (remainingHumans.length === 0) {
        this.closeRoom(room.roomId, "all_players_left");
        return { room, removed: true, closed: true, convertedToBot: false };
      }

      if (room.hostPlayerId === playerId) {
        const nextHost =
          remainingHumans[0] ??
          room.players.find((p) => !p.isBot) ??
          room.players[0];
        if (nextHost) {
          room.hostPlayerId = nextHost.playerId;
          logger.info("room.host_transferred", {
            roomId: room.roomId,
            newHostPlayerId: room.hostPlayerId,
          });
        }
      }

      return { room, removed: false, closed: false, convertedToBot: true };
    }

    room.players.splice(idx, 1);
    this.roomIdByPlayerId.delete(playerId);

    if (room.status === "COUNTDOWN" && room.players.length < getGameRules().activePlayersPerRound) {
      if (room.phaseTimer) {
        clearTimeout(room.phaseTimer);
        room.phaseTimer = undefined;
      }
      assertTransition(room.status, "WAITING");
      room.status = "WAITING";
      room.phaseEndsAt = null;
    }

    if (room.players.filter((p) => !p.isBot).length === 0) {
      this.closeRoom(room.roomId, "all_humans_left");
      return { room, removed: true, closed: true };
    }

    if (room.hostPlayerId === playerId) {
      const nextHost =
        room.players.find((p) => !p.isBot && p.connected) ??
        room.players.find((p) => !p.isBot) ??
        room.players[0];
      room.hostPlayerId = nextHost.playerId;
      logger.info("room.host_transferred", {
        roomId: room.roomId,
        newHostPlayerId: room.hostPlayerId,
      });
    }

    return { room, removed: true, closed: false };
  }

  fillWithBots(hostPlayerId: string): InternalRoomState {
    const room = this.getRoomForPlayer(hostPlayerId);
    if (!room) {
      throw new RoomError("NOT_IN_ROOM", "You are not in a room");
    }
    if (room.visibility !== "PRIVATE") {
      throw new RoomError("FORBIDDEN", "Practice bots are only available in private rooms");
    }
    if (room.hostPlayerId !== hostPlayerId) {
      throw new RoomError("FORBIDDEN", "Only the host can add practice bots");
    }
    if (room.status !== "WAITING") {
      throw new RoomError("INVALID_STATE", "Bots can only be added while waiting in the lobby");
    }

    const botNames = ["King Bot", "Queen Bot", "Minister Bot", "Police Bot", "Court Bot"];
    const rules = getGameRules();
    const usedSeats = new Set(room.players.map((p) => p.seatNumber));
    const usedNames = new Set(room.players.map((p) => p.nickname));

    while (room.players.length < rules.activePlayersPerRound) {
      let seatNumber = 1;
      while (usedSeats.has(seatNumber)) seatNumber++;
      usedSeats.add(seatNumber);

      const nickname =
        botNames.find((n) => !usedNames.has(n)) ?? `Court Bot ${seatNumber}`;
      usedNames.add(nickname);

      const botId = generateId();
      room.players.push({
        playerId: botId,
        nickname,
        seatNumber,
        connected: true,
        ready: true,
        readyForNextRound: true,
        totalScore: 0,
        isBot: true,
      });
      this.roomIdByPlayerId.set(botId, room.roomId);
    }

    logger.info("room.bots_filled", { roomId: room.roomId });
    return room;
  }

  clearBots(hostPlayerId: string): InternalRoomState {
    const room = this.getRoomForPlayer(hostPlayerId);
    if (!room) {
      throw new RoomError("NOT_IN_ROOM", "You are not in a room");
    }
    if (room.hostPlayerId !== hostPlayerId) {
      throw new RoomError("FORBIDDEN", "Only the host can remove practice bots");
    }
    if (room.status !== "WAITING") {
      throw new RoomError("INVALID_STATE", "Bots can only be removed while waiting in the lobby");
    }

    for (const p of room.players) {
      if (p.isBot) {
        this.roomIdByPlayerId.delete(p.playerId);
      }
    }
    room.players = room.players.filter((p) => !p.isBot);
    logger.info("room.bots_cleared", { roomId: room.roomId });
    return room;
  }

  kickPlayer(hostPlayerId: string, targetPlayerId: string): InternalRoomState {
    const room = this.getRoomForPlayer(hostPlayerId);
    if (!room) {
      throw new RoomError("NOT_IN_ROOM", "You are not in a room");
    }
    if (room.visibility !== "PRIVATE") {
      throw new RoomError("FORBIDDEN", "Players can only be kicked from private rooms");
    }
    if (room.hostPlayerId !== hostPlayerId) {
      throw new RoomError("FORBIDDEN", "Only the host can remove players");
    }
    if (hostPlayerId === targetPlayerId) {
      throw new RoomError("INVALID_ACTION", "Host cannot kick themselves");
    }
    if (room.status !== "WAITING" && room.status !== "MATCH_RESULT") {
      throw new RoomError("INVALID_STATE", "Cannot remove players during an active round");
    }

    const idx = room.players.findIndex((p) => p.playerId === targetPlayerId);
    if (idx === -1) {
      throw new RoomError("PLAYER_NOT_FOUND", "Target player is not in this room");
    }

    room.players.splice(idx, 1);
    this.roomIdByPlayerId.delete(targetPlayerId);
    this.clearDisconnectTimer(targetPlayerId);
    logger.info("room.player_kicked", { roomId: room.roomId, targetPlayerId });
    return room;
  }

  markSocketConnected(playerId: string, socketId: string, nickname?: string): InternalRoomState | null {
    this.clearDisconnectTimer(playerId);
    const room = this.getRoomForPlayer(playerId);
    if (!room) return null;

    const player = room.players.find((p) => p.playerId === playerId);
    if (!player) return null;

    player.socketId = socketId;
    player.connected = true;
    player.disconnectedAt = undefined;
    if (nickname) {
      player.nickname = nickname;
    }
    this.clearEmptyCleanupTimer(room);
    return room;
  }

  markSocketDisconnected(
    playerId: string,
    socketId: string,
    onGraceExpired: (room: InternalRoomState, playerId: string) => void
  ): InternalRoomState | null {
    const room = this.getRoomForPlayer(playerId);
    if (!room) return null;

    const player = room.players.find((p) => p.playerId === playerId);
    if (!player || player.socketId !== socketId) return null;

    player.connected = false;
    player.socketId = undefined;
    player.disconnectedAt = Date.now();

    const graceMs = getGameRules().round.disconnectGraceSeconds * 1000;
    this.clearDisconnectTimer(playerId);
    const timer = setTimeout(() => {
      this.disconnectTimers.delete(playerId);
      try {
        const currentRoom = this.getRoomForPlayer(playerId);
        if (!currentRoom) return;
        const currentPlayer = currentRoom.players.find((p) => p.playerId === playerId);
        if (currentPlayer && !currentPlayer.connected) {
          onGraceExpired(currentRoom, playerId);
        }
      } catch (err) {
        logger.error("timer.disconnect_grace_failed", {
          roomId: room.roomId,
          playerId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }, graceMs);
    this.disconnectTimers.set(playerId, timer);

    logger.info("room.player_disconnected", { roomId: room.roomId, playerId });
    return room;
  }

  closeRoom(roomId: string, reason: string): InternalRoomState | null {
    const room = this.roomsById.get(roomId);
    if (!room) return null;

    if (room.phaseTimer) {
      clearTimeout(room.phaseTimer);
      room.phaseTimer = undefined;
    }
    if (room.botActionTimer) {
      clearTimeout(room.botActionTimer);
      room.botActionTimer = undefined;
    }
    if (room.botEmoteTimers) {
      for (const t of room.botEmoteTimers) clearTimeout(t);
      room.botEmoteTimers = undefined;
    }
    this.clearEmptyCleanupTimer(room);

    if (room.status !== "CLOSED") {
      assertTransition(room.status, "CLOSED");
      room.status = "CLOSED";
    }
    room.phaseEndsAt = null;

    if (room.roomCode) {
      this.roomIdByCode.delete(room.roomCode);
    }
    for (const p of room.players) {
      this.clearDisconnectTimer(p.playerId);
      if (this.roomIdByPlayerId.get(p.playerId) === roomId) {
        this.roomIdByPlayerId.delete(p.playerId);
      }
    }

    this.roomsById.delete(roomId);
    logger.info("room.closed", { roomId, reason });
    return room;
  }

  getRoomById(roomId: string): InternalRoomState | null {
    return this.roomsById.get(roomId) ?? null;
  }

  getRoomForPlayer(playerId: string): InternalRoomState | null {
    const roomId = this.roomIdByPlayerId.get(playerId);
    if (!roomId) return null;
    return this.roomsById.get(roomId) ?? null;
  }

  isPlayerInRoom(playerId: string): boolean {
    return this.roomIdByPlayerId.has(playerId);
  }

  private allocateUniqueRoomCode(): string {
    for (let attempt = 0; attempt < 25; attempt++) {
      const code = generateRoomCode();
      if (!this.roomIdByCode.has(code)) {
        return code;
      }
    }
    throw new RoomError("CODE_ALLOCATION_FAILED", "Could not allocate a unique room code");
  }

  private clearDisconnectTimer(playerId: string): void {
    const timer = this.disconnectTimers.get(playerId);
    if (timer) {
      clearTimeout(timer);
      this.disconnectTimers.delete(playerId);
    }
  }

  private clearEmptyCleanupTimer(room: InternalRoomState): void {
    if (room.emptyCleanupTimer) {
      clearTimeout(room.emptyCleanupTimer);
      room.emptyCleanupTimer = undefined;
    }
  }

  private scheduleEmptyRoomCleanup(room: InternalRoomState): void {
    this.clearEmptyCleanupTimer(room);
    room.emptyCleanupTimer = setTimeout(() => {
      try {
        if (room.players.length === 0) {
          this.closeRoom(room.roomId, "empty_expiry");
        }
      } catch (err) {
        logger.error("timer.empty_cleanup_failed", {
          roomId: room.roomId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }, EMPTY_ROOM_EXPIRY_MS);
  }
}
