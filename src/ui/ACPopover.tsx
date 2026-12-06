import { AnimatePresence, motion } from "motion/react";
import { EnterKey } from "./I";
import { ed, viewRef } from "../editor/bus";
import { acceptAC } from "../editor/assist";
import { useStore } from "../lib/store";
import { snappy } from "../lib/motion";

const KIND_LABEL = { scene: "Cena", character: "Personagem", transition: "Transição" } as Record<string, string>;

export default function ACPopover() {
  const ac = useStore(ed, (s) => s.ac);
  const caret = useStore(ed, (s) => s.caret);
  const focused = useStore(ed, (s) => s.focused);
  const show = !!(ac && caret && focused);
  const left = caret ? Math.min(caret.left - 14, window.innerWidth - 300) : 0;
  const flipUp = caret ? caret.bottom + 280 > window.innerHeight - 90 : false;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key={ac!.kind + ac!.from}
          className="ac"
          style={{ left, top: flipUp ? undefined : caret!.bottom + 8, bottom: flipUp ? window.innerHeight - caret!.top + 8 : undefined, transformOrigin: flipUp ? "14px 100%" : "14px 0" }}
          initial={{ opacity: 0, scale: 0.92, filter: "blur(6px)", y: flipUp ? 6 : -6 }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)", y: 0 }}
          exit={{ opacity: 0, scale: 0.96, filter: "blur(4px)", transition: { duration: 0.12 } }}
          transition={{ type: "spring", bounce: 0.2, duration: 0.38 }}
          role="listbox"
        >
          <div className="ac-head">{KIND_LABEL[ac!.kind]}</div>
          {ac!.items.map((it, i) => (
            <motion.button
              layout="position"
              key={it.label}
              role="option"
              aria-selected={i === ac!.index}
              className={`ac-item ${i === ac!.index ? "on" : ""}`}
              onPointerDown={(e) => {
                e.preventDefault();
                if (viewRef.current) acceptAC(viewRef.current, i);
              }}
              transition={snappy}
            >
              {i === ac!.index && <motion.span layoutId="ac-hl" className="ac-hl" transition={{ type: "spring", bounce: 0.15, duration: 0.3 }} />}
              <span className="ac-label">{it.label}</span>
              {it.detail && <span className="ac-detail">{it.detail}</span>}
              {i === ac!.index && <EnterKey className="ac-enter" size={13} />}
            </motion.button>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
