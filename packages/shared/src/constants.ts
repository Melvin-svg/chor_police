export type Role = "RAJA" | "RANI" | "MANTRI" | "SIPAHI" | "CHOR";

export const ALL_ROLES: readonly Role[] = [
  "RAJA",
  "RANI",
  "MANTRI",
  "SIPAHI",
  "CHOR",
] as const;

export interface RoleMetadata {
  id: Role;
  name: string;
  englishTitle: string;
  defaultPoints: number;
  tagline: string;
}

export const ROLE_METADATA: Record<Role, RoleMetadata> = {
  RAJA: {
    id: "RAJA",
    name: "King",
    englishTitle: "Sovereign",
    defaultPoints: 1000,
    tagline: "Sovereign of the royal court",
  },
  RANI: {
    id: "RANI",
    name: "Queen",
    englishTitle: "Consort",
    defaultPoints: 900,
    tagline: "Grace and wisdom of the palace",
  },
  MANTRI: {
    id: "MANTRI",
    name: "Minister",
    englishTitle: "Advisor",
    defaultPoints: 800,
    tagline: "Chief strategist of the crown",
  },
  SIPAHI: {
    id: "SIPAHI",
    name: "Police",
    englishTitle: "Guardian",
    defaultPoints: 500,
    tagline: "Guardian tasked with catching the Chor",
  },
  CHOR: {
    id: "CHOR",
    name: "Chor",
    englishTitle: "Robber",
    defaultPoints: 0,
    tagline: "Elusive shadow hiding in plain sight",
  },
};

export interface GameRulesConfig {
  activePlayersPerRound: number;
  defaultMaxRounds: number;
  roles: Record<Role, { points: number }>;
  policeGuess: {
    attempts: number;
    correctBonus: number;
    incorrectBonus: number;
    noGuessBonus: number;
  };
  reveal: {
    /** Roles revealed publicly before the Sipahi makes a guess. Keep configurable per traditional variant. */
    publicRolesBeforeGuess: readonly Role[];
  };
  round: {
    lobbyCountdownSeconds: number;
    roleRevealSeconds: number;
    guessDurationSeconds: number;
    resultDisplaySeconds: number;
    disconnectGraceSeconds: number;
  };
}

export type WrongGuessRule = "CLASSIC_FIXED" | "CHOR_STEALS_SIPAHI";
export type WinConditionMode = "ROUNDS" | "TARGET_SCORE";

export interface HouseRulesConfig {
  wrongGuessRule: WrongGuessRule;
  winCondition: WinConditionMode;
  maxRounds: number;
  targetScore: number;
}

export const DEFAULT_HOUSE_RULES: HouseRulesConfig = {
  wrongGuessRule: "CLASSIC_FIXED",
  winCondition: "ROUNDS",
  maxRounds: 5,
  targetScore: 5000,
};

export const GAME_RULES: GameRulesConfig = {
  activePlayersPerRound: 5,
  defaultMaxRounds: 5,
  roles: {
    RAJA: { points: 1000 },
    RANI: { points: 900 },
    MANTRI: { points: 800 },
    SIPAHI: { points: 500 },
    CHOR: { points: 0 },
  },
  policeGuess: {
    attempts: 1,
    correctBonus: 500,
    incorrectBonus: 0,
    noGuessBonus: 0,
  },
  reveal: {
    // Identifying only the Sipahi lets the court know who is investigating while leaving all 4 other seats as valid candidates.
    publicRolesBeforeGuess: ["SIPAHI"],
  },
  round: {
    lobbyCountdownSeconds: 3,
    roleRevealSeconds: 15,
    guessDurationSeconds: 30,
    resultDisplaySeconds: 15,
    disconnectGraceSeconds: 30,
  },
};

export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 6;
export const NICKNAME_MIN_LENGTH = 2;
export const NICKNAME_MAX_LENGTH = 20;
