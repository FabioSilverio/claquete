import { flushSync } from "react-dom";
import { ls } from "./store";

export type ThemePref = "light" | "dark" | "system";

export const getPref = (): ThemePref => (ls.get("claquete:theme") as ThemePref) || "system";
const sysDark = () => matchMedia("(prefers-color-scheme: dark)").matches;
export const resolve = (p: ThemePref) => (p === "dark" || (p === "system" && sysDark()) ? "dark" : "light");

export function apply(p: ThemePref) {
  const t = resolve(p);
  document.documentElement.dataset.theme = t;
  const bg = t === "dark" ? "#141210" : "#f3efe8";
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", bg));
  (window as unknown as { claquete?: { setTheme?: (t: string) => void } }).claquete?.setTheme?.(t);
}

/** Theme change as a circular reveal from the toggle, eased instead of a hard brightness jump. */
export function switchTheme(next: ThemePref, from: HTMLElement | null, set: (p: ThemePref) => void) {
  ls.set("claquete:theme", next);
  const run = () => {
    flushSync(() => set(next));
    apply(next);
  };
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
  if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches || !from) return run();
  const r = from.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  doc.startViewTransition(run).ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 620, easing: "cubic-bezier(.22,.9,.24,1)", pseudoElement: "::view-transition-new(root)" },
    );
  });
}
