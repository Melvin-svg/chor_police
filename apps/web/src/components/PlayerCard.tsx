import { motion } from "framer-motion";
import type { PublicPlayer, Role } from "@rrcs/shared";
import { Bot, Check, Crown, UserX, WifiOff } from "lucide-react";
import { formatPoints, initials, seatFill } from "../lib/theme";

interface PlayerCardProps {
  player: PublicPlayer;
  isMe: boolean;
  publicRole?: Role;
  canKick?: boolean;
  onKick?: (playerId: string) => void;
  showReadyStatus?: boolean;
}

export function PlayerAvatar({ player, size = 44 }: { player: PublicPlayer; size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full font-bold text-paper"
      style={{ width: size, height: size, background: seatFill(player.seatNumber), fontSize: size * 0.36 }}
      aria-hidden="true"
    >
      {player.isBot ? <Bot style={{ width: size * 0.45, height: size * 0.45 }} /> : initials(player.nickname)}
    </span>
  );
}

export function PlayerCard({ player, isMe, canKick = false, onKick, showReadyStatus = true }: PlayerCardProps) {
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 sm:px-4 ${
        isMe ? "border-indigo/40 bg-indigo-tint/50" : "border-line bg-paper"
      }`}
    >
      <span className="w-6 text-center font-display text-2xl leading-none text-ink-soft num">{player.seatNumber}</span>
      <PlayerAvatar player={player} />

      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5">
          <span className="truncate font-bold text-ink">{player.nickname}</span>
          {isMe && <span className="tag bg-indigo text-paper">You</span>}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-soft">
          {player.isHost && (
            <span className="inline-flex items-center gap-1 text-haldi-deep">
              <Crown className="h-3.5 w-3.5" aria-hidden="true" /> Host
            </span>
          )}
          {player.isBot && <span>Bot</span>}
          {!player.connected && (
            <span className="inline-flex items-center gap-1 text-madder">
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" /> Reconnecting
            </span>
          )}
          {player.totalScore > 0 && <span className="num">{formatPoints(player.totalScore)} pts</span>}
        </p>
      </div>

      {showReadyStatus && (
        <span className={`tag ${player.ready ? "bg-leaf-tint text-leaf" : "bg-cotton-deep text-ink-soft"}`}>
          {player.ready && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
          {player.ready ? "Ready" : "Not ready"}
        </span>
      )}

      {canKick && onKick && !isMe && (
        <button
          type="button"
          onClick={() => onKick(player.playerId)}
          aria-label={`Remove ${player.nickname} from the room`}
          className="rounded-lg p-2 text-ink-soft transition hover:bg-madder-tint hover:text-madder"
        >
          <UserX className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </motion.li>
  );
}
