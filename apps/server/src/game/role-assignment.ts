import { ALL_ROLES, type Role } from "@rrcs/shared";
import { secureShuffle } from "../utils/crypto.js";

export type RoleAssignment = Record<string, Role>;

/**
 * Randomly assigns the five unique roles to five distinct active players.
 * Accepts an optional shuffle function so unit tests remain deterministic.
 */
export function assignRoles(
  playerIds: readonly string[],
  shuffleFn: <T>(items: readonly T[]) => T[] = secureShuffle
): RoleAssignment {
  const uniqueIds = new Set(playerIds);
  if (playerIds.length !== ALL_ROLES.length || uniqueIds.size !== ALL_ROLES.length) {
    throw new Error(`Exactly ${ALL_ROLES.length} unique active players are required`);
  }

  const shuffledPlayers = shuffleFn(playerIds);
  if (shuffledPlayers.length !== ALL_ROLES.length || new Set(shuffledPlayers).size !== ALL_ROLES.length) {
    throw new Error("Shuffle function returned invalid player list");
  }

  const assignment: RoleAssignment = {};
  for (let i = 0; i < ALL_ROLES.length; i++) {
    assignment[shuffledPlayers[i]] = ALL_ROLES[i];
  }
  return assignment;
}

export function findPlayerByRole(assignment: RoleAssignment, targetRole: Role): string {
  for (const [playerId, role] of Object.entries(assignment)) {
    if (role === targetRole) {
      return playerId;
    }
  }
  throw new Error(`Role ${targetRole} missing from assignment`);
}
