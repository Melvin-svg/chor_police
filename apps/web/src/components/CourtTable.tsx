import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ROLE_METADATA,
  type ChitSlotPublic,
  type EmoteType,
  type PublicPlayer,
  type PublicRevealEntry,
  type RoomStatus,
  type RoundResultPayload,
  type SeatEmote,
  type SecretCluePayload,
} from "@rrcs/shared";
import { Bot, Check, Crown, Crosshair, WifiOff, X } from "lucide-react";
import { RolePortrait } from "./RolePortrait";
import { ROLE_TONES, formatPoints, initials, seatFill } from "../lib/theme";

const EMOTE_LABELS: Record<EmoteType, string> = {
  SWEATING: "Sweating",
  INNOCENT: "Not me!",
  POINTING: "Suspects...",
  SMIRKING: "Smirking",
};

interface CourtTableProps {
  players: PublicPlayer[];
  myPlayerId: string;
  status: RoomStatus;
  isSipahi: boolean;
  chits: ChitSlotPublic[];
  hasPickedChit: boolean;
  publicReveals: PublicRevealEntry[];
  recentEmotes?: SeatEmote[];
  secretClue?: SecretCluePayload | null;
  roundResult?: RoundResultPayload | null;
  onPickChit: (chitIndex: number) => void;
  onAccusePlayer: (targetPlayerId: string) => void;
}

/** The round block-printed durrie everyone sits around, drawn once. */
function Durrie() {
  const dots = Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2;
    return { x: 100 + Math.cos(a) * 93, y: 100 + Math.sin(a) * 93 };
  });
  const diamonds = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    return { x: 100 + Math.cos(a) * 77, y: 100 + Math.sin(a) * 77, r: (a * 180) / Math.PI };
  });
  const petals = Array.from({ length: 8 }, (_, i) => (i * 360) / 8);
  return (
    <svg viewBox="0 0 200 200" className="absolute inset-[12%] h-[76%] w-[76%]" aria-hidden="true">
      <circle cx="100" cy="100" r="99" fill="#b3352b" stroke="#2b1d16" strokeWidth="1" />
      {dots.map((d, i) => (
        <circle key={i} cx={d.x} cy={d.y} r="2.1" fill="#e2a325" />
      ))}
      <circle cx="100" cy="100" r="87" fill="#24357a" stroke="#e2a325" strokeWidth="1.4" />
      {diamonds.map((d, i) => (
        <path
          key={i}
          d={`M${d.x} ${d.y - 5} L${d.x + 3.2} ${d.y} L${d.x} ${d.y + 5} L${d.x - 3.2} ${d.y} Z`}
          fill="#f4ead7"
          transform={`rotate(${d.r + 90} ${d.x} ${d.y})`}
        />
      ))}
      <circle cx="100" cy="100" r="67" fill="none" stroke="#e2a325" strokeWidth="2.6" />
      <circle cx="100" cy="100" r="63" fill="#f4ead7" />
      <circle cx="100" cy="100" r="59" fill="none" stroke="#b3352b" strokeWidth="1.6" strokeDasharray="0.1 4.4" strokeLinecap="round" />
      <g opacity="0.1" fill="#b3352b">
        {petals.map((r) => (
          <ellipse key={r} cx="100" cy="72" rx="7" ry="20" transform={`rotate(${r} 100 100)`} />
        ))}
      </g>
    </svg>
  );
}

function Diya({ delaySec }: { delaySec: number }) {
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5" aria-hidden="true">
      <path
        d="M10 2 C13 6 13 9 10 11 C7 9 7 6 10 2 Z"
        fill="#e2a325"
        className="diya-flicker"
        style={{ transformOrigin: "10px 11px", animationDelay: `${delaySec}s` }}
      />
      <path d="M3 12 H17 C16 16 13 18 10 18 C7 18 4 16 3 12 Z" fill="#b3352b" stroke="#2b1d16" strokeWidth="1" />
    </svg>
  );
}

