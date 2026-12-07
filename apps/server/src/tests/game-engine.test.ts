import { describe, expect, it } from "vitest";
import { ALL_ROLES, GAME_RULES } from "@rrcs/shared";
import { assignRoles, findPlayerByRole } from "../game/role-assignment.js";
import { buildLeaderboard, calculateRoundScores, computeMatchAwards } from "../game/scoring.js";
import { assertTransition, canTransition } from "../game/transitions.js";

describe("assignRoles", () => {
  it("assigns all five unique roles to five distinct players", () => {
    const players = ["p1", "p2", "p3", "p4", "p5"];
    const assignment = assignRoles(players);

    expect(Object.keys(assignment)).toHaveLength(5);
    const assignedRoles = Object.values(assignment);
    expect(new Set(assignedRoles)).toEqual(new Set(ALL_ROLES));
  });

  it("rejects player counts other than 5", () => {
    expect(() => assignRoles(["p1", "p2", "p3", "p4"])).toThrow();
    expect(() => assignRoles(["p1", "p2", "p3", "p4", "p5", "p6"])).toThrow();
  });

  it("rejects duplicate player IDs", () => {
    expect(() => assignRoles(["p1", "p1", "p3", "p4", "p5"])).toThrow();
  });

  it("produces varied assignments across shuffles (not fixed to player order)", () => {
    const players = ["p1", "p2", "p3", "p4", "p5"];
    const seenForP1 = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const assignment = assignRoles(players);
      seenForP1.add(assignment.p1);
    }
    expect(seenForP1.size).toBeGreaterThan(1);
  });
});

describe("state transitions", () => {
  it("allows valid room transitions", () => {
    expect(canTransition("WAITING", "COUNTDOWN")).toBe(true);
    expect(canTransition("COUNTDOWN", "ROLE_REVEAL")).toBe(true);
    expect(canTransition("ROLE_REVEAL", "GUESSING")).toBe(true);
    expect(canTransition("GUESSING", "ROUND_RESULT")).toBe(true);
    expect(canTransition("ROUND_RESULT", "ROLE_REVEAL")).toBe(true);
    expect(canTransition("ROUND_RESULT", "MATCH_RESULT")).toBe(true);
    expect(canTransition("MATCH_RESULT", "WAITING")).toBe(true);
  });

  it("rejects invalid transitions", () => {
    expect(canTransition("WAITING", "GUESSING")).toBe(false);
    expect(canTransition("ROLE_REVEAL", "MATCH_RESULT")).toBe(false);
    expect(() => assertTransition("WAITING", "ROUND_RESULT")).toThrow();
  });
});

