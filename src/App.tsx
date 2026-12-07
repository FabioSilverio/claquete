import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Back, CloudDone, CloudOff, CloudUp, ListOrdered, Maximize, Minimize, Minus, Moon, PanelLeft, Plus, Refresh, Share, Sun, SunMoon, X } from "./ui/I";
import Home from "./ui/Home";
import { update } from "./lib/update";
import { DOMParser as PMDOMParser, type Node as PMNode } from "prosemirror-model";
import Editor from "./editor/Editor";
import { ed, stats, viewRef } from "./editor/bus";
import { linesToDoc, toFountain } from "./editor/fountain";
import { adoptDoc, createDoc, currentId, deleteDoc, getMeta, listDocs, loadDoc, saveDoc, setCurrent, type DocData, type Kind } from "./lib/docs";
import { download, exportFDX, exportFountain, exportPDF, pickFile, bridge, slug } from "./lib/files";
import { createStore, useStore } from "./lib/store";
import { blurSwap, morph, snappy, useCompact, useKeyboardInset, useMedia, useTouch } from "./lib/motion";
import { apply, getPref, switchTheme, type ThemePref } from "./lib/theme";
import { patchPrefs, prefs, setZoom, stepZoom, ZOOM_MAX, ZOOM_MIN } from "./lib/prefs";
import { init as initAI } from "./ai/engine";
import { clientId, connect, drive, loadGIS, saveAsGoogleDoc, saveFile, scheduleUpload, syncAll, trashRemote } from "./lib/drive";
import Island from "./ui/Island";
import ACPopover from "./ui/ACPopover";
import MobileBar from "./ui/MobileBar";
import Sheet from "./ui/Sheet";
import Scenes, { PostOutline } from "./ui/Scenes";
import ExportMenu, { type ExportKind } from "./ui/DocsMenu";
import AppearanceMenu from "./ui/AppearanceMenu";
import AIPanel from "./ui/AIPanel";
import AskDialog from "./ui/Ask";
import { Logo } from "./ui/icons";
import PostPage from "./post/PostPage";
import Bubble from "./post/Bubble";
import SlashMenu from "./post/SlashMenu";
import { postSchema } from "./post/schema";
import { postStats } from "./post/commands";
import { pst } from "./post/store";
import { copyRich, toHTML, toMarkdown } from "./post/export";

type SheetKind = "scenes" | "export" | "ai" | "appearance" | null;
type PopKind = "export" | "appearance" | null;
type Meta = { title: string; subtitle: string; cover: string };

const toasts = createStore({ msg: "", n: 0 });
export const toast = (msg: string) => toasts.set({ msg, n: toasts.get().n + 1 });

