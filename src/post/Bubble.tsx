import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { viewRef } from "../editor/bus";
import { useStore } from "../lib/store";
import { blurSwap, morph, snappy } from "../lib/motion";
import { setBlock, setLink } from "./commands";
import { postSchema as s, type BlockId } from "./schema";
import { pst } from "./store";
import { toggleMark } from "prosemirror-commands";
import { LinkIcon, Check } from "../ui/I";

const MARKS = [
  { id: "strong", label: "B", title: "Negrito (Ctrl+B)", cls: "b" },
  { id: "em", label: "I", title: "Itálico (Ctrl+I)", cls: "i" },
  { id: "underline", label: "U", title: "Sublinhado (Ctrl+U)", cls: "u" },
  { id: "strike", label: "S", title: "Tachado (Ctrl+Shift+X)", cls: "s" },
  { id: "code", label: "</>", title: "Código (Ctrl+E)", cls: "c" },
] as const;
const QUICK: { id: BlockId; label: string }[] = [
  { id: "h2", label: "H1" },
  { id: "h3", label: "H2" },
  { id: "blockquote", label: "❝" },
];

const keep = (e: React.MouseEvent | React.PointerEvent) => e.preventDefault();

/** The selection toolbar: appears over the selection, morphs into a link field. */
export default function Bubble() {
  const rect = useStore(pst, (x) => x.rect);
  const marks = useStore(pst, (x) => x.marks);
  const block = useStore(pst, (x) => x.block);
  const link = useStore(pst, (x) => x.link);
  const focused = useStore(pst, (x) => x.focused);
  const [linking, setLinking] = useState(false);
  const [href, setHref] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const show = !!rect && (focused || linking);

  useEffect(() => {
    if (!rect) setLinking(false);
  }, [rect]);
  useEffect(() => {
    if (linking) setTimeout(() => input.current?.focus(), 40);
  }, [linking]);

  if (!rect && !show) return <AnimatePresence />;
  const center = rect ? (rect.left + rect.right) / 2 : 0;
  const top = rect ? Math.max(70, rect.top - 52) : 0;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="bubble-wrap"
          style={{ left: Math.min(Math.max(center, 170), window.innerWidth - 170), top }}
          initial={{ opacity: 0, scale: 0.9, filter: "blur(6px)", y: 6 }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)", y: 0 }}
          exit={{ opacity: 0, scale: 0.94, filter: "blur(4px)", transition: { duration: 0.12 } }}
          transition={{ type: "spring", bounce: 0.25, duration: 0.4 }}
        >
          <motion.div layout className="bubble" style={{ borderRadius: 16 }} transition={morph}>
            <AnimatePresence mode="popLayout" initial={false}>
              {!linking ? (
                <motion.div key="tools" className="bub-row" {...blurSwap} transition={snappy}>
                  {MARKS.map((m) => (
                    <button
                      key={m.id}
                      title={m.title}
                      className={`bub ${m.cls} ${marks.includes(m.id) ? "on" : ""}`}
                      onMouseDown={keep}
                      onClick={() => {
                        const v = viewRef.current;
                        if (v) toggleMark(s.marks[m.id])(v.state, v.dispatch);
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                  <button
                    className={`bub ${link ? "on" : ""}`}
                    title="Link (Ctrl+K)"
                    onMouseDown={keep}
                    onClick={() => {
                      setHref(link || "");
                      setLinking(true);
                    }}
                  >
                    <LinkIcon size={16} />
                  </button>
                  <span className="bub-sep" />
                  {QUICK.map((q) => (
                    <button key={q.id} className={`bub ${block === q.id ? "on" : ""}`} onMouseDown={keep} onClick={() => viewRef.current && setBlock(viewRef.current, q.id)}>
                      {q.label}
                    </button>
                  ))}
                </motion.div>
              ) : (
                <motion.form
                  key="link"
                  className="bub-link"
                  {...blurSwap}
                  transition={snappy}
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (viewRef.current) setLink(viewRef.current, href.trim() || null);
                    setLinking(false);
                  }}
                >
                  <LinkIcon size={16} />
                  <input
                    ref={input}
                    value={href}
                    placeholder="Cole ou digite um link"
                    onChange={(e) => setHref(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setLinking(false);
                        viewRef.current?.focus();
                      }
                    }}
                    onBlur={() => setTimeout(() => setLinking(false), 150)}
                  />
                  <button type="submit" className="bub on" onMouseDown={keep} aria-label="Aplicar">
                    <Check size={16} />
                  </button>
                </motion.form>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
