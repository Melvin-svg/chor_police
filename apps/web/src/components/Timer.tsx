import { useEffect, useRef, useState } from "react";
import { soundFX } from "../lib/sound";

interface TimerProps {
  phaseEndsAt: number | null;
  serverClockOffsetMs: number;
  label: string;
  enableTickSound?: boolean;
}

export function Timer({ phaseEndsAt, serverClockOffsetMs, label, enableTickSound = false }: TimerProps) {
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [totalSeconds, setTotalSeconds] = useState<number>(1);
  const lastTickRef = useRef<number>(-1);

  useEffect(() => {
    if (!phaseEndsAt) {
      setSecondsLeft(0);
      lastTickRef.current = -1;
      return;
    }

    const startDiff = Math.max(1, Math.ceil((phaseEndsAt - (Date.now() + serverClockOffsetMs)) / 1000));
    setTotalSeconds(startDiff);

    const update = () => {
      const serverNow = Date.now() + serverClockOffsetMs;
      const diff = Math.max(0, Math.ceil((phaseEndsAt - serverNow) / 1000));
      setSecondsLeft(diff);

      if (enableTickSound && diff > 0 && diff <= 5 && diff !== lastTickRef.current) {
        lastTickRef.current = diff;
        soundFX.playTick();
      }
    };

    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
    // totalSeconds is captured once per phase on purpose
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phaseEndsAt, enableTickSound]);

  if (!phaseEndsAt) return null;

  const urgent = secondsLeft <= 5;
  const pct = Math.min(100, Math.max(0, (secondsLeft / totalSeconds) * 100));

  return (
    <div
      className={`flex min-w-[112px] flex-col gap-1 rounded-xl border px-3 py-1.5 ${
        urgent ? "border-madder/40 bg-madder-tint" : "border-line bg-paper"
      }`}
      role="timer"
      aria-live="off"
      aria-label={`${label}: ${secondsLeft} seconds left`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-ink-soft">Time</span>
        <span className={`font-display text-2xl leading-none num ${urgent ? "text-madder" : "text-ink"}`}>
          {secondsLeft}
          <span className="font-sans text-sm text-ink-soft">s</span>
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-cotton-deep" aria-hidden="true">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ease-linear ${urgent ? "bg-madder" : "bg-haldi"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