function Toast() {
  const { msg, n } = useStore(toasts, (s) => s);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => toasts.set({ msg: "" }), 2600);
    return () => clearTimeout(t);
  }, [n, msg]);
  return (
    <div className="toast-wrap">
      <AnimatePresence>
        {msg && (
          <motion.div key={n} className="toast" initial={{ opacity: 0, y: -14, scale: 0.9, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }} exit={{ opacity: 0, y: -8, scale: 0.96, filter: "blur(6px)" }} transition={morph}>
            {msg}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function boot(): { id: string; data: DocData } {
  const id = currentId();
  return { id, data: loadDoc(id) ?? { kind: "script", title: "", subtitle: "", cover: "", doc: linesToDoc([]) } };
}

function UpdateChip({ beforeApply }: { beforeApply: () => void }) {
  const u = useStore(update, (s) => s);
  return (
    <AnimatePresence>
      {u.ready && (
        <motion.button
          className="update-chip"
          initial={{ opacity: 0, scale: 0.6, filter: "blur(6px)" }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          exit={{ opacity: 0, scale: 0.8 }}
          transition={morph}
          onClick={() => {
            beforeApply();
            u.apply();
          }}
          title={u.version ? `Versão ${u.version} pronta` : "Nova versão pronta"}
        >
          <Refresh size={15} /> Atualizar
        </motion.button>
      )}
    </AnimatePresence>
  );
}

function DriveBadge({ onClick }: { onClick: () => void }) {
  const st = useStore(drive, (s) => s.status);
  if (st === "off" || !clientId()) return null;
  const I = st === "syncing" || st === "connecting" ? CloudUp : st === "on" ? CloudDone : CloudOff;
  const label = st === "on" ? "Salvo no Drive" : st === "syncing" ? "Enviando ao Drive…" : "Drive desconectado";
  return (
    <button className={`icon-btn drive-badge db-${st}`} onClick={onClick} title={label} aria-label={label}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={st} style={{ display: "grid" }} {...blurSwap} transition={snappy}>
          <I size={18} />
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

export default function App() {
  const [cur, setCur] = useState(boot);
  const [view, setView] = useState<"home" | "editor">("home");
  const viewMode = useRef(view);
  viewMode.current = view;
  const dirty = useRef(false);
  const [rev, setRev] = useState(0);
  const kind: Kind = cur.data.kind;
  const [meta, setMetaState] = useState<Meta>({ title: cur.data.title, subtitle: cur.data.subtitle, cover: cur.data.cover });
  const [docs, setDocs] = useState(listDocs);
  const [pref, setPref] = useState<ThemePref>(getPref);
  const p = useStore(prefs, (s) => s);
  const wide = useMedia("(min-width: 1180px)");
  const compact = useCompact();
  const touch = useTouch();
  const [rail, setRail] = useState(wide);
  const [pop, setPop] = useState<PopKind>(null);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [aiPulse, setAiPulse] = useState(0);
  const saved = useStore(ed, (s) => s.saved);
  const scriptPages = useStore(ed, (s) => s.pages);
  const kb = useKeyboardInset();
  const themeBtn = useRef<HTMLButtonElement>(null);
  const authorRef = useRef<HTMLInputElement>(null);
  const docRef = useRef<PMNode>(cur.data.doc);
  const metaRef = useRef(meta);
  metaRef.current = meta;
  const idRef = useRef(cur.id);
  idRef.current = cur.id;
  const kindRef = useRef(kind);
  kindRef.current = kind;
  const saveTimer = useRef(0);

  const flush = useCallback(() => {
    clearTimeout(saveTimer.current);
    if (!dirty.current) return;
    dirty.current = false;
    const d = docRef.current;
    const pages = kindRef.current === "post" ? Math.max(1, Math.ceil(postStats(d).words / 500)) : stats(d).pages;
    saveDoc(idRef.current, { kind: kindRef.current, ...metaRef.current, doc: d }, pages);
    setDocs(listDocs());
    ed.set({ saved: true });
    scheduleUpload(idRef.current);
  }, []);

  const persist = useCallback(() => {
    clearTimeout(saveTimer.current);
    dirty.current = true;
    ed.set({ saved: false });
    saveTimer.current = window.setTimeout(flush, 450);
  }, [flush]);

  const setMeta = useCallback(
    (patch: Partial<Meta>) => {
      setMetaState((m) => {
        const next = { ...m, ...patch };
        metaRef.current = next;
        return next;
      });
      persist();
    },
    [persist],
  );

  const onChange = useCallback(
    (d: PMNode) => {
      docRef.current = d;
      persist();
    },
    [persist],
  );

  function load(id: string, data: DocData) {
    docRef.current = data.doc;
    setMetaState({ title: data.title, subtitle: data.subtitle, cover: data.cover });
    metaRef.current = { title: data.title, subtitle: data.subtitle, cover: data.cover };
    setCur({ id, data });
    setRev((r) => r + 1);
  }

  useEffect(() => {
    apply(pref);
    void initAI();
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const f = () => getPref() === "system" && apply("system");
    mq.addEventListener("change", f);
    if (drive.get().status === "on") void syncAll();
    if (clientId() && !bridge?.isElectron) void loadGIS().catch(() => {});
    // "error" = network hiccup with a saved session: keep retrying quietly
    const resync = () => ["on", "error"].includes(drive.get().status) && void syncAll();
    const every = setInterval(resync, 120_000);
    const onHide = () => (document.visibilityState === "hidden" ? flush() : resync());
    document.addEventListener("visibilitychange", onHide);
    return () => {
      mq.removeEventListener("change", f);
      clearInterval(every);
      document.removeEventListener("visibilitychange", onHide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Drive pulled newer copies: refresh the list, and reload the open doc if it changed elsewhere.
  useEffect(() => {
    let prevStatus = drive.get().status;
    const off = drive.subscribe(() => {
      const s = drive.get();
      if (s.status === "expired" && (prevStatus === "on" || prevStatus === "syncing")) toast("Sessão do Google expirou. Toque na nuvem para reconectar");
      prevStatus = s.status;
      setDocs(listDocs());
      if (s.remoteIds.includes(idRef.current) && s.remoteRev !== lastRev.current) {
        lastRev.current = s.remoteRev;
        const d = loadDoc(idRef.current);
        if (d) load(idRef.current, d);
        toast("Atualizado com a versão do Drive");
      }
    });
    return () => void off();
  }, []);
  const lastRev = useRef(0);

  useEffect(() => {
    if (kindRef.current === "script") setRail(wide);
  }, [wide]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (viewMode.current !== "editor") return;
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) {
        if (e.key === "Escape" && prefs.get().zen && !ed.get().ac && !ed.get().ghost && !pst.get().slash && !pst.get().ghost) {
          patchPrefs({ zen: false });
        }
        return;
      }
      const k = e.key.toLowerCase();
      if (k === "s") {
        e.preventDefault();
        flush();
        toast(drive.get().status === "on" ? "Salvo e enviado ao Drive" : "Salvo");
      } else if (k === "p") {
        e.preventDefault();
        void exportPDF(metaRef.current.title);
      } else if (k === "j") {
        e.preventDefault();
        if (matchMedia("(max-width: 760px)").matches) setSheet("ai");
        else setAiPulse((n) => n + 1);
      } else if (e.key === "=" || e.key === "+" || e.code === "Equal" || e.code === "NumpadAdd") {
        e.preventDefault();
        stepZoom(1);
      } else if (e.key === "-" || e.key === "_" || e.code === "Minus" || e.code === "NumpadSubtract") {
        e.preventDefault();
        stepZoom(-1);
      } else if (e.key === "0" || e.code === "Digit0" || e.code === "Numpad0") {
        e.preventDefault();
        setZoom(100);
        toast("Zoom 100%");
      } else if (e.key === "\\") {
        e.preventDefault();
        if (prefs.get().zen) patchPrefs({ zen: false });
        setRail((r) => !r);
      } else if (e.shiftKey && k === "f") {
        e.preventDefault();
        const next = !prefs.get().zen;
        patchPrefs({ zen: next });
        if (next) toast("Modo foco · Esc para sair");
      }
    };

    let wheelAcc = 0;
    const onWheel = (e: WheelEvent) => {
      if (viewMode.current !== "editor" || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      wheelAcc += e.deltaY;
      if (Math.abs(wheelAcc) >= 24) {
        const step = wheelAcc < 0 ? 5 : -5;
        wheelAcc = 0;
        setZoom(prefs.get().zoom + step);
      }
    };

    window.addEventListener("keydown", onKey);
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", onWheel);
    };
  }, [flush]);

  function open(nid: string) {
    close();
    window.scrollTo({ top: 0 });
    let nextKind = kind;
    if (nid !== cur.id) {
      flush();
      const d = loadDoc(nid);
      if (!d) return;
      nextKind = d.kind;
      setCurrent(nid);
      load(nid, d);
    }
    setRail(nextKind === "script" ? wide : false);
    setView("editor");
  }
  function goHome() {
    close();
    if (prefs.get().zen) patchPrefs({ zen: false });
    flush();
    setDocs(listDocs());
    setView("home");
    window.scrollTo({ top: 0 });
  }
  function close() {
    setPop(null);
    setSheet(null);
  }
  function newDoc(k: Kind) {
    const nid = createDoc(k, "");
    setDocs(listDocs());
    open(nid);
  }
  async function importDoc() {
    close();
    const picked = await pickFile();
    if (!picked) return;
    let nid: string;
    if (picked.kind === "script") nid = createDoc("script", picked.title, picked.lines);
    else {
      const host = document.createElement("div");
      host.innerHTML = picked.html;
      const doc = PMDOMParser.fromSchema(postSchema).parse(host);
      nid = adoptDoc({ kind: "post", title: picked.title, subtitle: "", cover: "", doc }, {}, Date.now());
    }
    setDocs(listDocs());
    open(nid);
    toast("Importado");
  }
  async function doExport(k: ExportKind) {
    const d = viewRef.current?.state.doc ?? docRef.current;
    const m = metaRef.current;
    close();
    try {
      if (k === "fountain") exportFountain(d, m.title, m.subtitle);
      else if (k === "fdx") exportFDX(d, m.title, m.subtitle);
      else if (k === "pdf") setTimeout(() => exportPDF(m.title), 250);
      else if (k === "html") download(`${slug(m.title)}.html`, toHTML(d, m, { full: true }), "text/html;charset=utf-8");
      else if (k === "md") download(`${slug(m.title)}.md`, toMarkdown(d, m), "text/markdown;charset=utf-8");
      else if (k === "copy") toast((await copyRich(d, m)) ? "Copiado! Cole no editor do Substack" : "Não deu pra copiar");
      else if (k === "gdoc") {
        toast("Criando Google Doc…");
        const link = await saveAsGoogleDoc(m.title, toHTML(d, m, { full: true }));
        toast("Google Doc criado na pasta Claquete");
        if (link) window.open(link, "_blank");
      } else if (k === "gfile") {
        await saveFile(`${slug(m.title)}.fountain`, toFountain(d, m.title, m.subtitle), "text/plain");
        toast(".fountain salvo na pasta Claquete do Drive");
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Algo deu errado");
    }
  }
  function remove(rid: string) {
    if (rid === cur.id) {
      dirty.current = false;
      clearTimeout(saveTimer.current);
    }
    const driveId = getMeta(rid)?.driveId;
    deleteDoc(rid);
    setDocs(listDocs());
    void trashRemote(driveId);
    toast(driveId ? "Apagado aqui e no Drive" : "Apagado");
  }

  const nextPref: ThemePref = pref === "system" ? (document.documentElement.dataset.theme === "dark" ? "light" : "dark") : pref === "dark" ? "light" : "system";
  const ThemeIcon = pref === "system" ? SunMoon : pref === "dark" ? Moon : Sun;
  const exportMenu = <ExportMenu kind={kind} onExport={doExport} />;
  const post = kind === "post";
  const docKey = `${cur.id}:${rev}`;
  const openExport = () => (compact ? setSheet("export") : setPop((x) => (x === "export" ? null : "export")));
  const openAppearance = () => (compact ? setSheet("appearance") : setPop((x) => (x === "appearance" ? null : "appearance")));
  const editing = view === "editor";
  const showRail = editing && rail && !compact && !p.zen;

  return (
    <div
      className={`app ${editing ? "" : "on-home"} ${post ? "is-post" : "is-script"} ${compact ? "compact" : ""} ${touch ? "touch" : ""} ${bridge?.isElectron ? "electron" : ""} ${showRail ? "rail-open" : ""} ${p.zen && editing ? "zen-on" : ""} ${kb > 80 ? "kb-open" : ""}`}
    >
      <header className="top">
        <div className="top-l">
          {editing ? (
            <>
              <button className="icon-btn back" onClick={goHome} aria-label="Início" title="Voltar ao início">
                <Back size={20} />
              </button>
              {!compact && (
                <button
                  className={`icon-btn ${showRail ? "on" : ""}`}
                  onClick={() => {
                    if (p.zen) patchPrefs({ zen: false });
                    setRail((r) => !r);
                  }}
                  aria-label={post ? "Sumário" : "Cenas"}
                  title={post ? "Sumário (Ctrl+\\)" : "Cenas (Ctrl+\\)"}
                >
                  <PanelLeft size={19} />
                </button>
              )}
              <div className="doc-head-bar">
                {!compact && <span className={`doc-kind-tag ${post ? "k-post" : "k-script"}`}>{post ? "Texto" : "Roteiro"}</span>}
                <input
                  className="top-title-in"
                  value={meta.title}
                  onChange={(e) => setMeta({ title: e.target.value })}
                  placeholder={post ? "Texto sem título" : "Roteiro sem título"}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.currentTarget.blur();
                      viewRef.current?.focus();
                    }
                  }}
                  aria-label="Título do documento"
                />
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span key={saved ? "s" : "u"} className={`save ${saved ? "ok" : ""}`} {...blurSwap} transition={snappy}>
                    {saved ? "Salvo" : "Salvando…"}
                  </motion.span>
                </AnimatePresence>
              </div>
            </>
          ) : (
            <div className="brand home-brand">
              <Logo size={24} />
              <span className="wordmark">Claquete</span>
            </div>
          )}
        </div>
        <div className="top-r">
          <UpdateChip beforeApply={flush} />
          {editing && !compact && (
            <>
              <div className="zoom-pill" role="group" aria-label="Zoom da página">
                <button
                  className="zp-btn"
                  onClick={() => stepZoom(-1)}
                  disabled={p.zoom <= ZOOM_MIN}
                  title="Diminuir zoom (Ctrl −)"
                  aria-label="Diminuir zoom"
                >
                  <Minus size={14} />
                </button>
                <button
                  className={`zp-val ${p.zoom !== 100 ? "changed" : ""}`}
                  onClick={() => (p.zoom !== 100 ? setZoom(100) : openAppearance())}
                  title={p.zoom !== 100 ? "Voltar para 100% (Ctrl+0)" : "Zoom e aparência"}
                >
                  {p.zoom}%
                </button>
                <button
                  className="zp-btn"
                  onClick={() => stepZoom(1)}
                  disabled={p.zoom >= ZOOM_MAX}
                  title="Aumentar zoom (Ctrl +)"
                  aria-label="Aumentar zoom"
                >
                  <Plus size={14} />
                </button>
              </div>
              <button
                className={`aa-btn ${pop === "appearance" ? "on" : ""}`}
                onClick={openAppearance}
                aria-label="Fonte e layout"
                title="Fonte, espaçamento e página"
              >
                <span>Aa</span>
              </button>
              <button
                className={`icon-btn ${p.zen ? "on" : ""}`}
                onClick={() => patchPrefs({ zen: !p.zen })}
                aria-label="Modo foco"
                title={p.zen ? "Sair do modo foco (Esc)" : "Modo foco (Ctrl+Shift+F)"}
              >
                {p.zen ? <Minimize size={18} /> : <Maximize size={18} />}
              </button>
              <span className="top-sep" />
            </>
          )}
          {editing && compact && (
            <>
              <button className="aa-btn" onClick={openAppearance} aria-label="Fonte e tamanho" title="Fonte e tamanho">
                <span>Aa</span>
              </button>
              <button className="icon-btn" onClick={() => setSheet("scenes")} aria-label={post ? "Sumário" : "Cenas"}>
                <ListOrdered size={19} />
              </button>
            </>
          )}
          <DriveBadge onClick={() => (drive.get().status === "expired" || drive.get().status === "error" ? void connect() : editing ? openExport() : undefined)} />
          {editing && (
            <button className={`icon-btn ${pop === "export" ? "on" : ""}`} onClick={openExport} aria-label="Exportar" title="Exportar e publicar">
              <Share size={19} />
            </button>
          )}
          <button ref={themeBtn} className="icon-btn" onClick={() => switchTheme(nextPref, themeBtn.current, setPref)} aria-label="Tema" title={pref === "system" ? "Tema do sistema" : pref === "dark" ? "Escuro" : "Claro"}>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span key={pref} initial={{ rotate: -90, scale: 0.5, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }} exit={{ rotate: 90, scale: 0.5, opacity: 0 }} transition={morph} style={{ display: "grid" }}>
                <ThemeIcon size={19} />
              </motion.span>
            </AnimatePresence>
          </button>
        </div>
      </header>

      <AnimatePresence>
        {pop && !compact && (
          <>
            <motion.div className="pop-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setPop(null)} />
            <motion.div
              key={pop}
              className={`pop ${pop === "appearance" ? "aa-pop" : "docs-pop"}`}
              style={{ transformOrigin: "calc(100% - 42px) 0" }}
              initial={{ opacity: 0, scale: 0.92, filter: "blur(8px)", y: -8 }}
              animate={{ opacity: 1, scale: 1, filter: "blur(0px)", y: 0 }}
              exit={{ opacity: 0, scale: 0.95, filter: "blur(6px)", y: -6 }}
              transition={morph}
            >
              {pop === "appearance" ? <AppearanceMenu kind={kind} /> : exportMenu}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {showRail && (
          <motion.aside
            className="rail"
            initial={{ x: -24, opacity: 0, filter: "blur(8px)" }}
            animate={{ x: 0, opacity: 1, filter: "blur(0px)" }}
            exit={{ x: -24, opacity: 0, filter: "blur(8px)" }}
            transition={morph}
          >
            <div className="rail-head">
              <div className="rail-h">{post ? "Sumário" : "Cenas"}</div>
              <button className="icon-btn sm rail-close" onClick={() => setRail(false)} aria-label="Fechar painel" title="Fechar (Ctrl+\)">
                <X size={14} />
              </button>
            </div>
            {post ? <PostOutline /> : <Scenes />}
          </motion.aside>
        )}
      </AnimatePresence>

      <AnimatePresence mode="popLayout" initial={false}>
        {!editing && <Home key="home" docs={docs} onOpen={open} onNew={newDoc} onImport={importDoc} onDelete={remove} />}
      </AnimatePresence>

      {editing && (
        <main className="desk">
          <article className={post ? "page page-post" : "page"} key={docKey}>
            <motion.div layoutId={`sheet-${cur.id}`} className="page-bg" transition={morph} />
            <motion.div className="page-inner" initial={{ opacity: 0, y: 14, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ ...morph, delay: 0.08 }}>
              {post ? (
                <PostPage doc={cur.data.doc} docKey={docKey} meta={meta} setMeta={setMeta} getMeta={() => metaRef.current} onChange={onChange} />
              ) : (
                <>
                  <header className="script-head">
                    <div className="script-sheet-meta" aria-hidden="true">
                      <span>ROTEIRO</span>
                      <span>
                        PÁG. {scriptPages} · ~{scriptPages} MIN
                      </span>
                    </div>
                    <input
                      className="title-in"
                      value={meta.title}
                      placeholder="TÍTULO DO ROTEIRO"
                      onChange={(e) => setMeta({ title: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === "ArrowDown") {
                          e.preventDefault();
                          authorRef.current?.focus();
                        }
                      }}
                      aria-label="Título"
                    />
                    <input
                      ref={authorRef}
                      className="author-in"
                      value={meta.subtitle}
                      placeholder="Escrito por…"
                      onChange={(e) => setMeta({ subtitle: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === "ArrowDown") {
                          e.preventDefault();
                          viewRef.current?.focus();
                        }
                      }}
                      aria-label="Autor ou crédito"
                    />
                  </header>
                  <Editor doc={cur.data.doc} docKey={docKey} getTitle={() => metaRef.current.title} onChange={onChange} />
                </>
              )}
            </motion.div>
          </article>
        </main>
      )}

      {editing && !compact && <Island title={meta.title} kind={kind} openAI={aiPulse} onTitle={(t) => setMeta({ title: t })} />}
      {editing && compact && <MobileBar kind={kind} onAI={() => setSheet("ai")} />}
      {editing && !touch && !post && <ACPopover />}
      {editing && post && !touch && <Bubble />}
      {editing && post && !compact && <SlashMenu />}

      <Sheet open={sheet === "scenes"} onClose={close} title={post ? "Sumário" : "Cenas"}>
        {post ? <PostOutline onPick={close} /> : <Scenes onPick={close} />}
      </Sheet>
      <Sheet open={sheet === "appearance"} onClose={close} title="Aparência e fonte">
        <AppearanceMenu kind={kind} compact />
      </Sheet>
      <Sheet open={sheet === "export"} onClose={close} title={post ? "Publicar" : "Exportar"}>
        {exportMenu}
      </Sheet>
      <Sheet open={sheet === "ai"} onClose={close} title="IA local">
        <AIPanel title={meta.title} kind={kind} onTitle={(t) => (setMeta({ title: t }), close())} />
      </Sheet>
      <AskDialog />
      <Toast />
    </div>
  );
}
