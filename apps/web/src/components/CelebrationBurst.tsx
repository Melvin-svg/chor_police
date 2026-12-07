import { motion } from "framer-motion";
import { useMemo } from "react";

interface CelebrationBurstProps {
  active: boolean;
  tone?: "gold" | "crimson";
}

/** A toss of little paper chits in the durrie colours. */
export function CelebrationBurst({ active, tone = "gold" }: CelebrationBurstProps) {
  const pieces = useMemo(() => {
    const palette = tone === "gold" ? ["#e2a325", "#b3352b", "#24357a", "#2f7a4b", "#fffdf7"] : ["#b3352b", "#2b1d16", "#e2a325"];
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    return Array.from({ length: 26 }, (_, i) => {
      const angle = (i / 26) * Math.PI * 2 + rnd() * 0.3;
      const dist = 110 + rnd() * 160;
      return {
        id: i,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist * 0.6 - 30,
        rotate: rnd() * 540 - 270,
        color: palette[i % palette.length],
        w: 6 + Math.round(rnd() * 5),
      };
    });
  }, [tone]);

  if (!active) return null;

  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden" aria-hidden="true">
      {pieces.map((p) => (
        <motion.span
          key={p.id}
          initial={{ x: 0, y: 0, scale: 0, opacity: 1, rotate: 0 }}
          animate={{ x: p.x, y: [0, p.y, p.y + 60], scale: [0, 1, 0.9], opacity: [1, 1, 0], rotate: p.rotate }}
          transition={{ duration: 1.5, ease: "easeOut" }}
          className="absolute rounded-[1px]"
          style={{ backgroundColor: p.color, width: p.w, height: p.w * 1.3, boxShadow: "0 0 0 1px rgb(43 29 22 / 0.18)" }}
        />
      ))}
    </div>
  );
}
