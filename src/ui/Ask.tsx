import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { createStore, useStore } from "../lib/store";
import { morph } from "../lib/motion";

type Req = { title: string; placeholder: string; value: string; ok: string; resolve: (v: string | null) => void } | null;
const ask = createStore({ req: null as Req });

/** Promise-based text prompt (window.prompt doesn't exist in the Windows app). */
export function askText(title: string, placeholder = "", value = "", ok = "Inserir"): Promise<string | null> {
  return new Promise((resolve) => ask.set({ req: { title, placeholder, value, ok, resolve } }));
}

export default function AskDialog() {
  const req = useStore(ask, (s) => s.req);
  const [v, setV] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (req) {
      setV(req.value);
      setTimeout(() => input.current?.focus(), 30);
    }
  }, [req]);
  const done = (val: string | null) => {
    req?.resolve(val && val.trim() ? val.trim() : null);
    ask.set({ req: null });
  };
  return (
    <AnimatePresence>
      {req && (
        <>
          <motion.div className="scrim" style={{ zIndex: 80 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => done(null)} />
          <motion.form
            className="ask"
            initial={{ opacity: 0, scale: 0.92, filter: "blur(8px)", y: 10 }}
            animate={{ opacity: 1, scale: 1, filter: "blur(0px)", y: 0 }}
            exit={{ opacity: 0, scale: 0.96, filter: "blur(6px)" }}
            transition={morph}
            onSubmit={(e) => {
              e.preventDefault();
              done(v);
            }}
          >
            <div className="ask-t">{req.title}</div>
            <input ref={input} value={v} placeholder={req.placeholder} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Escape" && done(null)} />
            <div className="ask-row">
              <button type="button" className="btn" onClick={() => done(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn primary">
                {req.ok}
              </button>
            </div>
          </motion.form>
        </>
      )}
    </AnimatePresence>
  );
}
