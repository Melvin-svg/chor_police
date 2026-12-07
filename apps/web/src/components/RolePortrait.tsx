import type { Role } from "@rrcs/shared";
import { ROLE_TONES } from "../lib/theme";

interface RolePortraitProps {
  role: Role;
  className?: string;
}

const INK = "#2b1d16";
const PAPER = "#fffdf7";
const MADDER = "#b3352b";
const HALDI = "#e2a325";
const INDIGO = "#24357a";
const LEAF = "#2f7a4b";
const ROSE = "#c4426a";

/**
 * Flat, block-print style emblems: one ink outline weight, no gradients,
 * set inside a stamped medallion tinted with the role colour.
 */
export function RolePortrait({ role, className = "h-24 w-24" }: RolePortraitProps) {
  const tone = ROLE_TONES[role];
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
      <circle cx="60" cy="60" r="56" fill={tone.tint} stroke={tone.ink} strokeWidth="3" />
      <circle
        cx="60"
        cy="60"
        r="49"
        fill="none"
        stroke={tone.ink}
        strokeWidth="2.4"
        strokeDasharray="0.1 6.2"
        strokeLinecap="round"
        opacity="0.7"
      />
      <g stroke={INK} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
        {role === "RAJA" && (
          <>
            <path d="M26 78 L22 42 L42 58 L60 30 L78 58 L98 42 L94 78 Z" fill={HALDI} />
            <rect x="25" y="78" width="70" height="13" rx="3" fill={HALDI} />
            <path d="M25 84.5 H95" stroke={MADDER} strokeWidth="2" />
            <circle cx="60" cy="60" r="6.5" fill={MADDER} />
            <circle cx="40" cy="68" r="4" fill={LEAF} />
            <circle cx="80" cy="68" r="4" fill={LEAF} />
            <circle cx="60" cy="27" r="4" fill={PAPER} />
            <circle cx="22" cy="40" r="3.4" fill={PAPER} />
            <circle cx="98" cy="40" r="3.4" fill={PAPER} />
          </>
        )}

        {role === "RANI" && (
          <>
            <path d="M60 28 C68 40 70 54 60 70 C50 54 52 40 60 28 Z" fill={ROSE} />
            <path d="M60 70 C50 56 38 50 28 54 C32 66 44 72 60 70 Z" fill={ROSE} />
            <path d="M60 70 C70 56 82 50 92 54 C88 66 76 72 60 70 Z" fill={ROSE} />
            <path d="M60 70 C54 60 46 54 40 44 C50 46 58 54 60 70 Z" fill="#f2a7bd" />
            <path d="M60 70 C66 60 74 54 80 44 C70 46 62 54 60 70 Z" fill="#f2a7bd" />
            <path d="M26 76 Q60 90 94 76 L90 88 Q60 100 30 88 Z" fill={HALDI} />
            <circle cx="60" cy="88" r="4.4" fill={PAPER} />
            <circle cx="44" cy="85" r="3" fill={PAPER} />
            <circle cx="76" cy="85" r="3" fill={PAPER} />
          </>
        )}

        {role === "MANTRI" && (
          <>
            <rect x="32" y="32" width="56" height="58" rx="3" fill={PAPER} />
            <rect x="26" y="26" width="68" height="10" rx="5" fill={INDIGO} />
            <rect x="26" y="86" width="68" height="10" rx="5" fill={INDIGO} />
            <path d="M42 48 H78 M42 58 H74 M42 68 H62" stroke={INDIGO} strokeWidth="3" />
            <circle cx="76" cy="74" r="9" fill={MADDER} />
            <path d="M72 74 L76 70 L80 74 L76 78 Z" fill={HALDI} strokeWidth="1.6" />
          </>
        )}

        {role === "SIPAHI" && (
          <>
            <path d="M30 96 L90 26" stroke={INK} strokeWidth="7" />
            <path d="M30 96 L90 26" stroke={HALDI} strokeWidth="3.4" />
            <path
              d="M60 26 L88 36 V60 C88 78 75 90 60 96 C45 90 32 78 32 60 V36 Z"
              fill={LEAF}
            />
            <path
              d="M60 42 L64.6 54 L77 54 L67 61.6 L70.8 74 L60 66.6 L49.2 74 L53 61.6 L43 54 L55.4 54 Z"
              fill={HALDI}
              strokeWidth="2"
            />
          </>
        )}

        {role === "CHOR" && (
          <>
            <path d="M28 92 C28 62 40 30 60 26 C80 30 92 62 92 92 Z" fill={INK} />
            <path
              d="M34 56 C43 49 53 51 60 56 C67 51 77 49 86 56 C84 67 71 70 60 63 C49 70 36 67 34 56 Z"
              fill={MADDER}
              stroke={PAPER}
              strokeWidth="2"
            />
            <ellipse cx="48" cy="58" rx="4.2" ry="2.6" fill={PAPER} stroke="none" />
            <ellipse cx="72" cy="58" rx="4.2" ry="2.6" fill={PAPER} stroke="none" />
            <path d="M48 82 C48 74 72 74 72 82 C74 94 46 94 48 82 Z" fill={HALDI} stroke={PAPER} />
            <path d="M54 76 L66 76" stroke={PAPER} strokeWidth="2.4" />
          </>
        )}
      </g>
    </svg>
  );
}
