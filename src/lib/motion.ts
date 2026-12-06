import { useEffect, useState } from "react";

/** Morphing surfaces: a touch of bounce, like something soft settling. */
export const morph = { type: "spring", bounce: 0.22, duration: 0.55 } as const;
/** Default UI spring: critically damped, no overshoot. */
export const snappy = { type: "spring", bounce: 0, duration: 0.32 } as const;
/** Things that were thrown (sheets, flicks). */
export const thrown = { type: "spring", bounce: 0.15, duration: 0.45 } as const;

export const blurSwap = {
  initial: { opacity: 0, filter: "blur(6px)", scale: 0.94 },
  animate: { opacity: 1, filter: "blur(0px)", scale: 1 },
  exit: { opacity: 0, filter: "blur(6px)", scale: 0.94 },
};

export function useMedia(q: string) {
  const [m, setM] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const f = () => setM(mq.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [q]);
  return m;
}

export const useCompact = () => useMedia("(max-width: 760px)");
export const useTouch = () => useMedia("(pointer: coarse)");

/** Distance the on-screen keyboard covers, as a CSS var and a number. */
export function useKeyboardInset() {
  const [kb, setKb] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const f = () => {
      const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setKb(inset);
      document.documentElement.style.setProperty("--kb", `${inset}px`);
    };
    f();
    vv.addEventListener("resize", f);
    vv.addEventListener("scroll", f);
    return () => {
      vv.removeEventListener("resize", f);
      vv.removeEventListener("scroll", f);
    };
  }, []);
  return kb;
}

export const haptic = (ms = 8) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* unsupported */
  }
};
