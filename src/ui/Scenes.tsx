import { motion } from "motion/react";
import { TextSelection } from "prosemirror-state";
import { ed, viewRef } from "../editor/bus";
import { useStore } from "../lib/store";
import { snappy } from "../lib/motion";

export function goToScene(pos: number) {
  const v = viewRef.current;
  if (!v) return;
  const node = v.state.doc.nodeAt(pos);
  const end = pos + 1 + (node?.content.size || 0);
  v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, end)));
  const dom = v.nodeDOM(pos) as HTMLElement | null;
  dom?.scrollIntoView({ behavior: "smooth", block: "center" });
  (v.dom as HTMLElement).focus({ preventScroll: true });
}

export default function Scenes({ onPick }: { onPick?: () => void }) {
  const scenes = useStore(ed, (s) => s.scenes);
  const active = useStore(ed, (s) => s.sceneIndex);
  if (!scenes.length)
    return <div className="scenes-empty">Escreva <b>INT.</b> ou <b>EXT.</b> para abrir sua primeira cena.</div>;
  return (
    <ol className="scenes">
      {scenes.map((s, i) => (
        <motion.li key={s.pos + ":" + i} layout="position" transition={snappy}>
          <button
            className={`scene ${i === active ? "on" : ""}`}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
              goToScene(s.pos);
              onPick?.();
            }}
          >
            {i === active && <motion.span layoutId="scene-hl" className="scene-hl" transition={{ type: "spring", bounce: 0.15, duration: 0.4 }} />}
            <span className="scene-n">{s.index}</span>
            <span className="scene-txt">
              <span className="scene-h">{s.text.toUpperCase() || "NOVA CENA"}</span>
              {s.summary && <span className="scene-s">{s.summary}</span>}
            </span>
          </button>
        </motion.li>
      ))}
    </ol>
  );
}
