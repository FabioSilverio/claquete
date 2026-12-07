import type { EditorView } from "prosemirror-view";
import { prefs } from "./prefs";

let raf = 0;

/**
 * Typewriter & comfort scrolling. Measures the part of the screen you can actually see
 * (visual viewport minus the top bar, the keyboard and the accessory bar) and
 * keeps the caret comfortable — or locked to center when Typewriter mode is enabled.
 */
export function keepCaret(view: EditorView, force = false) {
  if (!view.hasFocus()) return;
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    let c: { top: number; bottom: number };
    try {
      c = view.coordsAtPos(view.state.selection.head);
    } catch {
      return;
    }
    const vv = window.visualViewport;
    const top = vv ? vv.offsetTop : 0;
    const h = vv ? vv.height : window.innerHeight;
    const css = getComputedStyle(document.documentElement);
    const bar = parseFloat(css.getPropertyValue("--bar-h")) || 0;
    const touch = matchMedia("(pointer: coarse)").matches;
    const tw = !touch && prefs.get().typewriter;
    const visTop = top + (touch ? 56 : 70);
    const visBottom = top + h - bar - (touch ? 8 : 96); // desktop: room for the island
    const span = Math.max(80, visBottom - visTop);
    const ideal = visTop + span * (touch ? 0.42 : tw ? 0.46 : 0.5);
    const low = visTop + span * (touch ? 0.66 : 0.82);
    let dy = 0;
    if (tw) {
      const mid = (c.top + c.bottom) / 2;
      if (Math.abs(mid - ideal) > 16) dy = mid - ideal;
    } else if (c.bottom > low || (force && c.bottom > ideal + 40)) {
      dy = c.bottom - ideal;
    } else if (c.top < visTop + 8) {
      dy = c.top - (visTop + span * 0.3);
    }
    if (Math.abs(dy) < 2) return;
    // Instant on phones: iOS drops smooth scrolls that start while you type.
    window.scrollTo({ top: window.scrollY + dy, behavior: touch ? "auto" : "smooth" });
  });
}

/** Re-centres when the keyboard opens or the visual viewport changes size. */
export function watchViewport(view: EditorView) {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  const f = () => keepCaret(view, true);
  vv.addEventListener("resize", f);
  return () => vv.removeEventListener("resize", f);
}

export const SCROLL_MARGIN = { top: 90, bottom: 140, left: 0, right: 0 };
