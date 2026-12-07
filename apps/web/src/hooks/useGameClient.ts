import { useCallback, useEffect, useRef, useState } from "react";
import {
  SOCKET_EVENTS,
  type EmoteType,
  type ErrorPayload,
  type HouseRulesConfig,
  type MatchResultPayload,
  type PublicRoomState,
  type QueueStatusPayload,
  type RoundResultPayload,
  type SecretCluePayload,
  type YourRolePayload,
} from "@rrcs/shared";
import {
  createGameSocket,
  loadStoredSession,
  saveStoredSession,
  type GameSocket,
  type StoredGuestSession,
} from "../lib/socket";
import { soundFX } from "../lib/sound";

export interface GameClientState {
  connected: boolean;
  session: StoredGuestSession | null;
  queueStatus: QueueStatusPayload;
  room: PublicRoomState | null;
  myRole: YourRolePayload | null;
  secretClue: SecretCluePayload | null;
  roundResult: RoundResultPayload | null;
  matchResult: MatchResultPayload | null;
  error: ErrorPayload | null;
  serverClockOffsetMs: number;
}

export interface UseGameClientOptions {
  isolated?: boolean;
  muteSound?: boolean;
}

export function useGameClient(options: UseGameClientOptions = {}) {
  const isolated = Boolean(options.isolated);
  const muteSound = Boolean(options.muteSound);
  const socketRef = useRef<GameSocket | null>(null);
  const sessionRef = useRef<StoredGuestSession | null>(isolated ? null : loadStoredSession());
  const [state, setState] = useState<GameClientState>(() => ({
    connected: false,
    session: isolated ? null : loadStoredSession(),
    queueStatus: { status: "IDLE" },
    room: null,
    myRole: null,
    secretClue: null,
    roundResult: null,
    matchResult: null,
    error: null,
    serverClockOffsetMs: 0,
  }));

  useEffect(() => {
    const existing = isolated ? null : loadStoredSession();
    const socket = createGameSocket(existing?.sessionToken, isolated);
    socketRef.current = socket;

    socket.on("connect", () => {
      setState((prev) => ({ ...prev, connected: true, error: null }));
      const stored = isolated ? sessionRef.current : loadStoredSession();
      if (stored) {
        socket.emit(SOCKET_EVENTS.CLIENT.PLAYER_HELLO, {
          nickname: stored.nickname,
          sessionToken: stored.sessionToken,
        });
      }
    });

    socket.on("disconnect", () => {
      setState((prev) => ({ ...prev, connected: false }));
    });

    socket.on(SOCKET_EVENTS.SERVER.SESSION_READY, (payload) => {
      sessionRef.current = payload;
      if (!isolated) {
        saveStoredSession(payload);
      }
      setState((prev) => ({
        ...prev,
        session: payload,
        error: null,
      }));
    });

    socket.on(SOCKET_EVENTS.SERVER.QUEUE_STATUS, (payload) => {
      setState((prev) => ({ ...prev, queueStatus: payload }));
    });

    socket.on(SOCKET_EVENTS.SERVER.MATCH_FOUND, () => {
      setState((prev) => ({ ...prev, queueStatus: { status: "MATCHED" } }));
    });

    socket.on(SOCKET_EVENTS.SERVER.ROOM_STATE, (room) => {
      const offset = room.serverTime - Date.now();
      setState((prev) => {
        const isNewWaiting = room.status === "WAITING";
        const roundChanged =
          Boolean(room.currentRoundId) &&
          prev.myRole?.roundId !== room.currentRoundId;
        return {
          ...prev,
          room,
          serverClockOffsetMs: offset,
          myRole: isNewWaiting || roundChanged ? null : prev.myRole,
          secretClue:
            isNewWaiting || roundChanged || room.status === "ROUND_RESULT"
              ? null
              : prev.secretClue,
          roundResult: room.lastRoundResult ?? (isNewWaiting || roundChanged ? null : prev.roundResult),
          matchResult: room.matchResult ?? (isNewWaiting ? null : prev.matchResult),
        };
      });
    });

    socket.on(SOCKET_EVENTS.SERVER.GAME_YOUR_ROLE, (payload) => {
      if (!muteSound) soundFX.playReveal(payload.role);
      setState((prev) => ({ ...prev, myRole: payload }));
    });

    socket.on(SOCKET_EVENTS.SERVER.GAME_SECRET_CLUE, (payload) => {
      if (!muteSound) soundFX.playClick();
      setState((prev) => ({ ...prev, secretClue: payload }));
    });

    socket.on(SOCKET_EVENTS.SERVER.ROUND_RESULT, (payload) => {
      if (!muteSound) {
        if (payload.isCorrect) {
          soundFX.playWin();
        } else {
          soundFX.playLose();
        }
      }
      setState((prev) => ({ ...prev, roundResult: payload }));
    });

    socket.on(SOCKET_EVENTS.SERVER.MATCH_RESULT, (payload) => {
      if (!muteSound) soundFX.playWin();
      setState((prev) => ({ ...prev, matchResult: payload }));
    });

    socket.on(SOCKET_EVENTS.SERVER.ROOM_CLOSED, () => {
      setState((prev) => ({
        ...prev,
        room: null,
        myRole: null,
        secretClue: null,
        roundResult: null,
        matchResult: null,
      }));
    });

    socket.on(SOCKET_EVENTS.SERVER.ERROR_MESSAGE, (payload) => {
      setState((prev) => {
        const wasKicked = payload.code === "KICKED_FROM_ROOM";
        return {
          ...prev,
          error: payload,
          ...(wasKicked
            ? {
                room: null,
                myRole: null,
                secretClue: null,
                roundResult: null,
                matchResult: null,
              }
            : {}),
        };
      });
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [isolated, muteSound]);

  const clearError = useCallback(() => {
    setState((prev) => ({ ...prev, error: null }));
  }, []);

  const setNickname = useCallback(
    (nickname: string) => {
      const stored = isolated ? sessionRef.current : loadStoredSession();
      socketRef.current?.emit(SOCKET_EVENTS.CLIENT.PLAYER_HELLO, {
        nickname,
        sessionToken: stored?.sessionToken,
      });
    },
    [isolated]
  );

  const joinQuickPlay = useCallback(() => {
    socketRef.current?.emit(SOCKET_EVENTS.CLIENT.QUEUE_JOIN, { mode: "QUICK_PLAY" });
  }, []);

  const leaveQuickPlay = useCallback(() => {
    socketRef.current?.emit(SOCKET_EVENTS.CLIENT.QUEUE_LEAVE, {});
    setState((prev) => ({ ...prev, queueStatus: { status: "IDLE" } }));
  }, []);

  const createPrivateRoom = useCallback((options?: Partial<HouseRulesConfig>) => {
    socketRef.current?.emit(SOCKET_EVENTS.CLIENT.ROOM_CREATE, options ?? {});
  }, []);

  const joinPrivateRoom = useCallback((roomCode: string) => {
    socketRef.current?.emit(SOCKET_EVENTS.CLIENT.ROOM_JOIN, {
      roomCode: roomCode.trim().toUpperCase(),
    });
  }, []);

  const leaveRoom = useCallback(() => {
    socketRef.current?.emit(SOCKET_EVENTS.CLIENT.ROOM_LEAVE, {});
    setState((prev) => ({
      ...prev,
      room: null,
      myRole: null,
      secretClue: null,
      roundResult: null,
      matchResult: null,
      queueStatus: { status: "IDLE" },
    }));
  }, []);

  const closeRoom = useCallback(() => {
    socketRef.current?.emit(SOCKET_EVENTS.CLIENT.ROOM_CLOSE, {});
    setState((prev) => ({
      ...prev,
      room: null,
      myRole: null,
      secretClue: null,
      roundResult: null,
      matchResult: null,
      queueStatus: { status: "IDLE" },
    }));
  }, []);

  const toggleReady = useCallback((ready: boolean) => {
    socketRef.current?.emit(SOCKET_EVENTS.CLIENT.LOBBY_READY, { ready });
  }, []);

  const startMatch = useCallback(() => {
    if (!muteSound) soundFX.playShuffle();
    socketRef.current?.emit(SOCKET_EVENTS.CLIENT.ROOM_START, {});
  }, [muteSound]);

  const pickChit = useCallback(
    (chitIndex: number) => {
      if (!muteSound) soundFX.playClick();
      socketRef.current?.emit(SOCKET_EVENTS.CLIENT.GAME_PICK_CHIT, {
        chitIndex,
        roundId: state.room?.currentRoundId,
      });
    },
    [muteSound, state.room?.currentRoundId]
  );

  const requestSecretClue = useCallback(() => {
    socketRef.current?.emit(SOCKET_EVENTS.CLIENT.GAME_SECRET_CLUE, {
      roundId: state.room?.currentRoundId,
    });
  }, [state.room?.currentRoundId]);

  const sendEmote = useCallback(
    (emote: EmoteType) => {
      if (!muteSound) soundFX.playClick();
      socketRef.current?.emit(SOCKET_EVENTS.CLIENT.GAME_EMOTE, {
        emote,
        roundId: state.room?.currentRoundId,
      });
    },
    [muteSound, state.room?.currentRoundId]
  );

  const kickPlayer = useCallback((targetPlayerId: string) => {
    socketRef.current?.emit(SOCKET_EVENTS.CLIENT.ROOM_KICK, { targetPlayerId });
  }, []);

  const fillWithBots = useCallback(() => {
    if (!muteSound) soundFX.playClick();
    socketRef.current?.emit(SOCKET_EVENTS.CLIENT.ROOM_FILL_BOTS, {});
  }, [muteSound]);

  const clearBots = useCallback(() => {
    if (!muteSound) soundFX.playClick();
    socketRef.current?.emit(SOCKET_EVENTS.CLIENT.ROOM_CLEAR_BOTS, {});
  }, [muteSound]);

  const submitGuess = useCallback(
    (targetPlayerId: string) => {
      if (!muteSound) soundFX.playAccuse();
      socketRef.current?.emit(SOCKET_EVENTS.CLIENT.GAME_GUESS, {
        targetPlayerId,
        roundId: state.room?.currentRoundId,
      });
    },
    [muteSound, state.room?.currentRoundId]
  );

  const markReadyNextRound = useCallback(() => {
    socketRef.current?.emit(SOCKET_EVENTS.CLIENT.ROUND_READY, {});
  }, []);

  const requestRematch = useCallback(() => {
    socketRef.current?.emit(SOCKET_EVENTS.CLIENT.MATCH_REMATCH, {});
  }, []);

  return {
    state,
    actions: {
      clearError,
      setNickname,
      joinQuickPlay,
      leaveQuickPlay,
      createPrivateRoom,
      joinPrivateRoom,
      leaveRoom,
      closeRoom,
      toggleReady,
      startMatch,
      kickPlayer,
      fillWithBots,
      clearBots,
      pickChit,
      requestSecretClue,
      sendEmote,
      submitGuess,
      markReadyNextRound,
      requestRematch,
    },
  };
}
