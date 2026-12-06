import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { DocMeta, Kind } from "../lib/docs";
import { previewDoc } from "../lib/docs";
import { morph, snappy } from "../lib/motion";
import { ago, DriveBox } from "./DocsMenu";
import { Clapperboard, Drive, Plus, Quill, Search, Trash, Upload, X } from "./I";

type Props = {
  docs: DocMeta[];
  onOpen: (id: string) => void;
  onNew: (k: Kind) => void;
  onImport: () => void;
  onDelete: (id: string) => void;
};

type Filter = "all" | Kind;
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Todos" },
  { id: "script", label: "Roteiros" },
  { id: "post", label: "Textos" },
];

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Boa madrugada" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** A miniature of the document's first page. */
function Mini({ id, kind }: { id: string; kind: Kind }) {
  const p = useMemo(() => previewDoc(id), [id]);
  if (!p) return null;
  if (kind === "post")
    return (
      <div className="mini-post">
        {p.cover && <img className="mini-cover" src={p.cover} alt="" />}
        {p.subtitle && <p className="mp-sub">{p.subtitle}</p>}
        {p.lines.slice(0, p.cover ? 3 : 6).map((l, i) => (
          <p key={i} className={`mp mp-${l.t}`}>
            {l.text}
          </p>
        ))}
      </div>
    );
  return (
    <div className="mini-script">
      {p.lines.map((l, i) => (
        <p key={i} className={`ms ms-${l.t}`}>
          {l.text}
        </p>
      ))}
    </div>
  );
}

