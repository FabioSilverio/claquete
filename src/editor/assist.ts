import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "prosemirror-state";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";
import { computeAC, type AC } from "./complete";
import { EL_LABEL, NEXT_ON_ENTER, schema, TAB_NEXT, TAB_PREV, type El } from "./schema";

export type Ghost = { text: string; pos: number; id: number; fresh: boolean };
type S = { ac: AC | null; ghost: Ghost | null; suppress: number | null };
type Meta =
  | { type: "ghost"; ghost: Ghost | null }
  | { type: "acIndex"; index: number }
  | { type: "dismiss" }
  | { type: "accepted"; suppress: boolean };

export const assistKey = new PluginKey<S>("assist");

const AC_TYPES: El[] = ["scene", "character", "transition"];

function lineInfo(state: EditorState) {
  const { $from, empty } = state.selection;
  const node = $from.parent;
  return {
    empty,
    node,
    t: node.attrs.t as El,
    start: $from.start(),
    end: $from.end(),
    atEnd: $from.parentOffset === node.content.size,
    index: $from.index(0),
    offset: $from.parentOffset,
  };
}

function compute(state: EditorState, suppress: number | null): AC | null {
  const li = lineInfo(state);
  if (li.node.type.name !== "line" || !li.empty || !li.atEnd || !AC_TYPES.includes(li.t)) return null;
  if (suppress === li.start) return null;
  return computeAC(state.doc, li.index, li.t, li.node.textContent);
}

export const assistPlugin = new Plugin<S>({
  key: assistKey,
  state: {
    init: (_, state) => ({ ac: compute(state, null), ghost: null, suppress: null }),
    apply(tr, prev, _old, state): S {
      const meta = tr.getMeta(assistKey) as Meta | undefined;
      let { ghost, suppress } = prev;
      if (meta?.type === "ghost") ghost = meta.ghost;
      if (meta?.type === "accepted") {
        ghost = null;
        suppress = meta.suppress ? state.selection.$from.start() : null;
      }
      if (meta?.type === "acIndex" && prev.ac) return { ...prev, ac: { ...prev.ac, index: meta.index } };
      if (meta?.type === "dismiss") return { ac: null, ghost: null, suppress: state.selection.$from.start() };

      if (tr.docChanged && meta?.type !== "accepted") {
        suppress = null;
        if (ghost && meta?.type !== "ghost") {
          // Typing through the ghost keeps the rest of it alive.
          const sel = state.selection;
          const typed = state.doc.textBetween(ghost.pos, Math.min(sel.from, state.doc.content.size));
          const mappedPos = tr.mapping.map(ghost.pos, -1);
          if (sel.empty && mappedPos === ghost.pos && typed && ghost.text.startsWith(typed) && typed.length < ghost.text.length) {
            ghost = { text: ghost.text.slice(typed.length), pos: sel.from, id: ghost.id, fresh: false };
          } else ghost = null;
        }
      } else if (tr.selectionSet && ghost && state.selection.from !== ghost.pos) ghost = null;

      const ac = tr.docChanged || tr.selectionSet || meta ? compute(state, suppress) : prev.ac;
      if (ac && prev.ac && ac.kind === prev.ac.kind && ac.from === prev.ac.from && sameItems(ac, prev.ac)) ac.index = Math.min(prev.ac.index, ac.items.length - 1);
      return { ac, ghost: ac ? null : ghost, suppress };
    },
  },
  props: {
    decorations(state) {
      const s = assistKey.getState(state)!;
      const decos: Decoration[] = [];
      const li = lineInfo(state);
      if (li.node.type.name === "line") {
        const cls = li.node.content.size === 0 && li.empty ? "is-active is-empty" : "is-active";
        const attrs: Record<string, string> = { class: cls, "data-label": EL_LABEL[li.t] };
        if (li.node.content.size === 0 && li.empty) attrs["data-ph"] = EL_LABEL[li.t];
        decos.push(Decoration.node(li.start - 1, li.end + 1, attrs));
      }
      // Subtle screenplay page-break guides (~54 lines per industry page)
      let lines = 0;
      let curPage = 1;
      let prev: El | null = null;
      state.doc.forEach((n, offset) => {
        const t = n.attrs.t as El;
        const text = n.textContent;
        const tight = (prev === "character" || prev === "paren" || prev === "dialogue") && (t === "paren" || t === "dialogue");
        const w = t === "dialogue" ? 35 : t === "paren" ? 25 : t === "character" ? 38 : 60;
        const add = (tight ? 0 : t === "scene" ? 2 : 1) + Math.max(1, Math.ceil(text.length / w));
        const nextPage = Math.max(1, Math.ceil((lines + add) / 54));
        if (lines > 0 && nextPage > curPage) {
          curPage = nextPage;
          const pg = curPage;
          decos.push(Decoration.widget(offset, () => pageBreakDOM(pg), { side: -1, key: `pg-${pg}` }));
        }
        lines += add;
        prev = t;
      });
      if (s.ghost) {
        const g = s.ghost;
        decos.push(
          Decoration.widget(g.pos, (view) => ghostDOM(view, g.text, g.fresh), {
            side: 1,
            key: `g${g.id}-${g.text.length}`,
            ignoreSelection: true,
          }),
        );
      } else if (s.ac) {
        const item = s.ac.items[s.ac.index];
        const typed = li.node.textContent.slice(s.ac.from);
        const ins = item.insert.trimEnd();
        if (ins.toUpperCase().startsWith(typed.toUpperCase()) && ins.length > typed.length) {
          const rest = ins.slice(typed.length);
          decos.push(Decoration.widget(li.end, () => ghostDOM(null, rest, false, true), { side: 1, key: `ac${rest}` }));
        }
      }
      return DecorationSet.create(state.doc, decos);
    },
  },
});

