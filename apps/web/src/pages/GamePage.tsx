import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import type {
  EmoteType,
  PublicRoomState,
  RoundResultPayload,
  SecretCluePayload,
  YourRolePayload,
} from "@rrcs/shared";
import { Check, Eye, LogOut, Smartphone } from "lucide-react";
import { CelebrationBurst } from "../components/CelebrationBurst";
import { CharacterCard } from "../components/CharacterCard";
import { CourtTable } from "../components/CourtTable";
import { RoundScoreboard } from "../components/Scoreboard";
import { Timer } from "../components/Timer";
import { formatPoints } from "../lib/theme";
import { soundFX } from "../lib/sound";

interface GamePageProps {
  room: PublicRoomState;
  myPlayerId: string;
  myRole: YourRolePayload | null;
  secretClue: SecretCluePayload | null;
  roundResult: RoundResultPayload | null;
  serverClockOffsetMs: number;
  onPickChit: (chitIndex: number) => void;
  onSubmitGuess: (targetPlayerId: string) => void;
  onRequestSecretClue: () => void;
  onSendEmote?: (emote: EmoteType) => void;
  onReadyNextRound: () => void;
  onLeaveRoom: () => void;
}

function ShufflingChits({ shakeKey }: { shakeKey: number }) {
  return (
    <div className="relative mx-auto h-32 w-64" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <motion.span
          key={`${i}-${shakeKey}`}
          className="chit-folded absolute left-1/2 top-1/2 h-16 w-12 rounded-[4px]"
          initial={{ x: -24, y: -32, rotate: 0 }}
          animate={{
            x: [-24, -24 + (i - 2) * 38, -24 + (2 - i) * 22, -24 + (i - 2) * 44],
            y: [-32, -32 - (i % 2) * 18, -32 + (i % 3) * 8, -32 + Math.abs(i - 2) * 6],
            rotate: [0, (i - 2) * 14, (2 - i) * 10, (i - 2) * 8],
          }}
          transition={{ duration: 1.1, repeat: Infinity, repeatType: "mirror", ease: "easeInOut", delay: i * 0.05 }}
        />
      ))}
    </div>
  );
}

