import { useEffect, useRef } from "react";
import { EditorState, Plugin, TextSelection } from "prosemirror-state";
import { Decoration, DecorationSet, EditorView } from "prosemirror-view";
import { keymap } from "prosemirror-keymap";
import { history, undo, redo } from "prosemirror-history";
import { baseKeymap, chainCommands, exitCode, setBlockType, toggleMark } from "prosemirror-commands";
import { dropCursor } from "prosemirror-dropcursor";
import { gapCursor } from "prosemirror-gapcursor";
import { splitListItem, sinkListItem, liftListItem, wrapInList } from "prosemirror-schema-list";
import { inputRules, wrappingInputRule, textblockTypeInputRule, InputRule, smartQuotes, ellipsis, emDash } from "prosemirror-inputrules";
import type { MarkType, Node as PMNode } from "prosemirror-model";
import { postSchema as s } from "./schema";
import { slashPlugin, getSlash } from "./slash";
import { buttonView, embedView, footnoteView, imageView, paywallView } from "./nodeviews";
import { currentBlock, fileToDataURL, insertImage, linkAt, markActive, postStats, setLink } from "./commands";
import { pst } from "./store";
import { acceptGhost, assistPlugin, dismiss, getAssist, setGhost } from "../editor/assist";
import { viewRef } from "../editor/bus";
import { ai, cancel, complete } from "../ai/engine";
import { askText } from "../ui/Ask";
import { keepCaret, SCROLL_MARGIN, watchViewport } from "../lib/caret";

type Props = { doc: PMNode; docKey: string; getMeta: () => { title: string; subtitle: string }; onChange: (doc: PMNode) => void };

/** Wraps the last group in a mark; an optional leading group (the char before) is kept as-is. */
function markRule(re: RegExp, type: MarkType) {
  return new InputRule(re, (state, m, start, end) => {
    const lead = m.length > 2 ? m[1] || "" : "";
    const text = m[m.length - 1];
    const tr = state.tr.replaceWith(start + lead.length, end, s.text(text, [type.create()]));
    return tr.removeStoredMark(type);
  });
}

