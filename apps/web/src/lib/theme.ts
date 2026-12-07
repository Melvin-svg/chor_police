import type { Role } from "@rrcs/shared";

/** Colour pairs per role: `ink` for marks and text on paper, `tint` for fills behind them. */
export const ROLE_TONES: Record<Role, { ink: string; tint: string; text: string; bg: string; border: string }> = {
  RAJA: {
    ink: "#a8730c",
    tint: "#f8e7bd",
    text: "text-haldi-deep",
    bg: "bg-haldi-tint",
    border: "border-haldi",
  },
  RANI: {
    ink: "#c4426a",
    tint: "#f6dbe3",
    text: "text-rose",
    bg: "bg-rose-tint",
    border: "border-rose",
  },
  MANTRI: {
    ink: "#24357a",
    tint: "#dfe3f2",
    text: "text-indigo",
    bg: "bg-indigo-tint",
    border: "border-indigo",
  },
  SIPAHI: {
    ink: "#2f7a4b",
    tint: "#d9ecdd",
    text: "text-leaf",
    bg: "bg-leaf-tint",
    border: "border-leaf",
  },
  CHOR: {
    ink: "#2b1d16",
    tint: "#e6dccf",
    text: "text-ink",
    bg: "bg-cotton-deep",
    border: "border-ink",
  },
};

/** Avatar fill per seat, so each player keeps one colour all match long. */
const SEAT_FILLS = ["#b3352b", "#24357a", "#2f7a4b", "#c4426a", "#a8730c"];

export function seatFill(seatNumber: number): string {
  return SEAT_FILLS[(Math.max(1, seatNumber) - 1) % SEAT_FILLS.length];
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function formatPoints(n: number): string {
  return n.toLocaleString("en-IN");
}
