import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Cpu, Lightbulb, Repeat, Server, Sparkles, Wand } from "./I";
import { TextSelection } from "prosemirror-state";
import { ai, forgetModel, isMobile, modelId, setEnabled, useOllama, useWebModel, WEB_MODELS } from "../ai/engine";
import { ideas, postIdeas, type IdeaMode } from "../ai/prompts";
import { postSchema } from "../post/schema";
import type { Kind } from "../lib/docs";
import { viewRef } from "../editor/bus";
import type { Line } from "../editor/fountain";
import { schema } from "../editor/schema";
import { useStore } from "../lib/store";
import { blurSwap, snappy } from "../lib/motion";
import Ticker from "./Ticker";

function insertLines(lines: Line[], replace: boolean) {
  const view = viewRef.current;
  if (!view || !lines.length) return;
  const { $from } = view.state.selection;
  const nodes = lines.map((l) => schema.node("line", { t: l.t }, l.text ? schema.text(l.text) : undefined));
  let tr = view.state.tr;
  const curEmpty = $from.parent.content.size === 0;
  if (replace || curEmpty) tr = tr.replaceWith($from.before(), $from.after(), nodes);
  else tr = tr.insert($from.after(), nodes);
  const endNode = (replace || curEmpty ? $from.before() : $from.after()) + nodes.reduce((a, n) => a + n.nodeSize, 0);
  tr.setSelection(TextSelection.create(tr.doc, endNode - 1));
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

function insertParagraphs(texts: string[], replace: boolean) {
  const view = viewRef.current;
  if (!view || !texts.length) return;
  const { $from } = view.state.selection;
  let tr = view.state.tr;
  if (replace && $from.parent.isTextblock) {
    tr = tr.insertText(texts[0], $from.start(), $from.end());
    tr.setSelection(TextSelection.create(tr.doc, $from.start() + texts[0].length));
  } else {
    const nodes = texts.map((t) => postSchema.node("paragraph", null, t ? postSchema.text(t) : undefined));
    const empty = $from.parent.isTextblock && !$from.parent.content.size && $from.depth === 1;
    const at = empty ? $from.before(1) : $from.after(1);
    tr = empty ? tr.replaceWith($from.before(1), $from.after(1), nodes) : tr.insert(at, nodes);
    const end = at + nodes.reduce((a, n) => a + n.nodeSize, 0);
    tr.setSelection(TextSelection.create(tr.doc, end - 1));
  }
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

function Ring({ p }: { p: number }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <svg width="56" height="56" viewBox="0 0 56 56" className="ring">
      <circle cx="28" cy="28" r={r} className="ring-bg" />
      <motion.circle cx="28" cy="28" r={r} className="ring-fg" strokeDasharray={c} animate={{ strokeDashoffset: c * (1 - p) }} transition={snappy} />
    </svg>
  );
}

export default function AIPanel({ title, kind = "script", onTitle }: { title: string; kind?: Kind; onTitle?: (t: string) => void }) {
  const post = kind === "post";
  const s = useStore(ai, (x) => x);
  const [mode, setMode] = useState<IdeaMode | null>(null);
  const [results, setResults] = useState<Line[][] | null>(null);
  const [loading, setLoading] = useState(false);

  async function run(m: IdeaMode) {
    const view = viewRef.current;
    if (!view) return;
    setMode(m);
    setResults(null);
    setLoading(true);
    const out = post
      ? await postIdeas(view.state, title, m).then((r) => r && r.map((t) => [{ t: "action" as const, text: t }])).catch(() => null)
      : await ideas(view.state, title, m).catch(() => null);
    setLoading(false);
    setResults(out && out.length ? out : []);
  }

  const mobile = isMobile();
  const rec = mobile ? "Qwen3.5-0.8B" : "Qwen3.5-4B";

  if (s.status === "downloading" || s.status === "loading") {
    return (
      <motion.div className="ai-progress" {...blurSwap}>
        <div className="ring-wrap">
          <Ring p={s.progress} />
          <span className="ring-num">
            <Ticker value={Math.round(s.progress * 100)} />
            <small>%</small>
          </span>
        </div>
        <div>
          <div className="ai-h">{s.message || "Carregando…"}</div>
          <div className="ai-sub">{s.status === "downloading" ? "Só na primeira vez. Depois funciona offline." : "Quase lá."}</div>
        </div>
      </motion.div>
    );
  }

  if (s.status !== "ready") {
    return (
      <motion.div className="ai-setup" {...blurSwap}>
        <div className="ai-head">
          <span className="ai-badge">
            <Sparkles size={14} />
          </span>
          <div>
            <div className="ai-h">IA local</div>
            <div className="ai-sub">Roda inteira no seu aparelho. Nada do seu roteiro sai daqui.</div>
          </div>
        </div>
        {s.status === "error" && <div className="ai-error">Não deu pra carregar: {s.message.slice(0, 140)}</div>}
        {s.ollamaModels.length > 0 && (
          <>
            <div className="ai-group">Ollama no seu PC</div>
            {s.ollamaModels.slice(0, 4).map((m, i) => (
              <button key={m} className="ai-opt" onPointerDown={(e) => e.preventDefault()} onClick={() => useOllama(m)}>
                <Server size={16} />
                <span className="ai-opt-name">{m}</span>
                {i === 0 && <span className="pill">Recomendado</span>}
              </button>
            ))}
          </>
        )}
        {s.webgpu ? (
          <>
            <div className="ai-group">No navegador (WebGPU)</div>
            {WEB_MODELS.filter((m) => !mobile || m.base !== "Qwen3.5-9B").map((m) => (
              <button key={m.base} className="ai-opt" onPointerDown={(e) => e.preventDefault()} onClick={() => useWebModel(modelId(m.base, s.f16))}>
                <Cpu size={16} />
                <span className="ai-opt-name">
                  {m.name} <em>{m.tag}</em>
                  <small>
                    {m.size} · {m.note}
                  </small>
                </span>
                {m.base === rec && !s.ollamaModels.length && <span className="pill">Recomendado</span>}
              </button>
            ))}
          </>
        ) : (
          <div className="ai-error">
            Este navegador não tem WebGPU. Use o Chrome/Edge atualizado, o app do Windows, ou instale o <b>Ollama</b> no PC.
          </div>
        )}
      </motion.div>
    );
  }

  return (
    <motion.div className="ai-ready" {...blurSwap}>
      <div className="ai-actions">
        {(
          [
            ["continue", "Continuar", Wand],
            ["rewrite", "Reescrever", Repeat],
            ["ideas", post ? "Títulos" : "Ideias", Lightbulb],
          ] as const
        ).map(([m, label, I]) => (
          <button key={m} className={`ai-act ${mode === m ? "on" : ""}`} onPointerDown={(e) => e.preventDefault()} onClick={() => run(m)} disabled={loading}>
            {mode === m && <motion.span layoutId="ai-act-bg" className="ai-act-bg" transition={snappy} />}
            <I size={15} />
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="ai-results">
        <AnimatePresence mode="popLayout" initial={false}>
          {loading && (
            <motion.div key="loading" className="ai-thinking" {...blurSwap}>
              <span className="shimmer">Pensando no próximo beat…</span>
            </motion.div>
          )}
          {!loading &&
            results?.map((block, i) => (
              <motion.button
                key={`${mode}-${i}-${block.length}`}
                className="ai-card"
                initial={{ opacity: 0, y: 10, filter: "blur(8px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, filter: "blur(8px)" }}
                transition={{ ...snappy, delay: i * 0.06 }}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (!post) insertLines(block, mode === "rewrite");
                  else if (mode === "ideas") onTitle?.(block[0].text);
                  else insertParagraphs(block.map((l) => l.text), mode === "rewrite");
                }}
              >
                {block.map((l, j) => (
                  <p key={j} className={post ? (mode === "ideas" ? "mini-title" : "mini-prose") : `mini mini-${l.t}`}>
                    {l.text}
                  </p>
                ))}
              </motion.button>
            ))}
          {!loading && results && results.length === 0 && (
            <motion.div key="empty" className="ai-sub center" {...blurSwap}>
              A IA não voltou com nada útil. Tenta de novo?
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div className="ai-foot">
        <label className="switch" onPointerDown={(e) => e.preventDefault()}>
          <input type="checkbox" checked={s.enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <span className="switch-track">
            <motion.span className="switch-thumb" layout transition={snappy} />
          </span>
          Sugestões enquanto escreve
        </label>
        <button className="link" onPointerDown={(e) => e.preventDefault()} onClick={() => forgetModel()} title="Trocar modelo">
          {s.config?.model.replace(/-q4f(16|32)_1-MLC$/, "").replace("Qwen3.5-", "Qwen 3.5 · ")} · trocar
        </button>
      </div>
    </motion.div>
  );
}