describe("calculateRoundScores & buildLeaderboard", () => {
  const players = [
    { playerId: "p1", nickname: "A", totalScore: 0 },
    { playerId: "p2", nickname: "B", totalScore: 0 },
    { playerId: "p3", nickname: "C", totalScore: 0 },
    { playerId: "p4", nickname: "D", totalScore: 0 },
    { playerId: "p5", nickname: "E", totalScore: 0 },
  ];

  const deterministicAssignment = assignRoles(
    players.map((p) => p.playerId),
    (items) => [...items]
  );

  it("awards Sipahi +500 bonus on correct Chor guess", () => {
    const sipahiId = findPlayerByRole(deterministicAssignment, "SIPAHI");
    const chorId = findPlayerByRole(deterministicAssignment, "CHOR");

    const result = calculateRoundScores({
      players,
      roleAssignment: deterministicAssignment,
      sipahiPlayerId: sipahiId,
      guessedPlayerId: chorId,
      chorPlayerId: chorId,
      timedOut: false,
      rules: GAME_RULES,
    });

    expect(result.isCorrect).toBe(true);
    const sipahiEntry = result.entries.find((e) => e.playerId === sipahiId)!;
    expect(sipahiEntry.rolePoints).toBe(500);
    expect(sipahiEntry.guessBonus).toBe(500);
    expect(sipahiEntry.roundTotal).toBe(1000);
  });

  it("awards Sipahi 0 bonus on incorrect guess", () => {
    const sipahiId = findPlayerByRole(deterministicAssignment, "SIPAHI");
    const chorId = findPlayerByRole(deterministicAssignment, "CHOR");
    const rajaId = findPlayerByRole(deterministicAssignment, "RAJA");

    const result = calculateRoundScores({
      players,
      roleAssignment: deterministicAssignment,
      sipahiPlayerId: sipahiId,
      guessedPlayerId: rajaId,
      chorPlayerId: chorId,
      timedOut: false,
      rules: GAME_RULES,
    });

    expect(result.isCorrect).toBe(false);
    const sipahiEntry = result.entries.find((e) => e.playerId === sipahiId)!;
    expect(sipahiEntry.guessBonus).toBe(0);
    expect(sipahiEntry.roundTotal).toBe(500);
  });

  it("preserves ties on final leaderboard", () => {
    const { leaderboard, winnerIds, isTie } = buildLeaderboard([
      { playerId: "p1", nickname: "A", totalScore: 2500 },
      { playerId: "p2", nickname: "B", totalScore: 2500 },
      { playerId: "p3", nickname: "C", totalScore: 1800 },
    ]);

    expect(isTie).toBe(true);
    expect(winnerIds).toEqual(["p1", "p2"]);
    expect(leaderboard[0].rank).toBe(1);
    expect(leaderboard[1].rank).toBe(1);
    expect(leaderboard[2].rank).toBe(3);
  });

  it("transfers Sipahi's 500 points to Chor under CHOR_STEALS_SIPAHI house rule", () => {
    const sipahiId = findPlayerByRole(deterministicAssignment, "SIPAHI");
    const chorId = findPlayerByRole(deterministicAssignment, "CHOR");
    const rajaId = findPlayerByRole(deterministicAssignment, "RAJA");

    const result = calculateRoundScores({
      players,
      roleAssignment: deterministicAssignment,
      sipahiPlayerId: sipahiId,
      guessedPlayerId: rajaId,
      chorPlayerId: chorId,
      timedOut: false,
      rules: GAME_RULES,
      wrongGuessRule: "CHOR_STEALS_SIPAHI",
    });

    expect(result.isCorrect).toBe(false);
    const sipahiEntry = result.entries.find((e) => e.playerId === sipahiId)!;
    const chorEntry = result.entries.find((e) => e.playerId === chorId)!;
    expect(sipahiEntry.roundTotal).toBe(0);
    expect(chorEntry.roundTotal).toBe(500);
  });

  it("computes end-of-match superlative awards", () => {
    const sipahiId = findPlayerByRole(deterministicAssignment, "SIPAHI");
    const chorId = findPlayerByRole(deterministicAssignment, "CHOR");
    const rajaId = findPlayerByRole(deterministicAssignment, "RAJA");

    const roundScore = calculateRoundScores({
      players,
      roleAssignment: deterministicAssignment,
      sipahiPlayerId: sipahiId,
      guessedPlayerId: rajaId,
      chorPlayerId: chorId,
      timedOut: false,
      rules: GAME_RULES,
      wrongGuessRule: "CHOR_STEALS_SIPAHI",
    });

    const awards = computeMatchAwards(players, [
      {
        roomId: "r1",
        roundId: "rnd1",
        roundNumber: 1,
        sipahiPlayerId: sipahiId,
        guessedPlayerId: rajaId,
        chorPlayerId: chorId,
        isCorrect: false,
        timedOut: false,
        scores: roundScore.entries,
      },
    ]);

    expect(awards.find((a) => a.id === "MASTERMIND_CHOR")?.playerId).toBe(chorId);
    expect(awards.find((a) => a.id === "BORN_ROYALTY")?.playerId).toBe(rajaId);
  });
});
