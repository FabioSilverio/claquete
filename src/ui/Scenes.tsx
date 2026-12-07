import { motion } from "motion/react";
import { TextSelection } from "prosemirror-state";
import { ed, viewRef } from "../editor/bus";
import { schema } from "../editor/schema";
import { useStore } from "../lib/store";
import { snappy } from "../lib/motion";
import { pst } from "../post/store";
import { Plus } from "./I";

export function goToPos(pos: number) {
  const v = viewRef.current;
  if (!v) return;
  const node = v.state.doc.nodeAt(pos);
  const end = Math.min(v.state.doc.content.size, pos + 1 + (node?.content.size || 0));
  v.dispatch(v.state.tr.setSelection(TextSelection.near(v.state.doc.resolve(end), -1)));
  const dom = v.nodeDOM(pos) as HTMLElement | null;
  dom?.scrollIntoView({ behavior: "smooth", block: "center" });
  (v.dom as HTMLElement).focus({ preventScroll: true });
}

export const goToScene = goToPos;

export function insertNewScene() {
  const v = viewRef.current;
  if (!v) return;
  const { doc } = v.state;
  const last = doc.lastChild;
  let tr = v.state.tr;
  if (last && last.content.size === 0) {
    const pos = doc.content.size - last.nodeSize;
    tr = tr.setNodeMarkup(pos, undefined, { t: "scene" });
    tr = tr.setSelection(TextSelection.create(tr.doc, pos + 1));
  } else {
    const pos = doc.content.size;
    tr = tr.insert(pos, schema.node("line", { t: "scene" }));
    tr = tr.setSelection(TextSelection.create(tr.doc, pos + 1));
  }
  v.dispatch(tr.scrollIntoView());
  v.focus();
}

export default function Scenes({ onPick }: { onPick?: () => void }) {
  const scenes = useStore(ed, (s) => s.scenes);
  const active = useStore(ed, (s) => s.sceneIndex);
  const pages = useStore(ed, (s) => s.pages);
  const words = useStore(ed, (s) => s.words);

  return (
    <div className="rail-inner">
      <div className="rail-stats">
        <span>
          <strong>{scenes.length}</strong> {scenes.length === 1 ? "cena" : "cenas"}
        </span>
        <span className="dot">·</span>
        <span>
          <strong>{pages}</strong> {pages === 1 ? "pág." : "págs."}
        </span>
        <span className="dot">·</span>
        <span>~{pages} min</span>
      </div>

      {!scenes.length ? (
        <div className="scenes-empty">
          Escreva <b>INT.</b> ou <b>EXT.</b> para abrir sua primeira cena.
        </div>
      ) : (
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
      )}

      <div className="rail-foot">
        <button
          className="rail-add"
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            insertNewScene();
            onPick?.();
          }}
        >
          <Plus size={15} /> Nova cena
        </button>
        {words > 0 && <span className="rail-words">{words.toLocaleString("pt-BR")} palavras</span>}
      </div>
    </div>
  );
}

export function PostOutline({ onPick }: { onPick?: () => void }) {
  const headings = useStore(pst, (s) => s.headings);
  const active = useStore(pst, (s) => s.headingIndex);
  const words = useStore(pst, (s) => s.words);
  const minutes = useStore(pst, (s) => s.minutes);

  return (
    <div className="rail-inner">
      <div className="rail-stats">
        <span>
          <strong>{words.toLocaleString("pt-BR")}</strong> palavras
        </span>
        <span className="dot">·</span>
        <span>~{minutes} min de leitura</span>
      </div>

      {!headings.length ? (
        <div className="scenes-empty">
          Use títulos (<b>##</b> ou <b>/</b>) para criar seções navegáveis no sumário.
        </div>
      ) : (
        <ol className="scenes outline-list">
          {headings.map((h, i) => (
            <motion.li key={h.pos + ":" + i} layout="position" transition={snappy}>
              <button
                className={`scene outline-item lv-${h.level} ${i === active ? "on" : ""}`}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  goToPos(h.pos);
                  onPick?.();
                }}
              >
                {i === active && <motion.span layoutId="outline-hl" className="scene-hl" transition={{ type: "spring", bounce: 0.15, duration: 0.4 }} />}
                <span className="outline-dot" />
                <span className="outline-t">{h.text}</span>
              </button>
            </motion.li>
          ))}
        </ol>
      )}
    </div>
  );
}