export function GamePage({
  room,
  myPlayerId,
  myRole,
  secretClue,
  roundResult,
  serverClockOffsetMs,
  onPickChit,
  onSubmitGuess,
  onRequestSecretClue,
  onSendEmote,
  onReadyNextRound,
  onLeaveRoom,
}: GamePageProps) {
  const me = room.players.find((p) => p.playerId === myPlayerId);
  const isSipahi = myRole?.role === "SIPAHI";
  const hasPickedChit = room.chits.some((c) => c.pickedByPlayerId === myPlayerId);
  const [shakeCount, setShakeCount] = useState(0);
  const nameOf = (id: string | null | undefined) => room.players.find((p) => p.playerId === id)?.nickname ?? "Someone";

  // Shake-to-shuffle on phones while the chits are being shuffled
  useEffect(() => {
    if (room.status !== "COUNTDOWN" && room.status !== "ROLE_REVEAL") return;
    let lastShake = 0;
    const handleMotion = (e: DeviceMotionEvent) => {
      const acc = e.accelerationIncludingGravity;
      if (!acc) return;
      const magnitude = Math.abs(acc.x ?? 0) + Math.abs(acc.y ?? 0) + Math.abs(acc.z ?? 0);
      const now = Date.now();
      if (magnitude > 28 && now - lastShake > 800) {
        lastShake = now;
        soundFX.playShuffle();
        setShakeCount((c) => c + 1);
      }
    };
    window.addEventListener("devicemotion", handleMotion);
    return () => window.removeEventListener("devicemotion", handleMotion);
  }, [room.status]);

  const sipahiName = nameOf(room.publicReveals.find((r) => r.role === "SIPAHI")?.playerId);
  const round = Math.max(1, room.roundNumber);
  const roundLabel =
    room.houseRules.winCondition === "TARGET_SCORE"
      ? `Round ${round} · first to ${formatPoints(room.houseRules.targetScore)}`
      : `Round ${round} of ${room.maxRounds}`;

  const phaseTitle =
    room.status === "COUNTDOWN"
      ? "Shuffling the chits"
      : room.status === "ROLE_REVEAL"
      ? hasPickedChit
        ? "Read your chit"
        : "Pick a chit"
      : room.status === "GUESSING"
      ? isSipahi
        ? "Find the Chor"
        : `${sipahiName} is the Police`
      : "The verdict";

  const verdict = (() => {
    if (!roundResult) return null;
    const sipahi = nameOf(roundResult.sipahiPlayerId);
    const chor = nameOf(roundResult.chorPlayerId);
    const accused = nameOf(roundResult.guessedPlayerId);
    const steals = room.houseRules.wrongGuessRule === "CHOR_STEALS_SIPAHI";
    if (roundResult.timedOut) {
      return {
        title: `Time ran out. ${chor} got away.`,
        sub: steals ? `${sipahi} never pointed, so the Chor keeps the Police's 500.` : `${sipahi} never pointed at anyone.`,
      };
    }
    if (roundResult.isCorrect) {
      return { title: `${sipahi} caught ${chor}!`, sub: `The Police earns the +500 catch bonus. The Chor scores nothing.` };
    }
    return {
      title: `${sipahi} pointed at ${accused}. ${chor} got away.`,
      sub: steals ? "Chor steals rule: the Chor walks off with the Police's 500." : "Classic rule: the Police keeps 500, the Chor still gets 0.",
    };
  })();

  const readyCount = room.players.filter((p) => p.readyForNextRound).length;
  const connectedCount = room.players.filter((p) => p.connected).length;

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-ink-soft num">{roundLabel}</p>
          <h1 className="text-[clamp(32px,5vw,46px)] text-ink">{phaseTitle}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Timer
            phaseEndsAt={room.phaseEndsAt}
            serverClockOffsetMs={serverClockOffsetMs}
            label={phaseTitle}
            enableTickSound={room.status === "GUESSING"}
          />
          <button type="button" onClick={onLeaveRoom} className="btn btn-ghost btn-sm" aria-label="Leave the game">
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        </div>
      </header>

      {room.status === "COUNTDOWN" && (
        <motion.section
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          className="panel px-6 py-10 text-center"
          aria-live="polite"
        >
          <ShufflingChits shakeKey={shakeCount} />
          <p className="mt-4 font-hand text-3xl text-ink">Five roles, five chits</p>
          <p className="mx-auto mt-1 max-w-md text-ink-soft">
            They land on the durrie in a moment. Grab one fast, before somebody takes the one you wanted.
          </p>
          <button
            type="button"
            onClick={() => {
              soundFX.playShuffle();
              setShakeCount((c) => c + 1);
            }}
            className="btn btn-ghost btn-sm mt-5"
          >
            <Smartphone className="h-4 w-4" aria-hidden="true" />
            Shake them (or shake your phone)
          </button>
        </motion.section>
      )}

      {(room.status === "ROLE_REVEAL" || room.status === "GUESSING") && (
        <div className="grid items-start gap-6 lg:grid-cols-12">
          <section className="lg:col-span-7" aria-label="The table">
            <CourtTable
              players={room.players}
              myPlayerId={myPlayerId}
              status={room.status}
              isSipahi={isSipahi}
              chits={room.chits}
              hasPickedChit={hasPickedChit}
              publicReveals={room.publicReveals}
              recentEmotes={room.recentEmotes}
              secretClue={secretClue}
              onPickChit={onPickChit}
              onAccusePlayer={onSubmitGuess}
            />
          </section>

          <section className="lg:col-span-5 lg:pt-6">
            {myRole ? (
              <CharacterCard role={myRole.role} roundKey={myRole.roundId} roundNumber={myRole.roundNumber} highlight={isSipahi} />
            ) : (
              <div className="chit-folded mx-auto flex max-w-[360px] flex-col items-center rounded-md px-6 py-10 text-center">
                <p className="font-hand text-3xl text-ink">No chit yet</p>
                <p className="mt-2 text-ink-soft">Tap one of the folded chits in the middle of the durrie.</p>
              </div>
            )}

            {room.status === "GUESSING" && (
              <div
                className={`mx-auto mt-5 max-w-[360px] space-y-3 rounded-2xl border px-4 py-3 ${
                  isSipahi ? "border-leaf/40 bg-leaf-tint" : "border-line bg-paper"
                }`}
                aria-live="polite"
              >
                {isSipahi ? (
                  <>
                    <p className="text-ink">
                      <strong>You&apos;re the Police.</strong> Everyone knows it. Tap the player you think is the Chor, then confirm.
                      Catch them for +500.
                    </p>
                    <button
                      type="button"
                      disabled={room.spyglassUsedInMatch || Boolean(secretClue)}
                      onClick={() => {
                        soundFX.playClick();
                        onRequestSecretClue();
                      }}
                      className="btn btn-indigo btn-sm w-full"
                    >
                      <Eye className="h-4 w-4" aria-hidden="true" />
                      {secretClue
                        ? "Royal Spyglass used this round"
                        : room.spyglassUsedInMatch
                        ? "Royal Spyglass already spent"
                        : "Use Royal Spyglass (1 per match)"}
                    </button>
                  </>
                ) : (
                  <>
                    <p className="text-ink">
                      <strong>{sipahiName}</strong> is studying faces.{" "}
                      {myRole?.role === "CHOR" ? "Look bored. Very bored." : "Don't look guilty, even though you're not."}
                    </p>
                    {room.spyglassUsedInMatch && (
                      <p className="text-xs font-semibold text-indigo">
                        The Police has used this match&apos;s Royal Spyglass.
                      </p>
                    )}
                    {onSendEmote && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(
                          [
                            ["INNOCENT", "Not me!"],
                            ["SWEATING", "Sweating"],
                            ["POINTING", "Suspects..."],
                            ["SMIRKING", "Smirking"],
                          ] as const
                        ).map(([code, label]) => (
                          <button
                            key={code}
                            type="button"
                            onClick={() => onSendEmote(code)}
                            className="btn btn-ghost btn-sm !min-h-8 px-2.5 py-1 text-xs"
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {room.status === "ROUND_RESULT" && roundResult && verdict && (
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} aria-live="polite">
          <div
            className={`relative mb-6 overflow-hidden rounded-2xl px-5 py-6 sm:px-8 ${
              roundResult.isCorrect ? "bg-leaf text-paper" : "bg-madder text-paper"
            }`}
          >
            <CelebrationBurst active={true} tone={roundResult.isCorrect ? "gold" : "crimson"} />
            <h2 className="relative text-[clamp(28px,4.4vw,42px)]">{verdict.title}</h2>
            <p className="relative mt-1 text-paper/90">{verdict.sub}</p>
          </div>

          <div className="grid items-start gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <CourtTable
                players={room.players}
                myPlayerId={myPlayerId}
                status={room.status}
                isSipahi={false}
                chits={[]}
                hasPickedChit={true}
                publicReveals={room.publicReveals}
                roundResult={roundResult}
                onPickChit={() => {}}
                onAccusePlayer={() => {}}
              />
            </div>

            <div className="panel p-5 lg:col-span-5">
              <h3 className="mb-2 text-2xl text-ink">Round {roundResult.roundNumber} scores</h3>
              <RoundScoreboard entries={roundResult.scores} myPlayerId={myPlayerId} />
              <div className="mt-5 flex flex-col gap-2 border-t border-line pt-4">
                <button
                  type="button"
                  disabled={me?.readyForNextRound}
                  onClick={() => {
                    soundFX.playClick();
                    onReadyNextRound();
                  }}
                  className="btn btn-primary w-full"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {me?.readyForNextRound ? "Waiting for the others" : "Next round"}
                </button>
                <p className="text-center text-sm text-ink-soft num">
                  {readyCount} of {connectedCount} ready. Moves on when everyone is, or the timer ends.
                </p>
              </div>
            </div>
          </div>
        </motion.section>
      )}
    </div>
  );
}
