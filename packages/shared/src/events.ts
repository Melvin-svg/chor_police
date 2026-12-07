import type { HouseRulesConfig } from "./constants.js";
import type {
  EmoteType,
  ErrorPayload,
  MatchResultPayload,
  PublicPlayer,
  PublicRevealEntry,
  PublicRoomState,
  QueueStatusPayload,
  RoundResultPayload,
  SecretCluePayload,
  YourRolePayload,
} from "./types.js";

export const SOCKET_EVENTS = {
  CLIENT: {
    PLAYER_HELLO: "player:hello",
    QUEUE_JOIN: "queue:join",
    QUEUE_LEAVE: "queue:leave",
    ROOM_CREATE: "room:create",
    ROOM_JOIN: "room:join",
    ROOM_LEAVE: "room:leave",
    ROOM_CLOSE: "room:close",
    ROOM_SYNC: "room:sync",
    ROOM_KICK: "room:kick",
    ROOM_FILL_BOTS: "room:fill-bots",
    ROOM_CLEAR_BOTS: "room:clear-bots",
    LOBBY_READY: "lobby:ready",
    ROOM_START: "room:start",
    GAME_PICK_CHIT: "game:pick-chit",
    GAME_GUESS: "game:guess",
    GAME_SECRET_CLUE: "game:secret-clue",
    GAME_EMOTE: "game:emote",
    ROUND_READY: "round:ready",
    MATCH_REMATCH: "match:rematch",
  },
  SERVER: {
    SESSION_READY: "session:ready",
    QUEUE_STATUS: "queue:status",
    MATCH_FOUND: "match:found",
    ROOM_STATE: "room:state",
    ROOM_CLOSED: "room:closed",
    PLAYER_JOINED: "player:joined",
    PLAYER_LEFT: "player:left",
    GAME_YOUR_ROLE: "game:your-role",
    GAME_PUBLIC_REVEAL: "game:public-reveal",
    GAME_GUESS_RESULT: "game:guess-result",
    GAME_SECRET_CLUE: "game:secret-clue",
    ROUND_RESULT: "round:result",
    MATCH_RESULT: "match:result",
    ERROR_MESSAGE: "error:message",
  },
} as const;

export interface ClientToServerEvents {
  "player:hello": (payload: { nickname: string; sessionToken?: string }) => void;
  "queue:join": (payload: { mode: "QUICK_PLAY" }) => void;
  "queue:leave": (payload?: Record<string, never>) => void;
  "room:create": (payload?: Partial<HouseRulesConfig>) => void;
  "room:join": (payload: { roomCode: string }) => void;
  "room:leave": (payload?: Record<string, never>) => void;
  "room:close": (payload?: Record<string, never>) => void;
  "room:sync": (payload?: Record<string, never>) => void;
  "room:kick": (payload: { targetPlayerId: string }) => void;
  "room:fill-bots": (payload?: Record<string, never>) => void;
  "room:clear-bots": (payload?: Record<string, never>) => void;
  "lobby:ready": (payload: { ready: boolean }) => void;
  "room:start": (payload?: Record<string, never>) => void;
  "game:pick-chit": (payload: { chitIndex: number; roundId?: string }) => void;
  "game:guess": (payload: { targetPlayerId: string; roundId?: string }) => void;
  "game:secret-clue": (payload?: { roundId?: string }) => void;
  "game:emote": (payload: { emote: EmoteType; roundId?: string }) => void;
  "round:ready": (payload?: Record<string, never>) => void;
  "match:rematch": (payload?: Record<string, never>) => void;
}

export interface ServerToClientEvents {
  "session:ready": (payload: {
    playerId: string;
    sessionToken: string;
    nickname: string;
  }) => void;
  "queue:status": (payload: QueueStatusPayload) => void;
  "match:found": (payload: { roomId: string }) => void;
  "room:state": (payload: PublicRoomState) => void;
  "room:closed": (payload: { roomId: string; reason: string }) => void;
  "player:joined": (payload: PublicPlayer) => void;
  "player:left": (payload: { playerId: string }) => void;
  "game:your-role": (payload: YourRolePayload) => void;
  "game:public-reveal": (payload: PublicRevealEntry) => void;
  "game:guess-result": (payload: {
    correct: boolean;
    guessedPlayerId: string | null;
    sipahiPlayerId: string;
  }) => void;
  "game:secret-clue": (payload: SecretCluePayload) => void;
  "round:result": (payload: RoundResultPayload) => void;
  "match:result": (payload: MatchResultPayload) => void;
  "error:message": (payload: ErrorPayload) => void;
}
