import { useEffect, useRef, useState } from "react";
import {
  ROLE_METADATA,
  type WinConditionMode,
  type WrongGuessRule,
} from "@rrcs/shared";
import { Award, Check, Crosshair, LayoutGrid, Maximize2, Play, RotateCcw } from "lucide-react";
import { RolePortrait } from "../components/RolePortrait";
import { Timer } from "../components/Timer";
import { ROLE_TONES } from "../lib/theme";
import { useGameClient } from "../hooks/useGameClient";
import { GamePage } from "./GamePage";
import { HomePage } from "./HomePage";
import { LobbyPage } from "./LobbyPage";
import { ResultsPage } from "./ResultsPage";

const DEFAULT_NAMES = ["Aarav", "Diya", "Kabir", "Meera", "Rohan"];

export function SandboxPage() {
  const slot0 = useGameClient({ isolated: true, muteSound: false });
  const slot1 = useGameClient({ isolated: true, muteSound: true });
  const slot2 = useGameClient({ isolated: true, muteSound: true });
  const slot3 = useGameClient({ isolated: true, muteSound: true });
  const slot4 = useGameClient({ isolated: true, muteSound: true });
  const slots = [slot0, slot1, slot2, slot3, slot4];

  const [names, setNames] = useState<string[]>(DEFAULT_NAMES);
  const [wrongGuessRule, setWrongGuessRule] = useState<WrongGuessRule>("CHOR_STEALS_SIPAHI");
  const [winCondition, setWinCondition] = useState<WinConditionMode>("ROUNDS");
  const [maxRounds, setMaxRounds] = useState(5);
  const [targetScore, setTargetScore] = useState(5000);
  const [viewMode, setViewMode] = useState<"grid" | "focus">("grid");
  const [focusedIdx, setFocusedIdx] = useState(0);
  const [pendingAutoJoinCode, setPendingAutoJoinCode] = useState<string | null>(null);

  const pendingCreateAfterSignInRef = useRef(false);
  const autoCreateRequestedRef = useRef(false);
  const autoReadyAndStartRef = useRef(false);
  const sentReadyIdsRef = useRef<Set<string>>(new Set());

  const allConnected = slots.every((s) => s.state.connected);
  const allSignedIn = slots.every((s) => Boolean(s.state.session));
  const hostRoom = slot0.state.room;
  const hostInLobby = hostRoom?.status === "WAITING";
  const allInSameRoom =
    Boolean(hostRoom) && slots.every((s) => s.state.room?.roomId === hostRoom?.roomId);
  const allReady =
    allInSameRoom &&
    Boolean(hostRoom) &&
    hostRoom!.players.length === 5 &&
    hostRoom!.players.every((p) => p.ready);

  // Trigger room creation as soon as all 5 sessions are authenticated
  useEffect(() => {
    if (pendingCreateAfterSignInRef.current && allSignedIn && !hostRoom) {
      pendingCreateAfterSignInRef.current = false;
      autoCreateRequestedRef.current = true;
      slot0.actions.createPrivateRoom({
        wrongGuessRule,
        winCondition,
        maxRounds,
        targetScore,
      });
    }
  }, [allSignedIn, hostRoom, wrongGuessRule, winCondition, maxRounds, targetScore, slot0.actions]);

  // Once host room has a roomCode, auto-join slots 2..5
  useEffect(() => {
    if (autoCreateRequestedRef.current && hostRoom?.roomCode) {
      autoCreateRequestedRef.current = false;
      setPendingAutoJoinCode(hostRoom.roomCode);
    }
  }, [hostRoom?.roomCode]);

  useEffect(() => {
    if (!pendingAutoJoinCode) return;
    const code = pendingAutoJoinCode;
    setPendingAutoJoinCode(null);
    slots.slice(1).forEach((s) => {
      if (s.state.session && !s.state.room) {
        s.actions.joinPrivateRoom(code);
      }
    });
  }, [pendingAutoJoinCode, slots]);

  // Quick Launch flow: once all 5 are in the room, mark all ready once and start match
  useEffect(() => {
    if (!autoReadyAndStartRef.current || !hostRoom || hostRoom.status !== "WAITING") return;
    if (!allInSameRoom || hostRoom.players.length < 5) return;

    const unreadySlots = slots.filter((s) => {
      const pid = s.state.session?.playerId;
      const me = hostRoom.players.find((p) => p.playerId === pid);
      return Boolean(pid && !me?.ready && !sentReadyIdsRef.current.has(pid));
    });

    if (unreadySlots.length > 0) {
      unreadySlots.forEach((s) => {
        const pid = s.state.session?.playerId;
        if (pid) sentReadyIdsRef.current.add(pid);
        s.actions.toggleReady(true);
      });
      return;
    }

    if (allReady) {
      autoReadyAndStartRef.current = false;
      sentReadyIdsRef.current.clear();
      slot0.actions.startMatch();
    }
  }, [hostRoom, allInSameRoom, allReady, slots, slot0.actions]);

  const handleSpawnFive = () => {
    slots.forEach((s, i) => {
      const nick = names[i]?.trim() || DEFAULT_NAMES[i];
      s.actions.setNickname(nick);
    });
  };

  const handleCreateAndJoinAll = () => {
    const createOpts = { wrongGuessRule, winCondition, maxRounds, targetScore };
    if (!allSignedIn) {
      pendingCreateAfterSignInRef.current = true;
      handleSpawnFive();
      return;
    }
    autoCreateRequestedRef.current = true;
    slot0.actions.createPrivateRoom(createOpts);
  };

  const handleInstantStartMatch = () => {
    autoReadyAndStartRef.current = true;
    if (!hostRoom) {
      handleCreateAndJoinAll();
    }
  };

  const handleReadyAll = () => {
    slots.forEach((s) => {
      const me = s.state.room?.players.find(
        (p) => p.playerId === s.state.session?.playerId
      );
      if (s.state.room?.status === "WAITING" && !me?.ready) {
        s.actions.toggleReady(true);
      }
    });
  };

  const handlePickAllChits = () => {
    const chits = hostRoom?.chits ?? [];
    const freeIndices = chits
      .filter((c) => c.pickedByPlayerId === null)
      .map((c) => c.index);
    let cursor = 0;
    slots.forEach((s) => {
      if (!s.state.myRole && cursor < freeIndices.length) {
        s.actions.pickChit(freeIndices[cursor]);
        cursor += 1;
      }
    });
  };

  const handleReadyNextRoundAll = () => {
    slots.forEach((s) => {
      const me = s.state.room?.players.find(
        (p) => p.playerId === s.state.session?.playerId
      );
      if (s.state.room?.status === "ROUND_RESULT" && !me?.readyForNextRound) {
        s.actions.markReadyNextRound();
      }
    });
  };

  const handleResetAll = () => {
    pendingCreateAfterSignInRef.current = false;
    autoCreateRequestedRef.current = false;
    autoReadyAndStartRef.current = false;
    sentReadyIdsRef.current.clear();
    setPendingAutoJoinCode(null);

    const hostRoomId = slot0.state.room?.roomId;
    if (hostRoomId) {
      // Host closes the room atomically so all 5 seats are freed on the server regardless of phase
      slot0.actions.closeRoom();
    }
    slots.forEach((s) => {
      s.actions.clearError();
      if (s.state.room && s.state.room.roomId !== hostRoomId) {
        s.actions.leaveRoom();
      }
    });
  };

  const renderFullSlotView = (idx: number) => {
    const client = slots[idx];
    const { state, actions } = client;
    const room = state.room;
    const myPlayerId = state.session?.playerId ?? "";

    if (!room) {
      return (
        <HomePage
          connected={state.connected}
          currentNickname={state.session?.nickname}
          onSaveNickname={actions.setNickname}
          onCreateRoom={actions.createPrivateRoom}
          onJoinRoom={actions.joinPrivateRoom}
        />
      );
    }

    if (room.status === "WAITING") {
      return (
        <LobbyPage
          room={room}
          myPlayerId={myPlayerId}
          onToggleReady={actions.toggleReady}
          onStartMatch={actions.startMatch}
          onKickPlayer={actions.kickPlayer}
          onFillBots={actions.fillWithBots}
          onClearBots={actions.clearBots}
          onLeaveRoom={actions.leaveRoom}
        />
      );
    }

    if (room.status === "MATCH_RESULT" && state.matchResult) {
      return (
        <ResultsPage
          room={room}
          matchResult={state.matchResult}
          myPlayerId={myPlayerId}
          onRematch={actions.requestRematch}
          onLeaveRoom={actions.leaveRoom}
        />
      );
    }

    return (
      <GamePage
        room={room}
        myPlayerId={myPlayerId}
        myRole={state.myRole}
        secretClue={state.secretClue}
        roundResult={state.roundResult}
        serverClockOffsetMs={state.serverClockOffsetMs}
        onPickChit={actions.pickChit}
        onSubmitGuess={actions.submitGuess}
        onRequestSecretClue={actions.requestSecretClue}
        onSendEmote={actions.sendEmote}
        onReadyNextRound={actions.markReadyNextRound}
        onLeaveRoom={actions.leaveRoom}
      />
    );
  };

  const roundResult = slot0.state.roundResult;
  const firstSlotError = slots.find((s) => s.state.error)?.state.error;

  return (
    <div className="mx-auto max-w-7xl">
      {firstSlotError && (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-madder/30 bg-madder-tint px-4 py-2.5 text-sm text-ink"
        >
          <span>{firstSlotError.message}</span>
          <button
            type="button"
            onClick={() => slots.forEach((s) => s.actions.clearError())}
            className="btn btn-ghost btn-sm"
          >
            Dismiss
          </button>
        </div>
      )}
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[clamp(32px,5vw,46px)] text-ink">Five-player test lab</h1>
          <p className="mt-1 max-w-[46em] text-ink-soft">
            Five independent player connections in one tab. Run a whole match yourself, then open any seat full size.
          </p>
        </div>
        <div className="flex gap-2" role="group" aria-label="Layout">
          <button type="button" onClick={() => setViewMode("grid")} aria-pressed={viewMode === "grid"} className={`btn btn-sm ${viewMode === "grid" ? "btn-indigo" : "btn-ghost"}`}>
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            All five
          </button>
          <button type="button" onClick={() => setViewMode("focus")} aria-pressed={viewMode === "focus"} className={`btn btn-sm ${viewMode === "focus" ? "btn-indigo" : "btn-ghost"}`}>
            <Maximize2 className="h-4 w-4" aria-hidden="true" />
            One player
          </button>
        </div>
      </header>

      <section className="panel mb-5 p-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {names.map((name, i) => (
            <div key={i}>
              <label htmlFor={`sandbox-name-${i}`} className="label">
                Player {i + 1}
              </label>
              <input
                id={`sandbox-name-${i}`}
                type="text"
                value={name}
                maxLength={20}
                onChange={(e) => {
                  const next = [...names];
                  next[i] = e.target.value;
                  setNames(next);
                }}
                className="field mt-1 !min-h-10 !py-1.5"
              />
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          {!hostRoom && (
            <>
              <select aria-label="Wrong guess rule" value={wrongGuessRule} onChange={(e) => setWrongGuessRule(e.target.value as WrongGuessRule)} className="field !min-h-10 !w-auto !py-1.5 text-sm">
                <option value="CHOR_STEALS_SIPAHI">Chor steals 500</option>
                <option value="CLASSIC_FIXED">Classic scoring</option>
              </select>
              <select aria-label="Match goal" value={winCondition} onChange={(e) => setWinCondition(e.target.value as WinConditionMode)} className="field !min-h-10 !w-auto !py-1.5 text-sm">
                <option value="ROUNDS">Fixed rounds</option>
                <option value="TARGET_SCORE">Target score</option>
              </select>
              {winCondition === "ROUNDS" ? (
                <select aria-label="Rounds" value={maxRounds} onChange={(e) => setMaxRounds(Number(e.target.value))} className="field !min-h-10 !w-auto !py-1.5 text-sm">
                  {[3, 5, 7, 10].map((n) => (
                    <option key={n} value={n}>
                      {n} rounds
                    </option>
                  ))}
                </select>
              ) : (
                <select aria-label="Target score" value={targetScore} onChange={(e) => setTargetScore(Number(e.target.value))} className="field !min-h-10 !w-auto !py-1.5 text-sm">
                  {[3000, 5000, 7500].map((pts) => (
                    <option key={pts} value={pts}>
                      {pts.toLocaleString()} points
                    </option>
                  ))}
                </select>
              )}
              <button type="button" disabled={!allConnected} onClick={handleInstantStartMatch} className="btn btn-primary btn-sm">
                <Play className="h-4 w-4" aria-hidden="true" />
                Quick-launch a match
              </button>
              <button type="button" disabled={!allConnected} onClick={handleSpawnFive} className="btn btn-ghost btn-sm">
                1. Sign in all five
              </button>
              <button type="button" disabled={!allConnected} onClick={handleCreateAndJoinAll} className="btn btn-ghost btn-sm">
                2. Create room and join
              </button>
            </>
          )}

          {hostInLobby && (
            <button type="button" onClick={handleReadyAll} className="btn btn-leaf btn-sm">
              <Check className="h-4 w-4" aria-hidden="true" />
              Mark all ready
            </button>
          )}
          {hostInLobby && allReady && (
            <button type="button" onClick={slot0.actions.startMatch} className="btn btn-primary btn-sm">
              <Play className="h-4 w-4" aria-hidden="true" />
              Start match
            </button>
          )}
          {hostRoom?.status === "ROLE_REVEAL" && (
            <button type="button" onClick={handlePickAllChits} className="btn btn-haldi btn-sm">
              Pick chits for everyone
            </button>
          )}
          {hostRoom?.status === "ROUND_RESULT" && (
            <button type="button" onClick={handleReadyNextRoundAll} className="btn btn-haldi btn-sm">
              <Check className="h-4 w-4" aria-hidden="true" />
              Everyone to next round
            </button>
          )}
          {hostRoom && (
            <button type="button" onClick={handleResetAll} className="btn btn-ghost btn-sm ml-auto">
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reset lab
            </button>
          )}
        </div>

        {hostRoom && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cotton/70 px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-ink">
              <span>
                Phase <strong>{hostRoom.status.toLowerCase().replace("_", " ")}</strong>
              </span>
              {hostRoom.roomCode && (
                <span>
                  Code <strong className="font-mono">{hostRoom.roomCode}</strong>
                </span>
              )}
              {hostRoom.roundNumber > 0 && (
                <span className="num">
                  {hostRoom.houseRules.winCondition === "TARGET_SCORE"
                    ? `Round ${hostRoom.roundNumber} · target ${hostRoom.houseRules.targetScore.toLocaleString()}`
                    : `Round ${hostRoom.roundNumber} of ${hostRoom.maxRounds}`}
                </span>
              )}
              {hostRoom.status === "ROUND_RESULT" && roundResult && (
                <span className={`tag ${roundResult.isCorrect ? "bg-leaf-tint text-leaf" : "bg-madder-tint text-madder"}`}>
                  {roundResult.timedOut ? "Timed out" : roundResult.isCorrect ? "Chor caught" : "Chor escaped"}
                </span>
              )}
            </div>
            <Timer phaseEndsAt={hostRoom.phaseEndsAt} serverClockOffsetMs={slot0.state.serverClockOffsetMs} label={hostRoom.status} />
          </div>
        )}
      </section>

      {viewMode === "grid" ? (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {slots.map((client, idx) => {
            const { state, actions } = client;
            const session = state.session;
            const room = state.room;
            const me = room?.players.find((p) => p.playerId === session?.playerId);
            const myRole = state.myRole;
            const isSipahi = myRole?.role === "SIPAHI";
            const roundScore = state.roundResult?.scores.find((s) => s.playerId === session?.playerId);
            const myAwards = state.matchResult?.awards.filter((a) => a.playerId === session?.playerId) ?? [];
            const active = isSipahi && room?.status === "GUESSING";

            return (
              <div key={idx} className={`panel flex flex-col p-4 ${active ? "!border-leaf ring-2 ring-leaf/40" : ""}`}>
                <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-ink">{session?.nickname ?? names[idx]}</p>
                    <p className="text-sm text-ink-soft num">{me ? `Seat ${me.seatNumber} · ${me.totalScore.toLocaleString()} pts` : session ? "Signed in" : "Not signed in"}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFocusedIdx(idx);
                      setViewMode("focus");
                    }}
                    aria-label={`Open ${session?.nickname ?? names[idx]} full size`}
                    className="rounded-lg p-2 text-ink-soft hover:bg-cotton"
                  >
                    <Maximize2 className="h-4 w-4" />
                  </button>
                </div>

                {!session && (
                  <div className="py-6 text-center">
                    <button type="button" disabled={!state.connected} onClick={() => actions.setNickname(names[idx] || DEFAULT_NAMES[idx])} className="btn btn-indigo btn-sm">
                      Sign in
                    </button>
                  </div>
                )}

                {session && !room && <p className="py-6 text-center text-ink-soft">Waiting to join a room</p>}

                {room?.status === "WAITING" && me && (
                  <div className="mt-3 space-y-2">
                    <p className="text-sm text-ink-soft num">Lobby: {room.players.length}/5</p>
                    <button type="button" onClick={() => actions.toggleReady(!me.ready)} className={`btn btn-sm w-full ${me.ready ? "btn-leaf" : "btn-ghost"}`}>
                      {me.ready ? "Ready" : "Mark ready"}
                    </button>
                    {me.isHost && allReady && (
                      <button type="button" onClick={actions.startMatch} className="btn btn-primary btn-sm w-full">
                        Start match
                      </button>
                    )}
                  </div>
                )}

                {room && (room.status === "COUNTDOWN" || room.status === "ROLE_REVEAL" || room.status === "GUESSING") && (
                  <div className="mt-3 space-y-3">
                    {myRole ? (
                      <div className="chit-paper flex items-center gap-3 rounded-md py-2 pl-9 pr-3">
                        <RolePortrait role={myRole.role} className="h-12 w-12 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-hand text-2xl font-bold leading-none" style={{ color: ROLE_TONES[myRole.role].ink }}>
                            {ROLE_METADATA[myRole.role].name}
                          </p>
                          <p className="text-sm text-ink-soft num">{ROLE_METADATA[myRole.role].defaultPoints} pts</p>
                        </div>
                      </div>
                    ) : room.status === "ROLE_REVEAL" ? (
                      <div>
                        <p className="text-center text-sm text-ink-soft">Pick a chit</p>
                        <div className="mt-1.5 flex flex-wrap justify-center gap-1.5">
                          {room.chits.map((c) => (
                            <button
                              key={c.index}
                              type="button"
                              disabled={Boolean(c.pickedByPlayerId)}
                              onClick={() => actions.pickChit(c.index)}
                              className="chit-folded flex h-11 w-9 items-center justify-center rounded-[4px] font-hand text-ink disabled:opacity-30"
                            >
                              {c.index + 1}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="py-4 text-center text-ink-soft">Dealing chits…</p>
                    )}

                    {room.status === "GUESSING" && isSipahi && (
                      <div className="space-y-1.5">
                        <p className="text-sm font-bold text-leaf">Who's the Chor?</p>
                        {room.players
                          .filter((p) => p.playerId !== session?.playerId)
                          .map((target) => (
                            <button key={target.playerId} type="button" onClick={() => actions.submitGuess(target.playerId)} className="btn btn-ghost btn-sm w-full !justify-start">
                              <Crosshair className="h-4 w-4 text-madder" aria-hidden="true" />
                              {target.nickname}
                            </button>
                          ))}
                      </div>
                    )}
                    {room.status === "GUESSING" && !isSipahi && <p className="text-center text-sm text-ink-soft">Police is choosing…</p>}
                  </div>
                )}

                {room?.status === "ROUND_RESULT" && roundScore && (
                  <div className="mt-3 space-y-2">
                    <div className="flex items-center gap-3 rounded-xl bg-cotton/70 p-3">
                      <RolePortrait role={roundScore.role} className="h-11 w-11 shrink-0" />
                      <div>
                        <p className="font-bold text-ink">{ROLE_METADATA[roundScore.role].name}</p>
                        <p className="num">
                          <span className="font-semibold text-leaf">+{roundScore.roundTotal}</span>
                          <span className="text-sm text-ink-soft"> · total {roundScore.cumulativeTotal.toLocaleString()}</span>
                        </p>
                      </div>
                    </div>
                    <button type="button" disabled={me?.readyForNextRound} onClick={actions.markReadyNextRound} className="btn btn-primary btn-sm w-full">
                      {me?.readyForNextRound ? "Ready" : "Next round"}
                    </button>
                  </div>
                )}

                {room?.status === "MATCH_RESULT" && state.matchResult && (
                  <div className="mt-3 space-y-2 text-center">
                    <p className="font-display text-2xl text-ink">
                      {state.matchResult.winnerIds.includes(session?.playerId ?? "")
                        ? "Winner"
                        : `Rank ${state.matchResult.leaderboard.find((e) => e.playerId === session?.playerId)?.rank ?? "–"}`}
                    </p>
                    {myAwards.map((aw) => (
                      <span key={aw.id} className="tag bg-haldi-tint text-haldi-deep">
                        <Award className="h-3.5 w-3.5" aria-hidden="true" />
                        {aw.title}
                      </span>
                    ))}
                    {me?.isHost && (
                      <button type="button" onClick={actions.requestRematch} className="btn btn-primary btn-sm w-full">
                        Rematch
                      </button>
                    )}
                  </div>
                )}

                {state.error && <p className="mt-2 rounded-lg bg-madder-tint px-2 py-1 text-sm text-madder">{state.error.message}</p>}
              </div>
            );
          })}
        </section>
      ) : (
        <section>
          <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Player">
            {slots.map((client, idx) => {
              const role = client.state.myRole?.role;
              const guessing = role === "SIPAHI" && client.state.room?.status === "GUESSING";
              return (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={focusedIdx === idx}
                  onClick={() => setFocusedIdx(idx)}
                  className={`btn btn-sm ${focusedIdx === idx ? "btn-indigo" : guessing ? "btn-leaf" : "btn-ghost"}`}
                >
                  {client.state.session?.nickname ?? names[idx]}
                  {role && <span className="font-hand font-normal opacity-85">{ROLE_METADATA[role].name}</span>}
                </button>
              );
            })}
          </div>
          {renderFullSlotView(focusedIdx)}
        </section>
      )}
    </div>
  );
}
