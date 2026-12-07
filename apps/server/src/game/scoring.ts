import type {
  GameRulesConfig,
  LeaderboardEntry,
  MatchAward,
  RoundResultPayload,
  RoundScoreEntry,
  WrongGuessRule,
} from "@rrcs/shared";
import type { RoleAssignment } from "./role-assignment.js";

export interface ScoreCalculationInput {
  players: ReadonlyArray<{ playerId: string; nickname: string; totalScore: number }>;
  roleAssignment: RoleAssignment;
  sipahiPlayerId: string;
  guessedPlayerId: string | null;
  chorPlayerId: string;
  timedOut: boolean;
  rules: GameRulesConfig;
  wrongGuessRule?: WrongGuessRule;
}

export interface ScoreCalculationOutput {
  isCorrect: boolean;
  entries: RoundScoreEntry[];
}

export function calculateRoundScores(input: ScoreCalculationInput): ScoreCalculationOutput {
  const {
    players,
    roleAssignment,
    sipahiPlayerId,
    guessedPlayerId,
    chorPlayerId,
    timedOut,
    rules,
    wrongGuessRule = "CLASSIC_FIXED",
  } = input;

  const isCorrect = !timedOut && guessedPlayerId !== null && guessedPlayerId === chorPlayerId;

  const entries: RoundScoreEntry[] = players.map((player) => {
    const role = roleAssignment[player.playerId];
    if (!role) {
      throw new Error(`Missing role for player ${player.playerId}`);
    }

    let rolePoints = rules.roles[role].points;
    let guessBonus = 0;

    if (player.playerId === sipahiPlayerId) {
      if (timedOut || guessedPlayerId === null) {
        if (wrongGuessRule === "CHOR_STEALS_SIPAHI") {
          rolePoints = 0;
          guessBonus = 0;
        } else {
          guessBonus = rules.policeGuess.noGuessBonus;
        }
      } else if (isCorrect) {
        guessBonus = rules.policeGuess.correctBonus;
      } else if (wrongGuessRule === "CHOR_STEALS_SIPAHI") {
        rolePoints = 0;
        guessBonus = 0;
      } else {
        guessBonus = rules.policeGuess.incorrectBonus;
      }
    } else if (
      player.playerId === chorPlayerId &&
      !isCorrect &&
      wrongGuessRule === "CHOR_STEALS_SIPAHI"
    ) {
      // House rule B1: When Sipahi fails, Chor steals Sipahi's 500 points!
      guessBonus = rules.roles.SIPAHI.points;
    }

    const roundTotal = rolePoints + guessBonus;
    const cumulativeTotal = player.totalScore + roundTotal;

    return {
      playerId: player.playerId,
      nickname: player.nickname,
      role,
      rolePoints,
      guessBonus,
      roundTotal,
      cumulativeTotal,
    };
  });

  return { isCorrect, entries };
}

/**
 * Builds sorted final leaderboard; preserves ties transparently without hidden tie-breakers.
 */
export function buildLeaderboard(
  players: ReadonlyArray<{ playerId: string; nickname: string; totalScore: number }>
): { leaderboard: LeaderboardEntry[]; winnerIds: string[]; isTie: boolean } {
  const sorted = [...players].sort((a, b) => b.totalScore - a.totalScore);
  const topScore = sorted[0]?.totalScore ?? 0;

  let currentRank = 1;
  const leaderboard: LeaderboardEntry[] = sorted.map((player, index) => {
    if (index > 0 && player.totalScore < sorted[index - 1].totalScore) {
      currentRank = index + 1;
    }
    const isWinner = player.totalScore === topScore;
    return {
      rank: currentRank,
      playerId: player.playerId,
      nickname: player.nickname,
      totalScore: player.totalScore,
      isWinner,
    };
  });

  const winnerIds = leaderboard.filter((e) => e.isWinner).map((e) => e.playerId);
  return {
    leaderboard,
    winnerIds,
    isTie: winnerIds.length > 1,
  };
}

/**
 * Computes C3 end-of-match superlative awards from round history.
 */
export function computeMatchAwards(
  players: ReadonlyArray<{ playerId: string; nickname: string }>,
  roundHistory: readonly RoundResultPayload[]
): MatchAward[] {
  const stats = new Map<
    string,
    {
      nickname: string;
      sipahiTurns: number;
      sipahiWins: number;
      chorEscapes: number;
      chorTurns: number;
      royalDraws: number;
    }
  >();

  for (const p of players) {
    stats.set(p.playerId, {
      nickname: p.nickname,
      sipahiTurns: 0,
      sipahiWins: 0,
      chorEscapes: 0,
      chorTurns: 0,
      royalDraws: 0,
    });
  }

  for (const round of roundHistory) {
    for (const s of round.scores) {
      const st = stats.get(s.playerId);
      if (!st) continue;
      if (s.role === "RAJA" || s.role === "RANI") st.royalDraws += 1;
      if (s.role === "SIPAHI") {
        st.sipahiTurns += 1;
        if (round.isCorrect) st.sipahiWins += 1;
      }
      if (s.role === "CHOR") {
        st.chorTurns += 1;
        if (!round.isCorrect) st.chorEscapes += 1;
      }
    }
  }

  const awards: MatchAward[] = [];

  const bestSipahi = [...stats.entries()]
    .filter(([, s]) => s.sipahiWins > 0)
    .sort((a, b) => b[1].sipahiWins - a[1].sipahiWins || a[1].sipahiTurns - b[1].sipahiTurns)[0];
  if (bestSipahi) {
    awards.push({
      id: "SHERLOCK_SIPAHI",
      title: "Sherlock Police",
      subtitle: "Sharpest detective in the royal court",
      playerId: bestSipahi[0],
      nickname: bestSipahi[1].nickname,
      metricLabel: `${bestSipahi[1].sipahiWins}/${bestSipahi[1].sipahiTurns} catches`,
    });
  }

  const bestChor = [...stats.entries()]
    .filter(([, s]) => s.chorEscapes > 0)
    .sort((a, b) => b[1].chorEscapes - a[1].chorEscapes)[0];
  if (bestChor) {
    awards.push({
      id: "MASTERMIND_CHOR",
      title: "Mastermind Chor",
      subtitle: "Slipped past the Police unnoticed",
      playerId: bestChor[0],
      nickname: bestChor[1].nickname,
      metricLabel: `${bestChor[1].chorEscapes} escape${bestChor[1].chorEscapes > 1 ? "s" : ""}`,
    });
  }

  const mostRoyal = [...stats.entries()]
    .filter(([, s]) => s.royalDraws > 0)
    .sort((a, b) => b[1].royalDraws - a[1].royalDraws)[0];
  if (mostRoyal) {
    awards.push({
      id: "BORN_ROYALTY",
      title: "Born Royalty",
      subtitle: "Favored by King & Queen chits",
      playerId: mostRoyal[0],
      nickname: mostRoyal[1].nickname,
      metricLabel: `${mostRoyal[1].royalDraws} royal draw${mostRoyal[1].royalDraws > 1 ? "s" : ""}`,
    });
  }

  return awards;
}
