import type { RoomStatus } from "@rrcs/shared";

const ALLOWED_TRANSITIONS: Record<RoomStatus, readonly RoomStatus[]> = {
  WAITING: ["COUNTDOWN", "CLOSED"],
  COUNTDOWN: ["ROLE_REVEAL", "WAITING", "CLOSED"],
  ROLE_REVEAL: ["GUESSING", "CLOSED"],
  GUESSING: ["ROUND_RESULT", "CLOSED"],
  ROUND_RESULT: ["ROLE_REVEAL", "MATCH_RESULT", "CLOSED"],
  MATCH_RESULT: ["WAITING", "CLOSED"],
  CLOSED: [],
};

export function canTransition(from: RoomStatus, to: RoomStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertTransition(from: RoomStatus, to: RoomStatus): void {
  if (!canTransition(from, to)) {
    throw new Error(`Invalid room state transition: ${from} -> ${to}`);
  }
}