export function CourtTable({
  players,
  myPlayerId,
  status,
  isSipahi,
  chits,
  hasPickedChit,
  publicReveals,
  recentEmotes = [],
  secretClue,
  roundResult,
  onPickChit,
  onAccusePlayer,
}: CourtTableProps) {
  const [armedTargetId, setArmedTargetId] = useState<string | null>(null);

  useEffect(() => {
    if (status !== "GUESSING" || !isSipahi) {
      setArmedTargetId(null);
    }
  }, [status, isSipahi]);

  const canAccuseAny = status === "GUESSING" && isSipahi;
  const armedPlayer = canAccuseAny ? players.find((p) => p.playerId === armedTargetId) : undefined;

  // Seat order around the rug, rotated so this player always sits at the bottom
  const seated = useMemo(() => {
    const ordered = [...players].sort((a, b) => a.seatNumber - b.seatNumber);
    const total = Math.max(1, ordered.length);
    const myIdx = Math.max(0, ordered.findIndex((p) => p.playerId === myPlayerId));
    return ordered.map((player, i) => {
      const angle = Math.PI / 2 + ((i - myIdx) * 2 * Math.PI) / total;
      return { player, cos: Math.cos(angle), sin: Math.sin(angle) };
    });
  }, [players, myPlayerId]);

  const sipahiId = publicReveals.find((r) => r.role === "SIPAHI")?.playerId;
  const sipahiName = players.find((p) => p.playerId === sipahiId)?.nickname ?? "The Police";

  const renderCenter = () => {
    if (status === "ROLE_REVEAL") {
      if (chits.length === 0) {
        return <p className="font-hand text-xl text-ink">Chits dealt</p>;
      }
      return (
        <>
          <p className="font-hand text-[clamp(17px,3.4vw,24px)] font-bold leading-tight text-ink">
            {hasPickedChit ? "Got yours" : "Pick a chit"}
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            {chits.map((chit) => {
              const owner = players.find((p) => p.playerId === chit.pickedByPlayerId);
              const pickedByMe = chit.pickedByPlayerId === myPlayerId;
              const disabled = Boolean(chit.pickedByPlayerId) || hasPickedChit;
              return (
                <motion.button
                  key={chit.index}
                  type="button"
                  whileHover={!disabled ? { y: -4, rotate: 0 } : undefined}
                  whileTap={!disabled ? { scale: 0.92 } : undefined}
                  animate={{ opacity: owner && !pickedByMe ? 0.4 : 1 }}
                  disabled={disabled}
                  onClick={() => onPickChit(chit.index)}
                  aria-label={owner ? `Chit ${chit.index + 1}, taken by ${owner.nickname}` : `Pick chit ${chit.index + 1}`}
                  className={`chit-folded relative flex h-10 w-8 items-center justify-center rounded-[4px] font-hand text-base text-ink sm:h-14 sm:w-11 sm:text-lg ${
                    pickedByMe ? "ring-2 ring-leaf" : ""
                  } ${disabled ? "cursor-default" : "cursor-pointer"}`}
                  style={{ rotate: `${[-8, 5, -3, 7, -6][chit.index % 5]}deg` }}
                >
                  {pickedByMe ? <Check className="h-5 w-5 text-leaf" aria-hidden="true" /> : chit.index + 1}
                  {owner && !pickedByMe && (
                    <span
                      className="absolute -right-1 -top-1 h-3 w-3 rounded-full border border-paper"
                      style={{ background: seatFill(owner.seatNumber) }}
                      aria-hidden="true"
                    />
                  )}
                </motion.button>
              );
            })}
          </div>
          <p className="mt-2 hidden text-sm text-ink-soft sm:block">
            {hasPickedChit ? "Waiting for the others" : "Each one hides a role"}
          </p>
        </>
      );
    }

    if (status === "GUESSING") {
      return (
        <div className="select-none">
          <p className="font-hand text-[clamp(17px,3.4vw,24px)] font-bold leading-tight text-leaf">
            {isSipahi ? "Find the Chor" : `${sipahiName} is looking`}
          </p>
          <p className="mt-1 text-[13px] leading-snug text-ink-soft sm:text-sm">
            {secretClue
              ? secretClue.clueText
              : isSipahi
              ? "Tap a player, then confirm."
              : "Keep a straight face."}
          </p>
        </div>
      );
    }

    if (status === "ROUND_RESULT" && roundResult) {
      return (
        <p className={`font-hand text-[clamp(20px,4vw,30px)] font-bold leading-tight ${roundResult.isCorrect ? "text-leaf" : "text-madder"}`}>
          {roundResult.timedOut ? "Time's up" : roundResult.isCorrect ? "Caught!" : "Got away!"}
        </p>
      );
    }
    return null;
  };

  return (
    <div>
      <div
        className="relative mx-auto mb-14 aspect-square w-full max-w-[600px] [--r:34%] [--disc:46px] sm:mb-12 sm:[--r:39%] sm:[--disc:64px]"
      >
        <Durrie />

        <div className="absolute left-1/2 top-1/2 z-10 w-[48%] -translate-x-1/2 -translate-y-1/2 text-center sm:w-[42%]">
          {renderCenter()}
        </div>

        {seated.map(({ player, cos, sin }, index) => {
          const isMe = player.playerId === myPlayerId;
          const publicRole = publicReveals.find((r) => r.playerId === player.playerId)?.role;
          const roundScore = roundResult?.scores.find((s) => s.playerId === player.playerId);
          const revealedRole = roundScore?.role ?? publicRole;
          const isChorAtEnd = roundResult?.chorPlayerId === player.playerId;
          const wasAccused = roundResult?.guessedPlayerId === player.playerId;
          const isCleared = secretClue?.clearedPlayerId === player.playerId;
          const selectable = canAccuseAny && !isMe;
          const armed = selectable && armedTargetId === player.playerId;
          const tone = revealedRole ? ROLE_TONES[revealedRole] : null;
          const seatEmote = recentEmotes.find((e) => e.playerId === player.playerId)?.emote;

          const disc = (
            <span
              className={`relative flex h-[var(--disc)] w-[var(--disc)] items-center justify-center rounded-full font-bold text-paper shadow-[0_6px_10px_-6px_rgba(43,29,22,0.6)] transition ${
                armed
                  ? "ring-4 ring-madder ring-offset-2 ring-offset-paper"
                  : publicRole === "SIPAHI"
                  ? "ring-4 ring-leaf"
                  : isMe
                  ? "ring-4 ring-paper"
                  : "ring-2 ring-paper"
              } ${selectable && !armed ? "group-hover:ring-4 group-hover:ring-haldi" : ""}`}
              style={{ background: revealedRole ? "transparent" : seatFill(player.seatNumber) }}
            >
              {revealedRole ? (
                <RolePortrait role={revealedRole} className="h-full w-full" />
              ) : player.isBot ? (
                <Bot className="h-1/2 w-1/2" aria-hidden="true" />
              ) : (
                <span className="text-[calc(var(--disc)*0.36)]">{initials(player.nickname)}</span>
              )}
              {status === "GUESSING" && (
                <span className="absolute -right-2 -top-2">
                  <Diya delaySec={index * 0.55} />
                </span>
              )}
              {player.isHost && (
                <Crown className="absolute -left-1.5 -top-1.5 h-5 w-5 rounded-full bg-paper p-0.5 text-haldi-deep" aria-label="Host" />
              )}
            </span>
          );

          const label = (
            <span
              className={`mt-1.5 flex max-w-full flex-col items-center rounded-lg border px-2 py-0.5 leading-tight ${
                armed ? "border-madder bg-madder text-paper" : "border-line bg-paper text-ink"
              }`}
            >
              <span className="flex max-w-full items-center gap-1 text-sm font-bold">
                <span className="truncate">{isMe ? "You" : player.nickname}</span>
                {!player.connected && <WifiOff className="h-3.5 w-3.5 shrink-0 text-madder" aria-label="Offline" />}
              </span>
              <span className={`text-[13px] num ${armed ? "text-paper/85" : "text-ink-soft"}`}>
                {roundScore ? (
                  <span className={roundScore.roundTotal > 0 ? "font-semibold text-leaf" : ""}>+{formatPoints(roundScore.roundTotal)}</span>
                ) : (
                  formatPoints(player.totalScore)
                )}
              </span>
            </span>
          );

          const badge = revealedRole && tone && (
            <span
              className={`mt-1 tag ${isChorAtEnd ? "bg-madder text-paper" : `${tone.bg} ${tone.text}`}`}
            >
              {ROLE_METADATA[revealedRole].name}
              {wasAccused && !isChorAtEnd ? " · accused" : ""}
            </span>
          );

          const style = {
            left: `calc(50% + ${cos.toFixed(4)} * var(--r))`,
            top: `calc(50% + ${sin.toFixed(4)} * var(--r))`,
          };
          const wrapperClass =
            "absolute z-20 flex w-[86px] -translate-x-1/2 translate-y-[calc(var(--disc)*-0.5)] flex-col items-center text-center sm:w-[132px]";

          return (
            <motion.div
              key={player.playerId}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: index * 0.05, type: "spring", stiffness: 240, damping: 20 }}
              className={wrapperClass}
              style={style}
            >
              {selectable ? (
                <button
                  type="button"
                  onClick={() => setArmedTargetId(armed ? null : player.playerId)}
                  aria-pressed={armed}
                  aria-label={`Accuse ${player.nickname}`}
                  className="group flex max-w-full flex-col items-center rounded-xl"
                >
                  {disc}
                  {label}
                </button>
              ) : (
                <>
                  {disc}
                  {label}
                </>
              )}
              {badge}
              {status === "GUESSING" && seatEmote && (
                <span
                  className={`mt-1 tag ${
                    seatEmote === "SWEATING"
                      ? "bg-madder-tint text-madder"
                      : seatEmote === "SMIRKING"
                      ? "bg-haldi-tint text-haldi-deep"
                      : "bg-cotton text-ink"
                  }`}
                >
                  {EMOTE_LABELS[seatEmote]}
                </span>
              )}
              {isCleared && <span className="mt-1 tag bg-indigo-tint text-indigo">Cleared</span>}
            </motion.div>
          );
        })}
      </div>

      <AnimatePresence>
        {armedPlayer && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-[600px] flex-wrap items-center justify-between gap-3 rounded-2xl border border-madder/30 bg-paper px-4 py-3 shadow-[0_12px_28px_-14px_rgba(43,29,22,0.55)]"
            role="dialog"
            aria-label="Confirm accusation"
          >
            <p className="text-ink">
              Point at <strong>{armedPlayer.nickname}</strong> as the Chor? You only get one guess.
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setArmedTargetId(null)} className="btn btn-ghost btn-sm">
                <X className="h-4 w-4" aria-hidden="true" />
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setArmedTargetId(null);
                  onAccusePlayer(armedPlayer.playerId);
                }}
                className="btn btn-primary btn-sm"
              >
                <Crosshair className="h-4 w-4" aria-hidden="true" />
                Accuse
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
