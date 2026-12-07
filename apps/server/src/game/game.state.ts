import type {
  ChitSlotPublic,
  HouseRulesConfig,
  MatchResultPayload,
  PublicPlayer,
  PublicRevealEntry,
  PublicRoomState,
  Role,
  RoomStatus,
  RoomVisibility,
  RoundResultPayload,
  SeatEmote,
} from "@rrcs/shared";
import type { RoleAssignment } from "./role-assignment.js";

export interface InternalPlayer {
  playerId: string;
  nickname: string;
  seatNumber: number;
  socketId?: string;
  connected: boolean;
  disconnectedAt?: number;
  ready: boolean;
  readyForNextRound: boolean;
  totalScore: number;
  isBot?: boolean;
}

export interface InternalRoundState {
  roundId: string;
  roundNumber: number;
  /** Secret 5-role deck mapped to chit indices 0..4 (never sent to clients). */
  chitDeck: Role[];
  /** Tracks which player picked each chit index 0..4. */
  chitPickByIndex: (string | null)[];
  roleAssignment: RoleAssignment;
  sipahiPlayerId: string;
  chorPlayerId: string;
  guessedPlayerId: string | null;
  guessSubmitted: boolean;
  publicReveals: PublicRevealEntry[];
  spyglassClearedPlayerId?: string;
  recentEmotes: SeatEmote[];
  startedAt: number;
}

export interface InternalRoomState {
  roomId: string;
  roomCode?: string;
  visibility: RoomVisibility;
  status: RoomStatus;
  hostPlayerId: string;
  players: InternalPlayer[];
  roundNumber: number;
  maxRounds: number;
  houseRules: HouseRulesConfig;
  secretClueUsedInMatch: boolean;
  currentRound?: InternalRoundState;
  lastRoundResult?: RoundResultPayload;
  roundHistory: RoundResultPayload[];
  matchResult?: MatchResultPayload;
  phaseEndsAt: number | null;
  phaseTimer?: NodeJS.Timeout;
  botActionTimer?: NodeJS.Timeout;
  botEmoteTimers?: NodeJS.Timeout[];
  emptyCleanupTimer?: NodeJS.Timeout;
  createdAt: number;
}

/**
 * Produces a sanitized room snapshot safe for broadcast to all room members.
 * Never includes the secret roleAssignment map or chitDeck.
 */
export function toPublicRoomState(room: InternalRoomState): PublicRoomState {
  const players: PublicPlayer[] = room.players.map((p) => ({
    playerId: p.playerId,
    nickname: p.nickname,
    seatNumber: p.seatNumber,
    connected: p.connected,
    ready: p.ready,
    readyForNextRound: p.readyForNextRound,
    totalScore: p.totalScore,
    isHost: p.playerId === room.hostPlayerId,
    isBot: p.isBot,
  }));

  const chits: ChitSlotPublic[] = room.currentRound
    ? room.currentRound.chitPickByIndex.map((pickedByPlayerId, index) => ({
        index,
        pickedByPlayerId,
      }))
    : [];

  return {
    roomId: room.roomId,
    roomCode: room.roomCode,
    visibility: room.visibility,
    status: room.status,
    hostPlayerId: room.hostPlayerId,
    players,
    roundNumber: room.roundNumber,
    maxRounds: room.maxRounds,
    houseRules: room.houseRules,
    currentRoundId: room.currentRound?.roundId,
    chits,
    phaseEndsAt: room.phaseEndsAt,
    serverTime: Date.now(),
    publicReveals: room.currentRound?.publicReveals ?? [],
    spyglassUsedInMatch: room.secretClueUsedInMatch,
    recentEmotes: room.currentRound?.recentEmotes ?? [],
    lastRoundResult: room.lastRoundResult,
    matchResult: room.matchResult,
    createdAt: room.createdAt,
  };
}