function DocCard({ d, i, onOpen, onDelete }: { d: DocMeta; i: number; onOpen: () => void; onDelete: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <motion.div
      layout
      className={`dcard dcard-${d.kind}`}
      initial={{ opacity: 0, y: 16, filter: "blur(8px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      exit={{ opacity: 0, scale: 0.92, filter: "blur(8px)" }}
      transition={{ ...morph, delay: Math.min(i * 0.035, 0.3) }}
    >
      <button className="dcard-hit" onClick={onOpen} aria-label={`Abrir ${d.title || "sem título"}`}>
        <div className="dcard-sheet-wrap">
          <motion.div layoutId={`sheet-${d.id}`} className="dcard-sheet" transition={morph} />
          <div className="dcard-mini">
            <Mini id={d.id} kind={d.kind} />
          </div>
        </div>
        <div className="dcard-info">
          <span className="dcard-kind">{d.kind === "post" ? <Quill size={14} /> : <Clapperboard size={14} />}</span>
          <span className="dcard-txt">
            <span className="dcard-t">{d.title || (d.kind === "post" ? "Texto sem título" : "Sem título")}</span>
            <span className="dcard-m">
              {d.kind === "post" ? "Texto" : `${d.pages} ${d.pages === 1 ? "pág." : "págs."}`} · {ago(d.updated)}
              {d.driveId && (
                <span className="dcard-drive" title="No Google Drive">
                  <Drive size={12} />
                </span>
              )}
            </span>
          </span>
        </div>
      </button>
      <motion.button
        layout
        transition={snappy}
        className={`dcard-del ${armed ? "armed" : ""}`}
        onClick={() => (armed ? onDelete() : setArmed(true))}
        onBlur={() => setArmed(false)}
        // touch fires pointerleave right after every tap; only a real mouse leaving disarms
        onPointerLeave={(e) => e.pointerType === "mouse" && setArmed(false)}
        aria-label="Apagar"
      >
        <Trash size={15} />
        <AnimatePresence initial={false}>
          {armed && (
            <motion.span initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: "auto" }} exit={{ opacity: 0, width: 0 }} transition={snappy}>
              Apagar?
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
    </motion.div>
  );
}

export default function Home({ docs, onOpen, onNew, onImport, onDelete }: Props) {
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const list = docs.filter((d) => (filter === "all" || d.kind === filter) && (!q || norm(d.title).includes(norm(q))));
  const counts = { all: docs.length, script: docs.filter((d) => d.kind === "script").length, post: docs.filter((d) => d.kind === "post").length };

  return (
    <motion.div className="home" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.18 } }}>
      <motion.header className="home-hero" initial={{ opacity: 0, y: 14, filter: "blur(10px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={morph}>
        <p className="home-hi">{greeting()}.</p>
        <h1>O que vamos escrever hoje?</h1>
      </motion.header>

      <div className="modes">
        {(
          [
            ["script", "Roteiro", "Cinema, série, curta. Formatação de mercado e autocomplete de cenas."],
            ["post", "Texto", "Newsletter, blog, ensaio. No estilo Substack, com tudo que precisa."],
          ] as const
        ).map(([k, label, desc], i) => (
          <motion.button
            key={k}
            className={`mode mode-${k}`}
            onClick={() => onNew(k)}
            initial={{ opacity: 0, y: 20, filter: "blur(10px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{ ...morph, delay: 0.06 + i * 0.07 }}
            whileHover={{ y: -4 }}
            whileTap={{ scale: 0.97 }}
          >
            <div className="mode-art" aria-hidden>
              {k === "script" ? (
                <div className="art-sheet art-script">
                  <p className="a-scene">INT. QUARTO DE HOTEL - NOITE</p>
                  <p>A chuva bate na janela. ANA conta o dinheiro pela terceira vez.</p>
                  <p className="a-char">ANA</p>
                  <p className="a-dlg">Falta exatamente o que ele disse que faltaria.</p>
                </div>
              ) : (
                <div className="art-sheet art-post">
                  <p className="a-title">Sobre começar de novo</p>
                  <p className="a-sub">Notas de uma semana sem plano</p>
                  <p>Toda segunda-feira promete alguma coisa. Esta prometeu menos, e cumpriu mais.</p>
                </div>
              )}
            </div>
            <div className="mode-body">
              <span className="mode-ic">{k === "script" ? <Clapperboard size={20} /> : <Quill size={20} />}</span>
              <span className="mode-txt">
                <span className="mode-t">
                  Novo {label.toLowerCase()} <Plus size={16} />
                </span>
                <span className="mode-d">{desc}</span>
              </span>
            </div>
          </motion.button>
        ))}
      </div>

      <motion.div className="home-tools" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...morph, delay: 0.2 }}>
        <button className="btn" onClick={onImport} title="Fountain, Final Draft, Markdown ou HTML">
          <Upload size={16} /> Importar arquivo
        </button>
        <DriveBox />
      </motion.div>

      <div className="lib-head">
        <h2>Seus textos</h2>
        <div className="seg" role="tablist">
          {FILTERS.map((f) => (
            <button key={f.id} role="tab" aria-selected={filter === f.id} className={`seg-b ${filter === f.id ? "on" : ""}`} onClick={() => setFilter(f.id)}>
              {filter === f.id && <motion.span layoutId="seg-pill" className="seg-pill" transition={snappy} />}
              <span>
                {f.label} <em>{counts[f.id]}</em>
              </span>
            </button>
          ))}
        </div>
        <label className="lib-search">
          <Search size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar" aria-label="Buscar" />
          <AnimatePresence>
            {q && (
              <motion.button initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} onClick={() => setQ("")} aria-label="Limpar">
                <X size={14} />
              </motion.button>
            )}
          </AnimatePresence>
        </label>
      </div>

      <motion.div layout className="lib">
        <AnimatePresence mode="popLayout">
          {list.map((d, i) => (
            <DocCard key={d.id} d={d} i={i} onOpen={() => onOpen(d.id)} onDelete={() => onDelete(d.id)} />
          ))}
        </AnimatePresence>
        {!list.length && (
          <motion.p className="lib-empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {q ? `Nada com “${q}”.` : filter === "post" ? "Nenhum texto ainda." : filter === "script" ? "Nenhum roteiro ainda." : "Nada por aqui ainda."}
          </motion.p>
        )}
      </motion.div>
    </motion.div>
  );
}
