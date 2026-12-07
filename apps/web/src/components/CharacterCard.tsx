import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ROLE_METADATA, type Role } from "@rrcs/shared";
import { Eye, EyeOff, Hand } from "lucide-react";
import { RolePortrait } from "./RolePortrait";
import { ROLE_TONES, formatPoints } from "../lib/theme";

interface CharacterCardProps {
  role: Role;
  roundKey?: string;
  roundNumber?: number;
  compact?: boolean;
  highlight?: boolean;
  allowHideToggle?: boolean;
}

export function CharacterCard({
  role,
  roundKey,
  roundNumber,
  compact = false,
  highlight = false,
  allowHideToggle = true,
}: CharacterCardProps) {
  const meta = ROLE_METADATA[role];
  const tone = ROLE_TONES[role];
  const [lockedOpen, setLockedOpen] = useState(false);
  const [holdingPeek, setHoldingPeek] = useState(false);
  const revealed = lockedOpen || holdingPeek;

  // Open the chit when it's drawn; the player can fold it again to hide it from neighbours
  useEffect(() => {
    setLockedOpen(true);
    setHoldingPeek(false);
  }, [role, roundKey]);

  if (compact) {
    return (
      <span className={`tag ${tone.bg} ${tone.text}`}>
        <RolePortrait role={role} className="h-4 w-4" />
        {meta.name}
      </span>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[360px]" style={{ perspective: "1200px" }}>
      <motion.div
        animate={{ rotateY: revealed ? 0 : 180 }}
        transition={{ type: "spring", stiffness: 210, damping: 24 }}
        style={{ transformStyle: "preserve-3d" }}
        className="relative select-none"
      >
        {/* Front: the unfolded chit */}
        <div
          className={`chit-paper relative rounded-md pb-5 pl-11 pr-5 pt-5 ${highlight ? "ring-4 ring-leaf/60" : ""}`}
          style={{ backfaceVisibility: "hidden", transform: "rotate(-1.2deg)" }}
          aria-label={revealed ? `Your chit: ${meta.name}, ${meta.englishTitle}, ${meta.defaultPoints} points` : "Your chit is folded"}
        >
          <p className="text-sm text-ink-soft">Your chit{roundNumber ? ` · round ${roundNumber}` : ""}</p>
          <div className="mt-1 flex items-start justify-between gap-3">
            <div>
              <p className="font-hand text-[56px] font-bold leading-[0.95]" style={{ color: tone.ink }}>
                {meta.name}
              </p>
              <p className="mt-1 font-hand text-xl text-ink-soft">{meta.englishTitle}</p>
            </div>
            <motion.div
              initial={{ scale: 1.4, rotate: -18, opacity: 0 }}
              animate={revealed ? { scale: 1, rotate: -8, opacity: 1 } : {}}
              transition={{ type: "spring", stiffness: 300, damping: 18, delay: 0.1 }}
            >
              <RolePortrait role={role} className="h-24 w-24" />
            </motion.div>
          </div>
          <p className="mt-3 font-hand text-[34px] leading-none text-ink num">
            {formatPoints(meta.defaultPoints)} <span className="text-xl text-ink-soft">points</span>
          </p>
          <p className="mt-2 text-ink-soft">{meta.tagline}.</p>
        </div>

        {/* Back: folded */}
        <div
          className="chit-folded absolute inset-0 flex flex-col items-center justify-center rounded-md p-6 text-center"
          style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg) rotate(1.2deg)" }}
        >
          <p className="font-hand text-4xl text-ink">Folded</p>
          <p className="mt-2 max-w-[16em] text-ink-soft">Hidden from anyone peeking at your screen. Hold the button to look.</p>
        </div>
      </motion.div>

      {allowHideToggle && (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onPointerDown={() => setHoldingPeek(true)}
            onPointerUp={() => setHoldingPeek(false)}
            onPointerLeave={() => setHoldingPeek(false)}
            onPointerCancel={() => setHoldingPeek(false)}
            onKeyDown={(e) => {
              if (e.key === " " || e.key === "Enter") setHoldingPeek(true);
            }}
            onKeyUp={() => setHoldingPeek(false)}
            disabled={lockedOpen}
            style={{ WebkitTouchCallout: "none" }}
            className="btn btn-ghost btn-sm touch-none select-none"
          >
            <Hand className="h-4 w-4" aria-hidden="true" />
            Hold to peek
          </button>
          <button type="button" onClick={() => setLockedOpen((v) => !v)} className="btn btn-ghost btn-sm">
            {lockedOpen ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            {lockedOpen ? "Fold it" : "Keep open"}
          </button>
        </div>
      )}
    </div>
  );
}