function sameItems(a: AC, b: AC) {
  return a.items.length === b.items.length && a.items.every((x, i) => x.label === b.items[i].label);
}

function pageBreakDOM(page: number) {
  const div = document.createElement("div");
  div.className = "pg-break";
  div.contentEditable = "false";
  div.setAttribute("aria-hidden", "true");
  const span = document.createElement("span");
  span.textContent = `Pág. ${page} · ~${page} min`;
  div.appendChild(span);
  return div;
}

function ghostDOM(view: EditorView | null, text: string, fresh: boolean, ac = false) {
  const span = document.createElement("span");
  span.className = ac ? "ghost ghost-ac" : "ghost";
  span.contentEditable = "false";
  span.setAttribute("aria-hidden", "true");
  const words = text.split(/(\s+)/);
  let i = 0;
  for (const w of words) {
    const s = document.createElement("span");
    s.textContent = w;
    if (fresh && w.trim()) {
      s.className = "gw";
      s.style.animationDelay = `${Math.min(i++ * 28, 400)}ms`;
    }
    span.appendChild(s);
  }
  if (view) {
    span.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      acceptGhost(view);
    });
  }
  return span;
}

/* --------------------------------- commands -------------------------------- */

export function getAssist(state: EditorState) {
  return assistKey.getState(state)!;
}

export function setGhost(view: EditorView, ghost: Ghost | null) {
  view.dispatch(view.state.tr.setMeta(assistKey, { type: "ghost", ghost } satisfies Meta));
}

export function acceptGhost(view: EditorView, wordOnly = false) {
  const g = getAssist(view.state).ghost;
  if (!g) return false;
  let text = g.text;
  if (wordOnly) {
    const m = text.match(/^\s*\S+/);
    text = m ? m[0] : text;
  }
  const tr = view.state.tr.insertText(text, g.pos);
  const rest = g.text.slice(text.length);
  tr.setSelection(TextSelection.create(tr.doc, g.pos + text.length));
  tr.setMeta(assistKey, { type: "ghost", ghost: rest ? { ...g, text: rest, pos: g.pos + text.length, fresh: false } : null } satisfies Meta);
  view.dispatch(tr.scrollIntoView());
  return true;
}

export function acceptAC(view: EditorView, index?: number) {
  const { ac } = getAssist(view.state);
  if (!ac) return false;
  const item = ac.items[index ?? ac.index];
  if (!item) return false;
  const start = view.state.selection.$from.start();
  const tr = view.state.tr.insertText(item.insert, start + ac.from, start + ac.to);
  tr.setMeta(assistKey, { type: "accepted", suppress: !item.reopen } satisfies Meta);
  view.dispatch(tr.scrollIntoView());
  return true;
}

export function moveAC(view: EditorView, dir: 1 | -1) {
  const { ac } = getAssist(view.state);
  if (!ac) return false;
  const n = ac.items.length;
  view.dispatch(view.state.tr.setMeta(assistKey, { type: "acIndex", index: (ac.index + dir + n) % n } satisfies Meta));
  return true;
}

