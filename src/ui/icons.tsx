import { Camera, Clapperboard, Quote, Parentheses, Scissors, TextLeft, User } from "./I";
import type { El } from "../editor/schema";

const MAP = {
  scene: Clapperboard,
  action: TextLeft,
  character: User,
  dialogue: Quote,
  paren: Parentheses,
  transition: Scissors,
  shot: Camera,
} satisfies Record<El, unknown>;

export function ElIcon({ t, size = 16 }: { t: El; size?: number }) {
  const I = MAP[t];
  return <I size={size} />;
}

export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="logo">
      <rect x="3" y="12" width="26" height="16" rx="4" fill="currentColor" />
      <g className="logo-arm">
        <path d="M4.2 9.6 26.6 3.6a1.6 1.6 0 0 1 2 1.1l.7 2.6-24.3 6.5-.7-2.6a1.6 1.6 0 0 1 1-1.9Z" fill="var(--accent)" />
        <path d="m9 7.9 3.2 4.1M15.4 6.2l3.2 4.1M21.8 4.5 25 8.6" stroke="var(--page)" strokeWidth="1.8" strokeLinecap="round" />
      </g>
    </svg>
  );
}
