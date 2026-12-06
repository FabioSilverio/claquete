import { AnimatePresence, motion } from "motion/react";
import { toggleMark } from "prosemirror-commands";
import { ArrowRight, Check, H1, ImageIcon, LinkIcon, ListBullet, Plus, Quote, Sparkles, X } from "./I";
import { ed, viewRef } from "../editor/bus";
import { acceptAC, acceptGhost, dismiss } from "../editor/assist";
import { ELEMENTS } from "../editor/schema";
import { ai } from "../ai/engine";
import { useStore } from "../lib/store";
import { blurSwap, haptic, snappy } from "../lib/motion";
import { ElIcon } from "./icons";
import { setType } from "./Island";
import type { Kind } from "../lib/docs";
import { pst } from "../post/store";
import { runSlash } from "../post/slash";
import { insertImage, pickImage, setBlock } from "../post/commands";
import { postSchema } from "../post/schema";
import { promptLink } from "../post/PostEditor";
import { BLOCK_ICON } from "../post/SlashMenu";

const keep = (e: React.PointerEvent) => e.preventDefault();

function GhostRow() {
  return (
    <motion.div key="ghost" className="mbar-row" {...blurSwap} transition={snappy}>
      <button
        className="mchip accept"
        onPointerDown={keep}
        onClick={() => {
          haptic(12);
          if (viewRef.current) acceptGhost(viewRef.current);
        }}
      >
        <Check size={16} /> Aceitar sugestão
      </button>
      <button className="mchip" onPointerDown={keep} onClick={() => viewRef.current && acceptGhost(viewRef.current, true)}>
        <ArrowRight size={16} /> Palavra
      </button>
      <button className="mchip icon" onPointerDown={keep} onClick={() => viewRef.current && dismiss(viewRef.current)} aria-label="Descartar">
        <X size={16} />
      </button>
    </motion.div>
  );
}

function ScriptRow() {
  const el = useStore(ed, (s) => s.el);
  const ac = useStore(ed, (s) => s.ac);
  const ghost = useStore(ed, (s) => s.ghost);
  const mode = ac ? "ac" : ghost ? "ghost" : "els";
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      {mode === "els" && (
        <motion.div key="els" className="mbar-row" {...blurSwap} transition={snappy}>
          {ELEMENTS.map((e) => (
            <button
              key={e.id}
              className={`mchip ${e.id === el ? "on" : ""}`}
              onPointerDown={keep}
              onClick={() => {
                haptic();
                setType(e.id);
              }}
            >
              {e.id === el && <motion.span layoutId="mchip-bg" className="mchip-bg" transition={snappy} />}
              <ElIcon t={e.id} size={16} />
              <span>{e.label}</span>
            </button>
          ))}
        </motion.div>
      )}
      {mode === "ac" && (
        <motion.div key={"ac" + ac!.kind + ac!.from} className="mbar-row" {...blurSwap} transition={snappy}>
          {ac!.items.map((it, i) => (
            <motion.button
              key={it.label}
              className={`mchip sug ${i === ac!.index ? "first" : ""}`}
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ ...snappy, delay: i * 0.03 }}
              onPointerDown={keep}
              onClick={() => {
                haptic();
                if (viewRef.current) acceptAC(viewRef.current, i);
              }}
            >
              {it.label}
            </motion.button>
          ))}
        </motion.div>
      )}
      {mode === "ghost" && <GhostRow />}
    </AnimatePresence>
  );
}

