import { motion } from "motion/react";

const DIGITS = "0123456789";

/** Rolling digits, keyed from the right so a new thousand doesn't re-roll the rest. */
export default function Ticker({ value, className }: { value: number; className?: string }) {
  const s = value.toLocaleString("pt-BR");
  const chars = s.split("");
  return (
    <span className={`ticker ${className || ""}`} aria-label={s}>
      {chars.map((c, i) => {
        const key = chars.length - i;
        if (!/\d/.test(c))
          return (
            <span key={`s${key}`} className="tk-sep" aria-hidden>
              {c}
            </span>
          );
        const d = Number(c);
        return (
          <span key={key} className="tk-col" aria-hidden>
            <motion.span className="tk-strip" initial={false} animate={{ y: `${-d * 10}%` }} transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}>
              {DIGITS.split("").map((x) => (
                <span key={x}>{x}</span>
              ))}
            </motion.span>
          </span>
        );
      })}
    </span>
  );
}
