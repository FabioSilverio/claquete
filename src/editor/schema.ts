import { Schema } from "prosemirror-model";

export type El = "scene" | "action" | "character" | "paren" | "dialogue" | "transition" | "shot";

export const ELEMENTS: { id: El; label: string; short: string; key: string }[] = [
  { id: "scene", label: "Cena", short: "Cena", key: "1" },
  { id: "action", label: "Ação", short: "Ação", key: "2" },
  { id: "character", label: "Personagem", short: "Pers.", key: "3" },
  { id: "dialogue", label: "Diálogo", short: "Diál.", key: "4" },
  { id: "paren", label: "Parêntese", short: "( )", key: "5" },
  { id: "transition", label: "Transição", short: "Trans.", key: "6" },
  { id: "shot", label: "Plano", short: "Plano", key: "7" },
];

export const EL_LABEL: Record<El, string> = Object.fromEntries(ELEMENTS.map((e) => [e.id, e.label])) as Record<El, string>;

/** What the next line becomes when you press Enter at the end of a line. */
export const NEXT_ON_ENTER: Record<El, El> = {
  scene: "action",
  action: "action",
  character: "dialogue",
  paren: "dialogue",
  dialogue: "action",
  transition: "scene",
  shot: "action",
};

/** Tab cycles the current line through the most likely alternatives. */
export const TAB_NEXT: Record<El, El> = {
  action: "character",
  character: "transition",
  transition: "scene",
  scene: "action",
  dialogue: "paren",
  paren: "dialogue",
  shot: "action",
};
export const TAB_PREV: Record<El, El> = {
  action: "scene",
  scene: "transition",
  transition: "character",
  character: "action",
  dialogue: "paren",
  paren: "dialogue",
  shot: "scene",
};

export const schema = new Schema({
  nodes: {
    doc: { content: "line+" },
    line: {
      content: "text*",
      marks: "_",
      attrs: { t: { default: "action" } },
      parseDOM: [{ tag: "p", getAttrs: (d) => ({ t: (d as HTMLElement).dataset.t || "action" }) }],
      toDOM: (n) => ["p", { class: "ln", "data-t": n.attrs.t }, 0],
    },
    text: {},
  },
  marks: {
    strong: { toDOM: () => ["strong", 0], parseDOM: [{ tag: "strong" }, { tag: "b" }] },
    em: { toDOM: () => ["em", 0], parseDOM: [{ tag: "em" }, { tag: "i" }] },
    underline: { toDOM: () => ["u", 0], parseDOM: [{ tag: "u" }] },
  },
});