export function dismiss(view: EditorView) {
  const s = getAssist(view.state);
  if (!s.ac && !s.ghost) return false;
  view.dispatch(view.state.tr.setMeta(assistKey, { type: "dismiss" } satisfies Meta));
  return true;
}

export function setLineType(state: EditorState, dispatch: ((tr: Transaction) => void) | undefined, t: El) {
  const { $from } = state.selection;
  const node = $from.parent;
  const pos = $from.before();
  if (!dispatch) return true;
  let tr = state.tr.setNodeMarkup(pos, undefined, { t });
  const text = node.textContent;
  const start = pos + 1;
  if (t === "paren" && !text.startsWith("(")) {
    tr = tr.insertText("(", start).insertText(")", start + 1 + text.length);
    tr.setSelection(TextSelection.create(tr.doc, start + 1 + (text.length ? text.length : 0)));
  } else if (node.attrs.t === "paren" && t !== "paren" && /^\(.*\)$/.test(text)) {
    tr = tr.delete(start + text.length - 1, start + text.length).delete(start, start + 1);
  }
  dispatch(tr.scrollIntoView());
  return true;
}

export function cycleType(dir: 1 | -1) {
  return (state: EditorState, dispatch?: (tr: Transaction) => void) => {
    const t = state.selection.$from.parent.attrs.t as El;
    return setLineType(state, dispatch, dir === 1 ? TAB_NEXT[t] : TAB_PREV[t]);
  };
}

const UPPER_NAME = /^[^a-zà-ÿ]*[A-ZÀ-Ý][^a-zà-ÿ]*$/;
const TRANS = /^[A-ZÀ-Ý .]+(TO:|PARA:)$|^FADE (IN|OUT)[:.]$/;

export function enterCommand(state: EditorState, dispatch?: (tr: Transaction) => void) {
  const { $from, $to } = state.selection;
  const node = $from.parent;
  let t = node.attrs.t as El;
  const text = node.textContent;
  if (!dispatch) return true;
  let tr = state.tr;
  if (!state.selection.empty) tr = tr.deleteSelection();

  // Enter on an empty special line falls back to action (the escape hatch).
  if (!text && t !== "action") {
    dispatch(tr.setNodeMarkup($from.before(), undefined, { t: "action" }));
    return true;
  }
  let pos = tr.selection.from;
  const after = text.slice($from.parentOffset);
  const atEnd = $to.parentOffset === node.content.size || (t === "paren" && after === ")");
  if (t === "paren" && after === ")") pos += 1;

  // Smart detection on action lines, the way Fountain reads plain text.
  if (t === "action" && atEnd) {
    const trimmed = text.trim();
    if (TRANS.test(trimmed)) t = "transition";
    else if (UPPER_NAME.test(trimmed) && trimmed.length < 32 && !/[.!?:,;]$/.test(trimmed) && /[A-ZÀ-Ý]{2}/.test(trimmed)) t = "character";
    if (t !== "action") tr = tr.setNodeMarkup($from.before(), undefined, { t });
  }
  const next = atEnd ? NEXT_ON_ENTER[t] : t;
  tr = tr.split(pos, 1, [{ type: schema.nodes.line, attrs: { t: next } }]);
  dispatch(tr.scrollIntoView());
  return true;
}

/** Turns "int." typed into an action line into a scene heading, "(" after a name into a parenthetical. */
export const autoDetect = new Plugin({
  appendTransaction(trs, _old, state) {
    if (!trs.some((t) => t.docChanged) || !state.selection.empty) return null;
    const { $from } = state.selection;
    const node = $from.parent;
    const t = node.attrs.t as El;
    const text = node.textContent;
    if (t === "action" && text.length <= 10 && /^(int|ext|est)(\.|\/)|^i\/e[\s.]/i.test(text)) {
      return state.tr.setNodeMarkup($from.before(), undefined, { t: "scene" });
    }
    if ((t === "dialogue" || t === "action") && text === "(") {
      const idx = $from.index(0);
      const prev = idx > 0 ? (state.doc.child(idx - 1).attrs.t as El) : null;
      if (prev === "character" || prev === "dialogue" || t === "dialogue") {
        const tr = state.tr.setNodeMarkup($from.before(), undefined, { t: "paren" }).insertText(")", $from.pos);
        return tr.setSelection(TextSelection.create(tr.doc, $from.pos));
      }
    }
    return null;
  },
});
