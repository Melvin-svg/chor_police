import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { AlertCircle, FlaskConical, Volume2, VolumeX, X } from "lucide-react";
import { useGameClient } from "./hooks/useGameClient";
import { soundFX } from "./lib/sound";
import { GamePage } from "./pages/GamePage";
import { HomePage } from "./pages/HomePage";
import { LobbyPage } from "./pages/LobbyPage";
import { ResultsPage } from "./pages/ResultsPage";

const SandboxPage = lazy(() =>
  import("./pages/SandboxPage").then((mod) => ({ default: mod.SandboxPage }))
);

function extractInviteCodeFromUrl(): string {
  const match = window.location.pathname.match(/^\/join\/([A-Za-z0-9]{6})\/?$/);
  return match ? match[1].toUpperCase() : "";
}

function ChitMark() {
  return (
    <svg viewBox="0 0 32 32" className="h-8 w-8 shrink-0" aria-hidden="true">
      <rect x="6" y="5" width="18" height="22" rx="2" fill="#fffdf7" stroke="#2b1d16" strokeWidth="1.8" transform="rotate(-10 15 16)" />
      <rect x="9" y="6" width="18" height="22" rx="2" fill="#fffdf7" stroke="#2b1d16" strokeWidth="1.8" transform="rotate(6 18 17)" />
      <path d="M13 13 L17 10 L21 13 L20.5 17 H13.5 Z" fill="#e2a325" stroke="#2b1d16" strokeWidth="1.4" strokeLinejoin="round" transform="rotate(6 18 17)" />
      <path d="M13 21 H22" stroke="#b3352b" strokeWidth="1.6" strokeLinecap="round" transform="rotate(6 18 17)" />
    </svg>
  );
}

export function App() {
  const { state, actions } = useGameClient();
  const initialInviteCode = useMemo(() => extractInviteCodeFromUrl(), []);
  const autoJoinedRef = useRef(false);
  const [muted, setMuted] = useState(() => soundFX.isMuted());
  const [sandboxMode, setSandboxMode] = useState(() => window.location.pathname.startsWith("/sandbox"));
  const [crownTaps, setCrownTaps] = useState(0);
  const [secretUnlocked, setSecretUnlocked] = useState(false);

  useEffect(() => {
    if (initialInviteCode && state.connected && state.session && !state.room && !autoJoinedRef.current) {
      autoJoinedRef.current = true;
      actions.joinPrivateRoom(initialInviteCode);
      window.history.replaceState({}, "", "/");
    }
  }, [initialInviteCode, state.connected, state.session, state.room, actions]);

  const toggleMute = () => {
    const next = !muted;
    soundFX.setMuted(next);
    setMuted(next);
    if (!next) soundFX.playClick();
  };

  const handleCrownTap = () => {
    const next = crownTaps + 1;
    if (next >= 5) {
      setCrownTaps(0);
      setSecretUnlocked((v) => !v);
      soundFX.playReveal("RAJA");
    } else {
      setCrownTaps(next);
    }
  };

  const activeRoom = state.room;
  const myPlayerId = state.session?.playerId ?? "";

  const viewKey = sandboxMode
    ? "sandbox"
    : !activeRoom
    ? "home"
    : activeRoom.status === "WAITING"
    ? "lobby"
    : activeRoom.status === "MATCH_RESULT" && state.matchResult
    ? "results"
    : "game";

  const renderContent = () => {
    if (sandboxMode) {
      return (
        <Suspense
          fallback={
            <div className="panel mx-auto max-w-md p-8 text-center text-ink-soft">
              Loading 5-player test lab...
            </div>
          }
        >
          <SandboxPage />
        </Suspense>
      );
    }

    if (!activeRoom) {
      return (
        <HomePage
          connected={state.connected}
          currentNickname={state.session?.nickname}
          initialJoinCode={initialInviteCode}
          onSaveNickname={actions.setNickname}
          onCreateRoom={actions.createPrivateRoom}
          onJoinRoom={actions.joinPrivateRoom}
        />
      );
    }

    if (activeRoom.status === "WAITING") {
      return (
        <LobbyPage
          room={activeRoom}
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

    if (activeRoom.status === "MATCH_RESULT" && state.matchResult) {
      return (
        <ResultsPage
          room={activeRoom}
          matchResult={state.matchResult}
          myPlayerId={myPlayerId}
          onRematch={actions.requestRematch}
          onLeaveRoom={actions.leaveRoom}
        />
      );
    }

    return (
      <GamePage
        room={activeRoom}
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

  return (
    <MotionConfig reducedMotion="user">
      <div className="print-band" aria-hidden="true" />
      <div className="min-h-svh px-4 pb-[max(3rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 lg:px-8">
        <nav
          className="mx-auto mb-5 flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2"
          aria-label="Game status"
        >
          <button
            type="button"
            onClick={handleCrownTap}
            className="flex items-center gap-2 rounded-lg text-left"
            aria-label="King Queen Chor Police"
          >
            <ChitMark />
            <span className="font-display text-xl leading-none text-ink">
              King Queen <span className="text-madder">Chor</span> Police
            </span>
            {secretUnlocked && (
              <span className="tag bg-haldi-tint text-haldi-deep">Backbench legend</span>
            )}
          </button>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            {state.session && (
              <span className="hidden font-semibold text-ink sm:inline">{state.session.nickname}</span>
            )}
            <span
              className={`tag ${state.connected ? "bg-leaf-tint text-leaf" : "bg-madder-tint text-madder"}`}
              role="status"
            >
              <span
                className={`h-2 w-2 rounded-full ${state.connected ? "bg-leaf" : "animate-pulse bg-madder"}`}
                aria-hidden="true"
              />
              {state.connected ? "Connected" : "Connecting"}
            </span>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? "Turn sound on" : "Mute sound"}
              aria-pressed={!muted}
              className="btn btn-ghost btn-sm px-2.5"
            >
              {muted ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setSandboxMode((v) => !v);
              }}
              aria-pressed={sandboxMode}
              className={`btn btn-sm ${sandboxMode ? "btn-indigo" : "btn-ghost"}`}
            >
              <FlaskConical className="h-4 w-4" aria-hidden="true" />
              {sandboxMode ? "Exit test lab" : "Test lab"}
            </button>
          </div>
        </nav>

        <AnimatePresence>
          {state.error && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              role="alert"
              className="mx-auto mb-5 flex max-w-6xl items-center justify-between gap-3 rounded-xl border border-madder/30 bg-madder-tint px-4 py-2.5 text-ink"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-5 w-5 shrink-0 text-madder" aria-hidden="true" />
                <span>{state.error.message}</span>
              </div>
              <button
                type="button"
                onClick={actions.clearError}
                aria-label="Dismiss"
                className="rounded-lg p-1.5 hover:bg-madder/10"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <main>
          <AnimatePresence mode="wait">
            <motion.div
              key={viewKey}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              {renderContent()}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </MotionConfig>
  );
}

export default App;
