import type { PublicRoomState } from "@rrcs/shared";
import { Bot, Check, LogOut, Play, Trash2 } from "lucide-react";
import { PlayerCard } from "../components/PlayerCard";
import { RoomCode } from "../components/RoomCode";
import { formatPoints } from "../lib/theme";
import { soundFX } from "../lib/sound";

interface LobbyPageProps {
  room: PublicRoomState;
  myPlayerId: string;
  onToggleReady: (ready: boolean) => void;
  onStartMatch: () => void;
  onKickPlayer: (targetId: string) => void;
  onFillBots: () => void;
  onClearBots: () => void;
  onLeaveRoom: () => void;
}

export function LobbyPage({
  room,
  myPlayerId,
  onToggleReady,
  onStartMatch,
  onKickPlayer,
  onFillBots,
  onClearBots,
  onLeaveRoom,
}: LobbyPageProps) {
  const me = room.players.find((p) => p.playerId === myPlayerId);
  const isHost = room.hostPlayerId === myPlayerId;
  const allFiveConnected = room.players.length === 5 && room.players.every((p) => p.connected);
  const allReady = allFiveConnected && room.players.every((p) => p.ready);
  const emptySeats = Math.max(0, 5 - room.players.length);
  const hasBots = room.players.some((p) => p.isBot);
  const readyCount = room.players.filter((p) => p.ready).length;
  const host = room.players.find((p) => p.isHost);

  const goal =
    room.houseRules.winCondition === "TARGET_SCORE"
      ? `First to ${formatPoints(room.houseRules.targetScore)} points`
      : `${room.maxRounds} rounds`;
  const rule =
    room.houseRules.wrongGuessRule === "CHOR_STEALS_SIPAHI"
      ? "a wrong guess lets the Chor steal 500"
      : "classic scoring";

  const startLabel = allReady
    ? "Deal the chits"
    : room.players.length < 5
    ? `Waiting for ${5 - room.players.length} more`
    : "Waiting for everyone to be ready";

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[clamp(34px,5vw,48px)] text-ink">
            {room.players.length < 5 ? "Gathering the court" : "Everyone's here"}
          </h1>
          <p className="mt-1 text-ink-soft">
            {goal}, {rule}.
          </p>
        </div>
        <button type="button" onClick={onLeaveRoom} className="btn btn-ghost btn-sm">
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Leave room
        </button>
      </header>

      <div className="grid gap-5 lg:grid-cols-12">
        {room.roomCode && (
          <section className="panel p-5 sm:p-6 lg:col-span-5" aria-label="Invite players">
            <RoomCode roomCode={room.roomCode} />
          </section>
        )}

        <section className={`panel flex flex-col p-5 sm:p-6 ${room.roomCode ? "lg:col-span-7" : "lg:col-span-12"}`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[28px] text-ink">
              Seats <span className="text-ink-soft num">{room.players.length}/5</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {isHost && room.visibility === "PRIVATE" && emptySeats > 0 && (
                <button type="button" onClick={onFillBots} className="btn btn-ghost btn-sm">
                  <Bot className="h-4 w-4" aria-hidden="true" />
                  Fill {emptySeats} with bots
                </button>
              )}
              {isHost && room.visibility === "PRIVATE" && hasBots && (
                <button type="button" onClick={onClearBots} className="btn btn-ghost btn-sm">
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Remove bots
                </button>
              )}
            </div>
          </div>

          <ul className="grid gap-2">
            {room.players.map((player) => (
              <PlayerCard
                key={player.playerId}
                player={player}
                isMe={player.playerId === myPlayerId}
                canKick={isHost && room.visibility === "PRIVATE"}
                onKick={onKickPlayer}
              />
            ))}
            {Array.from({ length: emptySeats }).map((_, idx) => (
              <li
                key={`empty-${idx}`}
                className="flex min-h-[66px] items-center gap-3 rounded-2xl border-2 border-dashed border-line px-3 sm:px-4"
              >
                <span className="w-6 text-center font-display text-2xl leading-none text-ink-soft/60 num">
                  {room.players.length + idx + 1}
                </span>
                <span className="h-11 w-11 shrink-0 rounded-full border-2 border-dashed border-line" aria-hidden="true" />
                <span className="text-ink-soft">Open seat</span>
              </li>
            ))}
          </ul>

          <div className="mt-5 flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                onToggleReady(!me?.ready);
              }}
              aria-pressed={Boolean(me?.ready)}
              className={`btn ${me?.ready ? "btn-leaf" : "btn-indigo"}`}
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {me?.ready ? "I'm ready" : "Mark me ready"}
            </button>

            {isHost ? (
              <div className="flex flex-col items-stretch gap-1 sm:items-end">
                <button type="button" disabled={!allReady} onClick={onStartMatch} className="btn btn-primary">
                  <Play className="h-4 w-4" aria-hidden="true" />
                  {startLabel}
                </button>
                <span className="text-center text-sm text-ink-soft sm:text-right num">{readyCount} of 5 ready</span>
              </div>
            ) : (
              <p className="text-ink-soft">
                <span className="num">{readyCount} of 5</span> ready. {host ? host.nickname : "The host"} deals when
                everyone is.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
