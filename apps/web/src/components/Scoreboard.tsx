import type { LeaderboardEntry, RoundScoreEntry } from "@rrcs/shared";
import { ROLE_METADATA } from "@rrcs/shared";
import { Crown } from "lucide-react";
import { ROLE_TONES, formatPoints } from "../lib/theme";

interface RoundScoreboardProps {
  entries: RoundScoreEntry[];
  myPlayerId?: string;
}

export function RoundScoreboard({ entries, myPlayerId }: RoundScoreboardProps) {
  const sorted = [...entries].sort((a, b) => b.cumulativeTotal - a.cumulativeTotal);

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-line text-sm text-ink-soft">
            <th className="py-2 pr-2 font-semibold">Player</th>
            <th className="px-2 py-2 font-semibold">Chit</th>
            <th className="px-2 py-2 text-right font-semibold">Round</th>
            <th className="py-2 pl-2 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((entry) => {
            const meta = ROLE_METADATA[entry.role];
            const isMe = entry.playerId === myPlayerId;
            const scoreChanged = entry.rolePoints !== meta.defaultPoints || entry.guessBonus !== 0;
            return (
              <tr key={entry.playerId} className={`border-b border-line last:border-0 ${isMe ? "bg-indigo-tint/50" : ""}`}>
                <td className="max-w-[9em] truncate py-2.5 pr-2 font-semibold text-ink">
                  {entry.nickname}
                  {isMe && <span className="font-normal text-ink-soft"> (you)</span>}
                </td>
                <td className={`px-2 py-2.5 font-hand text-lg font-bold ${ROLE_TONES[entry.role].text}`}>{meta.name}</td>
                <td className="px-2 py-2.5 text-right num whitespace-nowrap">
                  <span className={entry.roundTotal > 0 ? "font-semibold text-leaf" : "text-ink-soft"}>
                    +{formatPoints(entry.roundTotal)}
                  </span>
                  {scoreChanged && entry.guessBonus > 0 && (
                    <span className={`block text-[13px] ${entry.role === "CHOR" ? "text-madder" : "text-ink-soft"}`}>
                      {entry.role === "CHOR" ? `stole ${entry.guessBonus}` : `incl. +${entry.guessBonus} catch`}
                    </span>
                  )}
                  {scoreChanged && entry.rolePoints < meta.defaultPoints && (
                    <span className="block text-[13px] text-madder">lost {meta.defaultPoints - entry.rolePoints}</span>
                  )}
                </td>
                <td className="py-2.5 pl-2 text-right font-bold text-ink num whitespace-nowrap">
                  {formatPoints(entry.cumulativeTotal)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

interface MatchLeaderboardProps {
  leaderboard: LeaderboardEntry[];
  myPlayerId?: string;
}

/** Final standings drawn as score bars, the winner's in turmeric. */
export function MatchLeaderboard({ leaderboard, myPlayerId }: MatchLeaderboardProps) {
  const max = Math.max(1, ...leaderboard.map((e) => e.totalScore));
  return (
    <ol className="space-y-3">
      {leaderboard.map((entry) => {
        const isMe = entry.playerId === myPlayerId;
        const pct = Math.max(2, (entry.totalScore / max) * 100);
        return (
          <li key={entry.playerId} className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
            <span className="font-display text-2xl leading-none text-ink-soft num">{entry.rank}</span>
            <span className="flex items-center gap-1.5 truncate font-semibold text-ink">
              {entry.isWinner && <Crown className="h-4 w-4 shrink-0 text-haldi-deep" aria-label="Winner" />}
              <span className="truncate">{entry.nickname}</span>
              {isMe && <span className="font-normal text-ink-soft">(you)</span>}
            </span>
            <span className="font-display text-xl leading-none text-ink num whitespace-nowrap">{formatPoints(entry.totalScore)}</span>
            <span className="col-span-3 col-start-1 h-3 overflow-hidden rounded-full bg-cotton-deep sm:col-span-2 sm:col-start-2">
              <span
                className={`block h-full rounded-full ${entry.isWinner ? "bg-haldi" : isMe ? "bg-indigo" : "bg-ink/35"}`}
                style={{ width: `${pct}%` }}
              />
            </span>
          </li>
        );
      })}
    </ol>
  );
}