const rules = inputRules({
  rules: [
    ...smartQuotes,
    ellipsis,
    emDash,
    wrappingInputRule(/^\s*>\s$/, s.nodes.blockquote),
    wrappingInputRule(/^\s*([-+*])\s$/, s.nodes.bullet_list),
    wrappingInputRule(/^(\d+)\.\s$/, s.nodes.ordered_list, (m) => ({ order: +m[1] }), (m, n) => n.childCount + n.attrs.order === +m[1]),
    textblockTypeInputRule(/^```$/, s.nodes.code_block),
    textblockTypeInputRule(/^(#{1,3})\s$/, s.nodes.heading, (m) => ({ level: m[1].length + 1 })),
    new InputRule(/^(?:---|\*\*\*|___)$/, (state, _m, start, end) => {
      const $s = state.doc.resolve(start);
      void end;
      const tr = state.tr.replaceWith($s.before(), $s.after(), [s.nodes.horizontal_rule.create(), s.nodes.paragraph.create()]);
      return tr.setSelection(TextSelection.near(tr.doc.resolve($s.before() + 2)));
    }),
    markRule(/\*\*([^*]+)\*\*$/, s.marks.strong),
    markRule(/(^|[^*])\*([^*\s][^*]*)\*$/, s.marks.em),
    markRule(/~~([^~]+)~~$/, s.marks.strike),
    markRule(/`([^`]+)`$/, s.marks.code),
  ],
});

const placeholder = new Plugin({
  props: {
    decorations(state) {
      const { $from, empty } = state.selection;
      const decos: Decoration[] = [];
      const doc = state.doc;
      if ($from.depth >= 1) {
        decos.push(Decoration.node($from.before(1), $from.after(1), { class: "is-active" }));
      }
      if (doc.childCount === 1 && doc.firstChild!.isTextblock && !doc.firstChild!.content.size) {
        decos.push(Decoration.node(0, doc.firstChild!.nodeSize, { class: "ph", "data-ph": "Comece a escrever… digite / para inserir blocos" }));
      } else if (empty && $from.parent.isTextblock && !$from.parent.content.size && $from.parent.type !== s.nodes.code_block) {
        const label = $from.parent.type === s.nodes.heading ? "Título" : $from.parent.type === s.nodes.pullquote ? "Citação em destaque" : "Digite / para blocos";
        decos.push(Decoration.node($from.before(), $from.after(), { class: "ph", "data-ph": label }));
      }
      return DecorationSet.create(doc, decos);
    },
  },
});

let ghostTimer = 0;
let ghostId = 0;

function textBefore(state: EditorState, max = 1600) {
  const end = state.selection.from;
  const start = Math.max(0, end - max * 1.5);
  return state.doc.textBetween(start, end, "\n\n", " ").slice(-max);
}

function scheduleGhost(view: EditorView, getMeta: Props["getMeta"]) {
  clearTimeout(ghostTimer);
  const a = ai.get();
  if (!a.enabled || a.status !== "ready") return;
  ghostTimer = window.setTimeout(async () => {
    const state = view.state;
    const { $from, empty } = state.selection;
    if (!empty || !$from.parent.isTextblock || $from.parent.type === s.nodes.code_block) return;
    if ($from.parentOffset !== $from.parent.content.size || !$from.parent.textContent.trim() || view.composing) return;
    if (getAssist(state).ghost || getSlash(state)) return;
    const { title, subtitle } = getMeta();
    const prompt = `Post de blog em português do Brasil, bem escrito, num estilo pessoal e claro.\n\n# ${title || "Sem título"}\n${subtitle ? `*${subtitle}*\n` : ""}\n${textBefore(state)}`;
    pst.set({ thinking: true });
    let g = await complete(prompt, { maxTokens: 36, stop: ["\n"], temperature: 0.65 }).catch(() => null);
    pst.set({ thinking: false });
    if (!g || view.state.doc !== state.doc || !view.state.selection.eq(state.selection)) return;
    g = g.split("\n")[0].replace(/\s+$/, "");
    if (/\s$/.test($from.parent.textContent)) g = g.trimStart();
    if (g.trim().length < 2) return;
    setGhost(view, { text: g.slice(0, 180), pos: state.selection.from, id: ++ghostId, fresh: true });
  }, 600);
}

function headingList(doc: PMNode) {
  const out: { pos: number; level: number; text: string }[] = [];
  doc.descendants((n, pos) => {
    if (n.type === s.nodes.heading) {
      const text = n.textContent.trim();
      if (text) out.push({ pos, level: n.attrs.level as number, text });
      return false;
    }
    return true;
  });
  return out;
}

function busPlugin(getMeta: Props["getMeta"], onChange: (d: PMNode) => void) {
  return new Plugin({
    view(view) {
      const sync = (docChanged = false) => {
        const st = view.state;
        const sel = st.selection;
        let rect = null;
        if (!sel.empty && !(sel as { node?: unknown }).node) {
          try {
            const a = view.coordsAtPos(sel.from);
            const b = view.coordsAtPos(sel.to);
            rect = { left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) };
            if (a.top !== b.top) {
              const box = view.dom.getBoundingClientRect();
              rect.left = box.left + 40;
              rect.right = box.right - 40;
            }
          } catch {
            /* ignore */
          }
        }
        let caret = null;
        try {
          const c = view.coordsAtPos(sel.head);
          caret = { left: c.left, top: c.top, bottom: c.bottom };
        } catch {
          /* ignore */
        }
        const marks = (["strong", "em", "underline", "strike", "code"] as const).filter((m) => markActive(st, s.marks[m]));
        const headings = docChanged ? headingList(st.doc) : pst.get().headings;
        let headingIndex = -1;
        for (let i = 0; i < headings.length; i++) if (headings[i].pos <= sel.from) headingIndex = i;
        pst.set({ block: currentBlock(st), marks, rect, caret, link: linkAt(st), slash: getSlash(st), ghost: !!getAssist(st).ghost, focused: view.hasFocus(), headings, headingIndex });
      };
      sync(true);
      pst.set(postStats(view.state.doc));
      let statT = 0;
      let sraf = 0;
      const onScroll = () => {
        cancelAnimationFrame(sraf);
        sraf = requestAnimationFrame(() => sync(false));
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      return {
        destroy() {
          window.removeEventListener("scroll", onScroll);
        },
        update(v, prev) {
          const docChanged = v.state.doc !== prev.doc;
          sync(docChanged);
          if (docChanged) {
            onChange(v.state.doc);
            clearTimeout(statT);
            statT = window.setTimeout(() => pst.set(postStats(v.state.doc)), 250);
            if (!getAssist(v.state).ghost) {
              cancel();
              pst.set({ thinking: false });
              scheduleGhost(v, getMeta);
            }
          } else if (!v.state.selection.eq(prev.selection)) clearTimeout(ghostTimer);
          if (v.state.doc !== prev.doc || !v.state.selection.eq(prev.selection)) keepCaret(v);
        },
      };
    },
  });
}

async function imagesFrom(view: EditorView, files: FileList | null | undefined) {
  const imgs = [...(files || [])].filter((f) => f.type.startsWith("image/"));
  if (!imgs.length) return false;
  for (const f of imgs) insertImage(view, await fileToDataURL(f));
  return true;
}

export async function promptLink(view: EditorView) {
  const href = await askText("Link", "https://…", linkAt(view.state) || "", "Aplicar");
  setLink(view, href);
}

export default function PostEditor({ doc, docKey, getMeta, onChange }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const cb = useRef({ getMeta, onChange });
  cb.current = { getMeta, onChange };

  useEffect(() => {
    const ghostKeys = keymap({
      Tab: (_s, _d, v) => (v ? acceptGhost(v) : false),
      ArrowRight: (st, _d, v) => (v && getAssist(st).ghost && st.selection.from === getAssist(st).ghost!.pos ? acceptGhost(v, true) : false),
      Escape: (_s, _d, v) => (v ? dismiss(v) : false),
    });
    const state = EditorState.create({
      doc,
      plugins: [
        slashPlugin,
        ghostKeys,
        rules,
        history({ newGroupDelay: 600 }),
        keymap({
          "Mod-z": undo,
          "Mod-y": redo,
          "Mod-Shift-z": redo,
          "Mod-b": toggleMark(s.marks.strong),
          "Mod-i": toggleMark(s.marks.em),
          "Mod-u": toggleMark(s.marks.underline),
          "Mod-Shift-x": toggleMark(s.marks.strike),
          "Mod-e": toggleMark(s.marks.code),
          "Mod-k": (_st, _d, v) => (v ? (void promptLink(v), true) : false),
          "Mod-Alt-0": setBlockType(s.nodes.paragraph),
          "Mod-Alt-1": setBlockType(s.nodes.heading, { level: 2 }),
          "Mod-Alt-2": setBlockType(s.nodes.heading, { level: 3 }),
          "Mod-Alt-3": setBlockType(s.nodes.heading, { level: 4 }),
          "Mod-Shift-8": wrapInList(s.nodes.bullet_list),
          "Mod-Shift-7": wrapInList(s.nodes.ordered_list),
          "Shift-Enter": chainCommands(exitCode, (st, d) => (d?.(st.tr.replaceSelectionWith(s.nodes.hard_break.create()).scrollIntoView()), true)),
          Enter: splitListItem(s.nodes.list_item),
          Tab: sinkListItem(s.nodes.list_item),
          "Shift-Tab": liftListItem(s.nodes.list_item),
        }),
        keymap(baseKeymap),
        dropCursor({ color: "var(--accent)", width: 3 }),
        gapCursor(),
        assistPlugin,
        placeholder,
        busPlugin(
          () => cb.current.getMeta(),
          (d) => cb.current.onChange(d),
        ),
      ],
    });
    const view = new EditorView(host.current!, {
      state,
      scrollMargin: SCROLL_MARGIN,
      scrollThreshold: SCROLL_MARGIN,
      attributes: { class: "post-body", spellcheck: "true", autocapitalize: "sentences", "aria-label": "Texto" },
      nodeViews: { image: imageView, embed: embedView, button: buttonView, footnote: footnoteView, paywall: paywallView },
      handlePaste(v, e) {
        if (e.clipboardData?.files.length) {
          void imagesFrom(v, e.clipboardData.files);
          return true;
        }
        const text = e.clipboardData?.getData("text/plain")?.trim() || "";
        // A lone YouTube/Vimeo/Spotify link pasted on an empty line becomes an embed.
        if (/^https?:\/\/\S+$/.test(text) && /youtu|vimeo|spotify/.test(text) && !v.state.selection.$from.parent.content.size) {
          v.dispatch(v.state.tr.insert(v.state.selection.$from.after(), s.nodes.embed.create({ url: text })));
          return true;
        }
        // A link pasted over selected text links it.
        if (/^https?:\/\/\S+$/.test(text) && !v.state.selection.empty) {
          setLink(v, text);
          return true;
        }
        return false;
      },
      handleDrop(v, e) {
        const files = (e as DragEvent).dataTransfer?.files;
        if (files?.length && [...files].some((f) => f.type.startsWith("image/"))) {
          void imagesFrom(v, files);
          return true;
        }
        return false;
      },
      handleDOMEvents: {
        focus: () => (pst.set({ focused: true }), false),
        blur: () => (setTimeout(() => pst.set({ focused: view.hasFocus() }), 120), false),
      },
    });
    viewRef.current = view;
    const unwatch = watchViewport(view);
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
    if (matchMedia("(pointer: fine)").matches && view.state.doc.textContent.length > 0) view.focus();
    return () => {
      unwatch();
      clearTimeout(ghostTimer);
      view.destroy();
      if (viewRef.current === view) viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey]);

  return <div ref={host} className="post-host" />;
}
