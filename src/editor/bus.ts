import type { EditorView } from "prosemirror-view";
import type { Node as PMNode } from "prosemirror-model";
import { createStore } from "../lib/store";
import type { AC } from "./complete";
import type { El } from "./schema";

export type Caret = { left: number; top: number; bottom: number };
export type Scene = { pos: number; text: string; summary: string; index: number };

export const ed = createStore({
  el: "action" as El,
  marks: [] as string[],
  ac: null as AC | null,
  caret: null as Caret | null,
  ghost: false,
  scenes: [] as Scene[],
  sceneIndex: -1,
  words: 0,
  pages: 1,
  focused: false,
  thinking: false,
  saved: true,
});

export const viewRef: { current: EditorView | null } = { current: null };

const WIDTH: Record<El, number> = { action: 60, dialogue: 35, paren: 25, character: 38, scene: 60, transition: 60, shot: 60 };

export function stats(doc: PMNode) {
  let lines = 0;
  let words = 0;
  let prev: El | null = null;
  doc.forEach((n) => {
    const t = n.attrs.t as El;
    const text = n.textContent;
    words += (text.match(/\S+/g) || []).length;
    const tight = (prev === "character" || prev === "paren" || prev === "dialogue") && (t === "paren" || t === "dialogue");
    lines += (tight ? 0 : t === "scene" ? 2 : 1) + Math.max(1, Math.ceil(text.length / WIDTH[t]));
    prev = t;
  });
  return { words, pages: Math.max(1, Math.ceil(lines / 54)) };
}
