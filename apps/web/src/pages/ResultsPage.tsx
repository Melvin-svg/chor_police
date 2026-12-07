import { motion } from "framer-motion";
import type { MatchResultPayload, PublicRoomState } from "@rrcs/shared";
import { Home, RotateCcw } from "lucide-react";
import { CelebrationBurst } from "../components/CelebrationBurst";
import { RolePortrait } from "../components/RolePortrait";
import { MatchLeaderboard } from "../components/Scoreboard";
import { formatPoints } from "../lib/theme";
import { soundFX } from "../lib/sound";

interface ResultsPageProps {
  room: PublicRoomState;
  matchResult: MatchResultPayload;
  myPlayerId: string;
  onRematch: () => void;
  onLeaveRoom: () => void;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function ResultsPage({ room, matchResult, myPlayerId, onRematch, onLeaveRoom }: ResultsPageProps) {
  const isHost = room.hostPlayerId === myPlayerId;
  const winners = matchResult.leaderboard.filter((e) => e.isWinner);
  const winnerNames = winners.map((e) => e.nickname);
  const topScore = winners[0]?.totalScore ?? 0;
  const iWon = matchResult.winnerIds.includes(myPlayerId);
  const nameOf = (id: string | null) =>
    matchResult.leaderboard.find((e) => e.playerId === id)?.nickname ??
    room.players.find((p) => p.playerId === id)?.nickname ??
    "Someone";
  const catches = matchResult.roundHistory.filter((r) => r.isCorrect).length;

  return (
    <div className="mx-auto max-w-6xl">
      <section className="relative mb-6 overflow-hidden rounded-2xl bg-indigo px-5 py-7 text-paper sm:px-8">
        <CelebrationBurst active={true} tone="gold" />
        <div className="relative flex flex-wrap items-center gap-5">
          <motion.div initial={{ rotate: -20, scale: 0.6 }} animate={{ rotate: -8, scale: 1 }} transition={{ type: "spring", stiffness: 200, damping: 14 }}>
            <RolePortrait role="RAJA" className="h-20 w-20 sm:h-24 sm:w-24" />
          </motion.div>
          <div className="min-w-0 flex-1">
            <h1 className="text-[clamp(34px,6vw,60px)]">
              {matchResult.isTie
                ? `${joinNames(winnerNames)} share the crown`
                : `${winnerNames[0] ?? "Winner"} wins the crown`}
            </h1>
            <p className="mt-1 text-paper/85 num">
              {formatPoints(topScore)} points after {matchResult.roundsPlayed} rounds
              {iWon ? ". That's you!" : "."}
            </p>
          </div>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-12">
        <section className="panel p-5 sm:p-6 lg:col-span-7">
          <h2 className="mb-4 text-[28px] text-ink">Final scores</h2>
          <MatchLeaderboard leaderboard={matchResult.leaderboard} myPlayerId={myPlayerId} />

          <div className="mt-6 flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                onLeaveRoom();
              }}
              className="btn btn-ghost"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              Back to start
            </button>
            {isHost ? (
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  onRematch();
                }}
                className="btn btn-primary"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Play again, same table
              </button>
            ) : (
              <p className="text-ink-soft">The host can start a rematch with fresh chits.</p>
            )}
          </div>
        </section>

        <aside className="flex flex-col gap-5 lg:col-span-5">
          {matchResult.awards.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
              {matchResult.awards.map((award, idx) => (
                <motion.div
                  key={award.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.15 + idx * 0.08 }}
                  className="chit-paper rounded-md py-3 pl-10 pr-4"
                  style={{ transform: `rotate(${[-1, 0.8, -0.6][idx % 3]}deg)` }}
                >
                  <p className="text-sm text-ink-soft">{award.title}</p>
                  <p className="font-hand text-2xl font-bold leading-tight text-madder">{award.nickname}</p>
                  <p className="text-sm text-ink-soft">
                    {award.subtitle} · <span className="font-semibold text-ink">{award.metricLabel}</span>
                  </p>
                </motion.div>
              ))}
            </div>
          )}

          {matchResult.roundHistory.length > 0 && (
            <div className="panel p-5">
              <h3 className="text-2xl text-ink">Round by round</h3>
              <p className="text-sm text-ink-soft num">
                The Police caught the Chor {catches} of {matchResult.roundHistory.length} times.
              </p>
              <ol className="mt-3 divide-y divide-line">
                {matchResult.roundHistory.map((r) => (
                  <li key={r.roundId} className="flex items-baseline gap-3 py-2">
                    <span className="w-6 shrink-0 font-display text-lg text-ink-soft num">{r.roundNumber}</span>
                    <span className="min-w-0 flex-1 text-ink">
                      {r.isCorrect ? (
                        <>
                          <strong>{nameOf(r.sipahiPlayerId)}</strong> caught <strong>{nameOf(r.chorPlayerId)}</strong>
                        </>
                      ) : r.timedOut ? (
                        <>
                          <strong>{nameOf(r.sipahiPlayerId)}</strong> ran out of time; <strong>{nameOf(r.chorPlayerId)}</strong> got away
                        </>
                      ) : (
                        <>
                          <strong>{nameOf(r.sipahiPlayerId)}</strong> blamed {nameOf(r.guessedPlayerId)};{" "}
                          <strong>{nameOf(r.chorPlayerId)}</strong> got away
                        </>
                      )}
                    </span>
                    <span className={`tag ${r.isCorrect ? "bg-leaf-tint text-leaf" : "bg-madder-tint text-madder"}`}>
                      {r.isCorrect ? "Caught" : "Escaped"}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
