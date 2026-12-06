import { AnimatePresence, motion } from "motion/react";
import { viewRef } from "../editor/bus";
import { useStore } from "../lib/store";
import { snappy } from "../lib/motion";
import { runSlash } from "./slash";
import { pst } from "./store";
import { Code, Divider, H1, H2, H3, ImageIcon, ListBullet, ListNumber, Lock, Note, Paragraph, Pointer, Quote, QuoteBig, Video } from "../ui/I";

export const BLOCK_ICON: Record<string, (p: { size?: number }) => React.ReactNode> = {
  paragraph: Paragraph,
  h2: H1,
  h3: H2,
  h4: H3,
  bullet_list: ListBullet,
  ordered_list: ListNumber,
  blockquote: Quote,
  pullquote: QuoteBig,
  image: ImageIcon,
  embed: Video,
  button: Pointer,
  footnote: Note,
  hr: Divider,
  paywall: Lock,
  code_block: Code,
};

export default function SlashMenu() {
  const slash = useStore(pst, (x) => x.slash);
  const caret = useStore(pst, (x) => x.caret);
  const show = !!(slash && caret);
  const flipUp = caret ? caret.bottom + 380 > window.innerHeight - 90 : false;
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="ac slash"
          style={{
            left: Math.min(caret!.left - 14, window.innerWidth - 300),
            top: flipUp ? undefined : caret!.bottom + 8,
            bottom: flipUp ? window.innerHeight - caret!.top + 8 : undefined,
            transformOrigin: flipUp ? "14px 100%" : "14px 0",
          }}
          initial={{ opacity: 0, scale: 0.92, filter: "blur(6px)", y: flipUp ? 6 : -6 }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)", y: 0 }}
          exit={{ opacity: 0, scale: 0.96, filter: "blur(4px)", transition: { duration: 0.12 } }}
          transition={{ type: "spring", bounce: 0.2, duration: 0.38 }}
        >
          <div className="ac-head">{slash!.query ? `Blocos · “${slash!.query}”` : "Inserir bloco"}</div>
          {slash!.items.map((it, i) => {
            const I = BLOCK_ICON[it.id];
            return (
              <motion.button
                layout="position"
                key={it.id}
                className={`ac-item slash-item ${i === slash!.index ? "on" : ""}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  if (viewRef.current) runSlash(viewRef.current, i);
                }}
                transition={snappy}
              >
                {i === slash!.index && <motion.span layoutId="slash-hl" className="ac-hl" transition={{ type: "spring", bounce: 0.15, duration: 0.3 }} />}
                <span className="slash-ic">{I && <I size={17} />}</span>
                <span className="slash-txt">
                  <span className="slash-l">{it.label}</span>
                  <span className="slash-h">{it.hint}</span>
                </span>
              </motion.button>
            );
          })}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