function PostRow() {
  const slash = useStore(pst, (s) => s.slash);
  const ghost = useStore(pst, (s) => s.ghost);
  const marks = useStore(pst, (s) => s.marks);
  const block = useStore(pst, (s) => s.block);
  const mode = slash ? "slash" : ghost ? "ghost" : "fmt";
  const mark = (m: "strong" | "em" | "strike") => () => {
    const v = viewRef.current;
    if (v) toggleMark(postSchema.marks[m])(v.state, v.dispatch);
  };
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      {mode === "fmt" && (
        <motion.div key="fmt" className="mbar-row" {...blurSwap} transition={snappy}>
          <button
            className="mchip icon accent"
            onPointerDown={keep}
            onClick={() => {
              const v = viewRef.current;
              if (!v) return;
              const { $from } = v.state.selection;
              // open the block menu on a fresh line
              if ($from.parent.content.size) v.dispatch(v.state.tr.split($from.pos).insertText("/"));
              else v.dispatch(v.state.tr.insertText("/"));
            }}
            aria-label="Inserir bloco"
          >
            <Plus size={18} />
          </button>
          <button className={`mchip fmt b ${marks.includes("strong") ? "on" : ""}`} onPointerDown={keep} onClick={mark("strong")}>
            B
          </button>
          <button className={`mchip fmt i ${marks.includes("em") ? "on" : ""}`} onPointerDown={keep} onClick={mark("em")}>
            I
          </button>
          <button className={`mchip fmt s ${marks.includes("strike") ? "on" : ""}`} onPointerDown={keep} onClick={mark("strike")}>
            S
          </button>
          <button className={`mchip icon ${block === "h2" ? "on" : ""}`} onPointerDown={keep} onClick={() => viewRef.current && setBlock(viewRef.current, "h2")} aria-label="Título">
            <H1 size={17} />
          </button>
          <button className={`mchip icon ${block === "blockquote" ? "on" : ""}`} onPointerDown={keep} onClick={() => viewRef.current && setBlock(viewRef.current, "blockquote")} aria-label="Citação">
            <Quote size={17} />
          </button>
          <button className={`mchip icon ${block === "bullet_list" ? "on" : ""}`} onPointerDown={keep} onClick={() => viewRef.current && setBlock(viewRef.current, "bullet_list")} aria-label="Lista">
            <ListBullet size={17} />
          </button>
          <button className="mchip icon" onPointerDown={keep} onClick={() => viewRef.current && promptLink(viewRef.current)} aria-label="Link">
            <LinkIcon size={17} />
          </button>
          <button
            className="mchip icon"
            onPointerDown={keep}
            onClick={async () => {
              const src = await pickImage();
              if (src && viewRef.current) insertImage(viewRef.current, src);
            }}
            aria-label="Imagem"
          >
            <ImageIcon size={17} />
          </button>
        </motion.div>
      )}
      {mode === "slash" && (
        <motion.div key="slash" className="mbar-row" {...blurSwap} transition={snappy}>
          {slash!.items.map((it, i) => {
            const I = BLOCK_ICON[it.id];
            return (
              <motion.button
                key={it.id}
                className={`mchip ${i === slash!.index ? "first sug-ui" : ""}`}
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ ...snappy, delay: i * 0.025 }}
                onPointerDown={keep}
                onClick={() => {
                  haptic();
                  if (viewRef.current) runSlash(viewRef.current, i);
                }}
              >
                {I && <I size={16} />} {it.label}
              </motion.button>
            );
          })}
        </motion.div>
      )}
      {mode === "ghost" && <GhostRow />}
    </AnimatePresence>
  );
}

/** The keyboard accessory, glued above the keyboard. */
export default function MobileBar({ onAI, kind }: { onAI: () => void; kind: Kind }) {
  const t1 = useStore(ed, (s) => s.thinking);
  const t2 = useStore(pst, (s) => s.thinking);
  const status = useStore(ai, (s) => s.status);
  return (
    <div className="mbar">
      {kind === "post" ? <PostRow /> : <ScriptRow />}
      <button className={`mbar-ai ${t1 || t2 ? "thinking" : ""} ${status === "ready" ? "ready" : ""}`} onPointerDown={keep} onClick={onAI} aria-label="IA">
        <Sparkles size={18} />
      </button>
    </div>
  );
}
