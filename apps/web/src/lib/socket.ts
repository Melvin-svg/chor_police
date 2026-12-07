import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@rrcs/shared";

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const SESSION_STORAGE_KEY = "rrcs.guestSession";

export interface StoredGuestSession {
  playerId: string;
  sessionToken: string;
  nickname: string;
}

export function loadStoredSession(): StoredGuestSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredGuestSession>;
    if (
      typeof parsed.playerId === "string" &&
      typeof parsed.sessionToken === "string" &&
      typeof parsed.nickname === "string"
    ) {
      return {
        playerId: parsed.playerId,
        sessionToken: parsed.sessionToken,
        nickname: parsed.nickname,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: StoredGuestSession): void {
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredSession(): void {
  try {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function createGameSocket(sessionToken?: string, forceNew = false): GameSocket {
  const apiUrl = import.meta.env.VITE_API_URL as string | undefined;
  return io(apiUrl || "/", {
    autoConnect: true,
    forceNew,
    multiplex: !forceNew,
    transports: ["websocket", "polling"],
    auth: sessionToken ? { sessionToken } : undefined,
  });
}
