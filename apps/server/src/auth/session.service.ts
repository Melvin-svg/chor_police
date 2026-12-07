import { nicknameSchema } from "@rrcs/shared";
import { env } from "../config/env.js";
import { generateId, generateSessionToken, hashToken } from "../utils/crypto.js";

export interface GuestSession {
  playerId: string;
  nickname: string;
  tokenHash: string;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export class SessionService {
  private readonly sessionsByHash = new Map<string, GuestSession>();
  private readonly sessionsByPlayerId = new Map<string, GuestSession>();

  createGuestSession(rawNickname: string): {
    playerId: string;
    nickname: string;
    sessionToken: string;
  } {
    const nickname = nicknameSchema.parse(rawNickname);
    const playerId = generateId();
    const sessionToken = generateSessionToken();
    const tokenHash = hashToken(sessionToken, env.SESSION_SECRET);
    const now = Date.now();

    const session: GuestSession = {
      playerId,
      nickname,
      tokenHash,
      createdAt: now,
      lastSeenAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };

    this.sessionsByHash.set(tokenHash, session);
    this.sessionsByPlayerId.set(playerId, session);

    return { playerId, nickname, sessionToken };
  }

  verifySessionToken(token: string): GuestSession | null {
    if (!token || typeof token !== "string") return null;
    const tokenHash = hashToken(token, env.SESSION_SECRET);
    const session = this.sessionsByHash.get(tokenHash);
    if (!session) return null;

    if (Date.now() > session.expiresAt) {
      this.sessionsByHash.delete(tokenHash);
      this.sessionsByPlayerId.delete(session.playerId);
      return null;
    }

    session.lastSeenAt = Date.now();
    return session;
  }

  getByPlayerId(playerId: string): GuestSession | null {
    const session = this.sessionsByPlayerId.get(playerId);
    if (!session) return null;
    if (Date.now() > session.expiresAt) {
      this.sessionsByHash.delete(session.tokenHash);
      this.sessionsByPlayerId.delete(playerId);
      return null;
    }
    return session;
  }

  updateNickname(playerId: string, rawNickname: string): GuestSession | null {
    const session = this.getByPlayerId(playerId);
    if (!session) return null;
    session.nickname = nicknameSchema.parse(rawNickname);
    session.lastSeenAt = Date.now();
    return session;
  }
}
