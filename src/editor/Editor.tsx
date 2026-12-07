import { useEffect, useRef } from "react";
import { EditorState, Plugin, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { keymap } from "prosemirror-keymap";
import { history, undo, redo } from "prosemirror-history";
import { baseKeymap, toggleMark } from "prosemirror-commands";
import { Fragment, Slice, type Node as PMNode } from "prosemirror-model";
import {
  acceptAC,
  acceptGhost,
  assistKey,
  assistPlugin,
  autoDetect,
  cycleType,
  dismiss,
  enterCommand,
  getAssist,
  moveAC,
  setGhost,
  setLineType,
} from "./assist";
import { ed, stats, viewRef } from "./bus";
import { sceneList } from "./complete";
import { fromFountain } from "./fountain";
import { ELEMENTS, schema, type El } from "./schema";
import { ai, cancel } from "../ai/engine";
import { ghostFor } from "../ai/prompts";
import { keepCaret, SCROLL_MARGIN, watchViewport } from "../lib/caret";

type Props = { doc: PMNode; docKey: string; getTitle: () => string; onChange: (doc: PMNode) => void };

let ghostTimer = 0;
let ghostId = 0;

function scheduleGhost(view: EditorView, getTitle: () => string) {
  clearTimeout(ghostTimer);
  const s = ai.get();
  if (!s.enabled || s.status !== "ready") return;
  ghostTimer = window.setTimeout(async () => {
    const state = view.state;
    const { $from, empty } = state.selection;
    const t = $from.parent.attrs.t as El;
    const text = $from.parent.textContent;
    if (!empty || $from.parentOffset !== $from.parent.content.size || view.composing) return;
    if (getAssist(state).ac || getAssist(state).ghost) return;
    if (!["action", "dialogue", "paren", "character"].includes(t)) return;
    if (!text.trim() && t !== "dialogue" && t !== "action") return;
    if (t === "action" && !text.trim() && $from.index(0) < 2) return;
    ed.set({ thinking: true });
    const g = await ghostFor(state, getTitle()).catch(() => null);
    ed.set({ thinking: false });
    if (!g || view.state.doc !== state.doc || !view.state.selection.eq(state.selection)) return;
    setGhost(view, { text: g, pos: state.selection.from, id: ++ghostId, fresh: true });
  }, 520);
}

function busPlugin(getTitle: () => string, onChange: (d: PMNode) => void) {
  let statTimer = 0;
  return new Plugin({
    view(view) {
      const sync = (docChanged: boolean) => {
        const st = view.state;
        const a = assistKey.getState(st)!;
        const { $from } = st.selection;
        let caret = null;
        try {
          const c = view.coordsAtPos(st.selection.head);
          caret = { left: c.left, top: c.top, bottom: c.bottom };
        } catch {
          /* not rendered yet */
        }
        let sceneIndex = -1;
        const scenes = docChanged ? sceneList(st.doc) : ed.get().scenes;
        for (let i = 0; i < scenes.length; i++) if (scenes[i].pos <= $from.pos) sceneIndex = i;
        const activeMarks = st.storedMarks || $from.marks();
        const marks = (["strong", "em", "underline"] as const).filter((m) =>
          st.selection.empty ? !!schema.marks[m].isInSet(activeMarks) : st.doc.rangeHasMark(st.selection.from, st.selection.to, schema.marks[m]),
        );
        ed.set({ el: $from.parent.attrs.t as El, marks, ac: a.ac, ghost: !!a.ghost, caret, scenes, sceneIndex, focused: view.hasFocus() });
        if (docChanged) {
          clearTimeout(statTimer);
          statTimer = window.setTimeout(() => ed.set(stats(view.state.doc)), 250);
        }
      };
      sync(true);
      ed.set(stats(view.state.doc));
      // keep the completion popover glued to the caret while the page scrolls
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
            const g = getAssist(v.state).ghost;
            if (!g) {
              cancel();
              ed.set({ thinking: false });
              scheduleGhost(v, getTitle);
            }
          } else if (!v.state.selection.eq(prev.selection)) {
            clearTimeout(ghostTimer);
          }
          keepCaretComfortable(v);
        },
      };
    },
  });
}

function keepCaretComfortable(view: EditorView) {
  keepCaret(view);
}

const typeKeys = Object.fromEntries(ELEMENTS.map((e) => [`Mod-${e.key}`, (s: EditorState, d?: (tr: import("prosemirror-state").Transaction) => void) => setLineType(s, d, e.id)]));

export default function Editor({ doc, docKey, getTitle, onChange }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const cb = useRef({ getTitle, onChange });
  cb.current = { getTitle, onChange };

  useEffect(() => {
    const assistKeys = keymap({
      Tab: (_s, _d, v) => (v ? acceptAC(v) || acceptGhost(v) : false),
      // On an untouched empty line Enter keeps its escape-hatch meaning; Tab or the arrows pick a suggestion.
      Enter: (s, _d, v) => {
        const ac = getAssist(s).ac;
        if (!v || !ac) return false;
        if (!s.selection.$from.parent.content.size && ac.index === 0) return false;
        return acceptAC(v);
      },
      ArrowDown: (_s, _d, v) => (v ? moveAC(v, 1) : false),
      ArrowUp: (_s, _d, v) => (v ? moveAC(v, -1) : false),
      ArrowRight: (s, _d, v) => (v && getAssist(s).ghost && s.selection.from === getAssist(s).ghost!.pos ? acceptGhost(v, true) : false),
      Escape: (_s, _d, v) => (v ? dismiss(v) : false),
    });
    const state = EditorState.create({
      doc,
      plugins: [
        history({ newGroupDelay: 600 }),
        assistKeys,
        keymap({
          Enter: enterCommand,
          Tab: cycleType(1),
          "Shift-Tab": cycleType(-1),
          "Mod-z": undo,
          "Mod-y": redo,
          "Mod-Shift-z": redo,
          "Mod-b": toggleMark(schema.marks.strong),
          "Mod-i": toggleMark(schema.marks.em),
          "Mod-u": toggleMark(schema.marks.underline),
          ...typeKeys,
        }),
        keymap(baseKeymap),
        assistPlugin,
        autoDetect,
        busPlugin(
          () => cb.current.getTitle(),
          (d) => cb.current.onChange(d),
        ),
      ],
    });
    const view = new EditorView(host.current!, {
      state,
      scrollMargin: SCROLL_MARGIN,
      scrollThreshold: SCROLL_MARGIN,
      attributes: { class: "script", spellcheck: "true", autocapitalize: "sentences", "aria-label": "Roteiro" },
      clipboardTextParser(text, $context) {
        if (!text.includes("\n")) return null as unknown as Slice;
        const { lines } = fromFountain("\n" + text + "\n");
        const nodes = lines.map((l) => schema.node("line", { t: l.t }, l.text ? schema.text(l.text) : undefined));
        void $context;
        return new Slice(Fragment.from(nodes), 1, 1);
      },
      handleDOMEvents: {
        focus: () => (ed.set({ focused: true }), false),
        blur: () => (ed.set({ focused: false }), false),
      },
    });
    viewRef.current = view;
    const unwatch = watchViewport(view);
    // Land the caret at the end of the script, ready to write.
    const end = view.state.doc.content.size - 1;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, end)));
    // On a desktop, the caret is waiting for you. On a phone, don't throw the keyboard up uninvited.
    if (matchMedia("(pointer: fine)").matches) view.focus();
    return () => {
      unwatch();
      clearTimeout(ghostTimer);
      view.destroy();
      if (viewRef.current === view) viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey]);

  return <div ref={host} className="script-host" />;
}
