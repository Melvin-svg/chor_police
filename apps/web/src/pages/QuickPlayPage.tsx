import { motion } from "framer-motion";
import type { QueueStatusPayload } from "@rrcs/shared";
import { X } from "lucide-react";

interface QuickPlayPageProps {
  queueStatus: QueueStatusPayload;
  onCancel: () => void;
}

export function QuickPlayPage({ queueStatus, onCancel }: QuickPlayPageProps) {
  const filled = queueStatus.queueSize ?? 1;

  return (
    <div className="mx-auto max-w-xl">
      <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="panel p-8 text-center">
        <h1 className="text-[40px] text-ink">Finding a table</h1>
        <p className="mt-2 text-ink-soft">Matching you with four other players. The game starts when all five seats fill.</p>

        <div className="mt-6 flex justify-center gap-3" aria-label={`${filled} of 5 seats filled`}>
          {Array.from({ length: 5 }).map((_, i) => (
            <motion.span
              key={i}
              animate={i < filled ? { y: [0, -4, 0] } : {}}
              transition={{ repeat: Infinity, duration: 1.8, delay: i * 0.15 }}
              className={`flex h-14 w-11 items-center justify-center rounded-[4px] font-hand text-xl ${
                i < filled ? "chit-folded text-ink" : "border-2 border-dashed border-line text-ink-soft/50"
              }`}
            >
              {i + 1}
            </motion.span>
          ))}
        </div>

        <dl className="mt-6 flex justify-center gap-8">
          <div>
            <dt className="text-sm text-ink-soft">Queue position</dt>
            <dd className="font-display text-3xl text-ink num">{queueStatus.position ?? 1}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-soft">Seats filled</dt>
            <dd className="font-display text-3xl text-ink num">{filled}/5</dd>
          </div>
        </dl>

        <button type="button" onClick={onCancel} className="btn btn-ghost mt-6">
          <X className="h-4 w-4" aria-hidden="true" />
          Leave the queue
        </button>
      </motion.div>
    </div>
  );
}
