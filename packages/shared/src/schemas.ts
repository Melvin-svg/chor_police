import { z } from "zod";
import {
  NICKNAME_MAX_LENGTH,
  NICKNAME_MIN_LENGTH,
  ROOM_CODE_LENGTH,
} from "./constants.js";

export const nicknameSchema = z
  .string()
  .trim()
  .min(NICKNAME_MIN_LENGTH, `Nickname must be at least ${NICKNAME_MIN_LENGTH} characters`)
  .max(NICKNAME_MAX_LENGTH, `Nickname must be at most ${NICKNAME_MAX_LENGTH} characters`)
  .regex(/^[\p{L}\p{N}_\- ]+$/u, "Nickname may only contain letters, numbers, spaces, hyphens, and underscores");

export const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .length(ROOM_CODE_LENGTH, `Room code must be ${ROOM_CODE_LENGTH} characters`)
  .regex(/^[A-Z0-9]+$/, "Room code must be alphanumeric");

export const playerHelloSchema = z.object({
  nickname: nicknameSchema,
  sessionToken: z.string().min(16).max(256).optional(),
});

export const queueJoinSchema = z.object({
  mode: z.literal("QUICK_PLAY"),
});

export const emptyPayloadSchema = z.object({}).optional().default({});

export const roomCreateSchema = z.object({
  maxRounds: z.number().int().min(1).max(20).optional(),
  wrongGuessRule: z.enum(["CLASSIC_FIXED", "CHOR_STEALS_SIPAHI"]).optional(),
  winCondition: z.enum(["ROUNDS", "TARGET_SCORE"]).optional(),
  targetScore: z.number().int().min(1000).max(20000).optional(),
});

export const gamePickChitSchema = z.object({
  chitIndex: z.number().int().min(0).max(4),
  roundId: z.string().uuid().optional(),
});

export const gameSecretClueSchema = z.object({
  roundId: z.string().uuid().optional(),
});

export const gameEmoteSchema = z.object({
  emote: z.enum(["SWEATING", "INNOCENT", "POINTING", "SMIRKING"]),
  roundId: z.string().uuid().optional(),
});

export const roomJoinSchema = z.object({
  roomCode: roomCodeSchema,
});

export const lobbyReadySchema = z.object({
  ready: z.boolean(),
});

export const roomKickSchema = z.object({
  targetPlayerId: z.string().uuid(),
});

export const gameGuessSchema = z.object({
  targetPlayerId: z.string().uuid(),
  roundId: z.string().uuid().optional(),
});

export const guestSessionRequestSchema = z.object({
  nickname: nicknameSchema,
});
