import type { HouseRulesConfig, Role } from "./constants.js";

export type RoomStatus =
  | "WAITING"
  | "COUNTDOWN"
  | "ROLE_REVEAL"
  | "GUESSING"
  | "ROUND_RESULT"
  | "MATCH_RESULT"
  | "CLOSED";

export type RoomVisibility = "PUBLIC" | "PRIVATE";

export interface PublicPlayer {
  playerId: string;
  nickname: string;
  seatNumber: number;
  connected: boolean;
  ready: boolean;
  readyForNextRound: boolean;
  totalScore: number;
  isHost: boolean;
  isBot?: boolean;
}

export interface PublicRevealEntry {
  playerId: string;
  role: Role;
  roundNumber: number;
}

export interface RoundScoreEntry {
  playerId: string;
  nickname: string;
  role: Role;
  rolePoints: number;
  guessBonus: number;
  roundTotal: number;
  cumulativeTotal: number;
}

export interface RoundResultPayload {
  roomId: string;
  roundId: string;
  roundNumber: number;
  sipahiPlayerId: string;
  guessedPlayerId: string | null;
  chorPlayerId: string;
  isCorrect: boolean;
  timedOut: boolean;
  scores: RoundScoreEntry[];
}

export interface LeaderboardEntry {
  rank: number;
  playerId: string;
  nickname: string;
  totalScore: number;
  isWinner: boolean;
}

export interface ChitSlotPublic {
  index: number;
  pickedByPlayerId: string | null;
}

export interface MatchAward {
  id: "SHERLOCK_SIPAHI" | "MASTERMIND_CHOR" | "BORN_ROYALTY";
  title: string;
  subtitle: string;
  playerId: string;
  nickname: string;
  metricLabel: string;
}

export interface MatchResultPayload {
  roomId: string;
  maxRounds: number;
  roundsPlayed: number;
  houseRules: HouseRulesConfig;
  isTie: boolean;
  winnerIds: string[];
  leaderboard: LeaderboardEntry[];
  awards: MatchAward[];
  roundHistory: RoundResultPayload[];
}

export type EmoteType = "SWEATING" | "INNOCENT" | "POINTING" | "SMIRKING";

export interface SeatEmote {
  playerId: string;
  emote: EmoteType;
  at: number;
}

export interface PublicRoomState {
  roomId: string;
  roomCode?: string;
  visibility: RoomVisibility;
  status: RoomStatus;
  hostPlayerId: string;
  players: PublicPlayer[];
  roundNumber: number;
  maxRounds: number;
  houseRules: HouseRulesConfig;
  currentRoundId?: string;
  chits: ChitSlotPublic[];
  phaseEndsAt: number | null;
  serverTime: number;
  publicReveals: PublicRevealEntry[];
  spyglassUsedInMatch: boolean;
  recentEmotes: SeatEmote[];
  lastRoundResult?: RoundResultPayload;
  matchResult?: MatchResultPayload;
  createdAt: number;
}

export interface NetworkInfoPayload {
  port: number;
  lanUrls: string[];
  primaryLanUrl: string | null;
}

export interface SecretCluePayload {
  roundId: string;
  clueText: string;
  clearedPlayerId: string;
}

export type QueueStatusType = "IDLE" | "QUEUED" | "MATCHED" | "CANCELLED";

export interface QueueStatusPayload {
  status: QueueStatusType;
  position?: number;
  queueSize?: number;
  roomId?: string;
}

export interface YourRolePayload {
  roomId: string;
  roundId: string;
  roundNumber: number;
  role: Role;
}

export interface ErrorPayload {
  code: string;
  message: string;
}
