import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { toggleMark } from "prosemirror-commands";
import { LinkIcon, Plus, Sparkles } from "./I";
import { ed, viewRef } from "../editor/bus";
import { setLineType } from "../editor/assist";
import { EL_LABEL, ELEMENTS, schema as scriptSchema, type El } from "../editor/schema";
import { ai } from "../ai/engine";
import { useStore } from "../lib/store";
import { blurSwap, morph, snappy } from "../lib/motion";
import { ElIcon } from "./icons";
import Ticker from "./Ticker";
import AIPanel from "./AIPanel";
import type { Kind } from "../lib/docs";
import { pst } from "../post/store";
import { BLOCKS, postSchema } from "../post/schema";
import { setBlock } from "../post/commands";
import { BLOCK_ICON } from "../post/SlashMenu";
import { promptLink } from "../post/PostEditor";

type Mode = "idle" | "elements" | "ai";
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? "⌘" : "Ctrl";
const BLOCK_LABEL = Object.fromEntries(BLOCKS.map((b) => [b.id, b.label])) as Record<string, string>;

export function setType(t: El) {
  const v = viewRef.current;
  if (!v) return;
  setLineType(v.state, v.dispatch, t);
  v.focus();
}

export default function Island({ title, kind, openAI, onTitle }: { title: string; kind: Kind; openAI?: number; onTitle?: (t: string) => void }) {
  const [mode, setMode] = useState<Mode>("idle");
  const el = useStore(ed, (s) => s.el);
  const sMarks = useStore(ed, (s) => s.marks);
  const pages = useStore(ed, (s) => s.pages);
  const sWords = useStore(ed, (s) => s.words);
  const sThinking = useStore(ed, (s) => s.thinking);
  const block = useStore(pst, (s) => s.block);
  const pMarks = useStore(pst, (s) => s.marks);
  const link = useStore(pst, (s) => s.link);
  const pWords = useStore(pst, (s) => s.words);
  const minutes = useStore(pst, (s) => s.minutes);
  const pThinking = useStore(pst, (s) => s.thinking);
  const status = useStore(ai, (s) => s.status);
  const enabled = useStore(ai, (s) => s.enabled);
  const ref = useRef<HTMLDivElement>(null);
  const post = kind === "post";
  const thinking = post ? pThinking : sThinking;
  const marks = post ? pMarks : sMarks;

  useEffect(() => {
    if (openAI) setMode("ai");
  }, [openAI]);

  useEffect(() => {
    if (mode === "idle") return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setMode("idle");
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMode("idle");
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [mode]);

  const runMark = (m: "strong" | "em" | "underline") => {
    const v = viewRef.current;
    if (!v) return;
    const type = post ? postSchema.marks[m] : scriptSchema.marks[m];
    toggleMark(type)(v.state, v.dispatch);
    v.focus();
  };

  const triggerSlash = () => {
    const v = viewRef.current;
    if (!v) return;
    const { $from } = v.state.selection;
    if ($from.parent.content.size) v.dispatch(v.state.tr.split($from.pos).insertText("/"));
    else v.dispatch(v.state.tr.insertText("/"));
    v.focus();
  };

  const aiState = status === "ready" ? (thinking ? "thinking" : enabled ? "on" : "paused") : status === "downloading" || status === "loading" ? "loading" : "off";
  const curKey = post ? block : el;
  const BI = BLOCK_ICON[block];

  return (
    <div className="island-wrap">
      <motion.div
        ref={ref}
        layout
        className={`island island-${mode}`}
        style={{ borderRadius: mode === "idle" ? 26 : 28 }}
        transition={morph}
        onPointerDown={(e) => mode === "idle" && e.preventDefault()}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {mode === "idle" && (
            <motion.div key="idle" className="isl-row" {...blurSwap} transition={snappy}>
              <button className="isl-el" onClick={() => setMode("elements")} title={post ? "Tipo de bloco" : "Tipo de elemento (Tab)"}>
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span
                    key={curKey}
                    className="isl-el-inner"
                    initial={{ opacity: 0, y: 10, filter: "blur(4px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -10, filter: "blur(4px)" }}
                    transition={snappy}
                  >
                    {post ? BI && <BI size={16} /> : <ElIcon t={el} />}
                    {post ? BLOCK_LABEL[block] : EL_LABEL[el]}
                  </motion.span>
                </AnimatePresence>
              </button>

              <span className="isl-sep" />

              <div className="isl-fmt">
                {post && (
                  <button className="isl-tool plus" onClick={triggerSlash} title="Inserir bloco (/)">
                    <Plus size={15} />
                  </button>
                )}
                <button className={`isl-tool b ${marks.includes("strong") ? "on" : ""}`} onClick={() => runMark("strong")} title={`Negrito (${MOD}+B)`}>
                  B
                </button>
                <button className={`isl-tool i ${marks.includes("em") ? "on" : ""}`} onClick={() => runMark("em")} title={`Itálico (${MOD}+I)`}>
                  I
                </button>
                <button className={`isl-tool u ${marks.includes("underline") ? "on" : ""}`} onClick={() => runMark("underline")} title={`Sublinhado (${MOD}+U)`}>
                  U
                </button>
                {post && (
                  <button
                    className={`isl-tool ${link ? "on" : ""}`}
                    onClick={() => viewRef.current && void promptLink(viewRef.current)}
                    title={`Link (${MOD}+K)`}
                  >
                    <LinkIcon size={14} />
                  </button>
                )}
              </div>

              <span className="isl-sep" />

              {post ? (
                <span className="isl-stat" title={`${minutes} min de leitura`}>
                  <Ticker value={pWords} /> <span className="dim">palavras · {minutes}m</span>
                </span>
              ) : (
                <span className="isl-stat" title={`${sWords.toLocaleString("pt-BR")} palavras · ~${pages} min de tela`}>
                  <Ticker value={pages} /> <span className="dim">{pages === 1 ? "pág." : "págs."} · ~{pages}m</span>
                </span>
              )}

              <span className="isl-sep" />

              <button className={`isl-ai ai-${aiState}`} onClick={() => setMode("ai")} title={`IA local (${MOD}+J)`}>
                <Sparkles size={18} />
                <span className="isl-ai-dot" />
              </button>
            </motion.div>
          )}
          {mode === "elements" && (
            <motion.div key="els" className="isl-els" {...blurSwap} transition={snappy}>
              {post
                ? BLOCKS.map((b, i) => {
                    const I = BLOCK_ICON[b.id];
                    return (
                      <motion.button
                        key={b.id}
                        className={`isl-opt ${b.id === block ? "on" : ""}`}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ ...snappy, delay: 0.025 * i }}
                        onPointerDown={(ev) => ev.preventDefault()}
                        onClick={() => {
                          if (viewRef.current) setBlock(viewRef.current, b.id);
                          setMode("idle");
                        }}
                      >
                        {b.id === block && <motion.span layoutId="isl-opt-bg" className="isl-opt-bg" transition={snappy} />}
                        {I && <I size={16} />}
                        <span className="isl-opt-label">{b.label}</span>
                      </motion.button>
                    );
                  })
                : ELEMENTS.map((e, i) => (
                    <motion.button
                      key={e.id}
                      className={`isl-opt ${e.id === el ? "on" : ""}`}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ ...snappy, delay: 0.03 * i }}
                      onPointerDown={(ev) => ev.preventDefault()}
                      onClick={() => {
                        setType(e.id);
                        setMode("idle");
                      }}
                    >
                      {e.id === el && <motion.span layoutId="isl-opt-bg" className="isl-opt-bg" transition={snappy} />}
                      <ElIcon t={e.id} />
                      <span className="isl-opt-label">{e.label}</span>
                      <kbd>
                        {MOD} {e.key}
                      </kbd>
                    </motion.button>
                  ))}
              <div className="isl-hint">
                {post ? (
                  <>
                    <kbd>/</kbd> insere blocos · <kbd>{MOD} K</kbd> link
                  </>
                ) : (
                  <>
                    <kbd>Tab</kbd> alterna · <kbd>Enter</kbd> segue o fluxo
                  </>
                )}
              </div>
            </motion.div>
          )}
          {mode === "ai" && (
            <motion.div key="ai" className="isl-ai-panel" {...blurSwap} transition={snappy}>
              <AIPanel title={title} kind={kind} onTitle={onTitle} />
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
