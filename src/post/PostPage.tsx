import { useLayoutEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Node as PMNode } from "prosemirror-model";
import PostEditor from "./PostEditor";
import { fileToDataURL } from "./commands";
import { viewRef } from "../editor/bus";
import { ImageIcon, X } from "../ui/I";
import { snappy } from "../lib/motion";
import { pst } from "./store";
import { useStore } from "../lib/store";

type Meta = { title: string; subtitle: string; cover: string };
type Props = {
  doc: PMNode;
  docKey: string;
  meta: Meta;
  setMeta: (p: Partial<Meta>) => void;
  getMeta: () => Meta;
  onChange: (d: PMNode) => void;
};

function AutoText({ value, onChange, className, placeholder, onEnter }: { value: string; onChange: (v: string) => void; className: string; placeholder: string; onEnter: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const t = ref.current;
    if (!t) return;
    t.style.height = "0px";
    t.style.height = t.scrollHeight + "px";
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      className={className}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onEnter();
        }
      }}
    />
  );
}

export default function PostPage({ doc, docKey, meta, setMeta, getMeta, onChange }: Props) {
  const sub = useRef<HTMLDivElement>(null);
  const words = useStore(pst, (s) => s.words);
  const minutes = useStore(pst, (s) => s.minutes);
  const date = new Date().toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });

  async function pickCover() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (f) setMeta({ cover: await fileToDataURL(f, 2000) });
    };
    input.click();
  }

  return (
    <div className="post">
      <AnimatePresence initial={false}>
        {meta.cover ? (
          <motion.div key="cover" className="post-cover" initial={{ opacity: 0, scale: 0.97, filter: "blur(10px)" }} animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }} exit={{ opacity: 0, scale: 0.97, filter: "blur(10px)" }} transition={snappy}>
            <img src={meta.cover} alt="" />
            <button className="post-cover-x" onClick={() => setMeta({ cover: "" })} aria-label="Remover capa">
              <X size={16} />
            </button>
          </motion.div>
        ) : (
          <motion.button key="add" className="post-add-cover" onClick={pickCover} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <ImageIcon size={16} /> Adicionar capa
          </motion.button>
        )}
      </AnimatePresence>
      <AutoText className="post-title" value={meta.title} placeholder="Título" onChange={(title) => setMeta({ title })} onEnter={() => sub.current?.querySelector("textarea")?.focus()} />
      <div ref={sub}>
        <AutoText className="post-sub" value={meta.subtitle} placeholder="Adicione um subtítulo…" onChange={(subtitle) => setMeta({ subtitle })} onEnter={() => viewRef.current?.focus()} />
      </div>
      <div className="post-byline">
        <span>{date}</span>
        <span className="dot">·</span>
        <span>{minutes} min de leitura</span>
        <span className="dot">·</span>
        <span>{words.toLocaleString("pt-BR")} palavras</span>
      </div>
      <PostEditor doc={doc} docKey={docKey} getMeta={getMeta} onChange={onChange} />
    </div>
  );
}
