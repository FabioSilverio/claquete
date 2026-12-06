import { Schema, type NodeSpec, type MarkSpec } from "prosemirror-model";

const nodes: Record<string, NodeSpec> = {
  doc: { content: "block+" },
  paragraph: {
    group: "block",
    content: "inline*",
    parseDOM: [{ tag: "p" }],
    toDOM: () => ["p", 0],
  },
  heading: {
    group: "block",
    content: "inline*",
    attrs: { level: { default: 2 } },
    defining: true,
    parseDOM: [1, 2, 3, 4, 5, 6].map((l) => ({ tag: `h${l}`, attrs: { level: Math.min(4, Math.max(2, l)) } })),
    toDOM: (n) => [`h${n.attrs.level}`, 0],
  },
  blockquote: {
    group: "block",
    content: "block+",
    defining: true,
    parseDOM: [{ tag: "blockquote" }],
    toDOM: () => ["blockquote", 0],
  },
  pullquote: {
    group: "block",
    content: "inline*",
    defining: true,
    parseDOM: [{ tag: "aside.pullquote" }, { tag: "div.pullquote" }],
    toDOM: () => ["aside", { class: "pullquote" }, 0],
  },
  bullet_list: {
    group: "block",
    content: "list_item+",
    parseDOM: [{ tag: "ul" }],
    toDOM: () => ["ul", 0],
  },
  ordered_list: {
    group: "block",
    content: "list_item+",
    attrs: { order: { default: 1 } },
    parseDOM: [{ tag: "ol", getAttrs: (d) => ({ order: Number((d as HTMLElement).getAttribute("start") || 1) }) }],
    toDOM: (n) => (n.attrs.order === 1 ? ["ol", 0] : ["ol", { start: n.attrs.order }, 0]),
  },
  list_item: {
    content: "paragraph block*",
    defining: true,
    parseDOM: [{ tag: "li" }],
    toDOM: () => ["li", 0],
  },
  horizontal_rule: {
    group: "block",
    parseDOM: [{ tag: "hr" }],
    toDOM: () => ["hr"],
  },
  code_block: {
    group: "block",
    content: "text*",
    marks: "",
    code: true,
    defining: true,
    parseDOM: [{ tag: "pre", preserveWhitespace: "full" }],
    toDOM: () => ["pre", ["code", 0]],
  },
  image: {
    group: "block",
    atom: true,
    draggable: true,
    attrs: { src: {}, alt: { default: "" }, caption: { default: "" }, size: { default: "normal" } },
    parseDOM: [
      {
        tag: "figure",
        getAttrs: (d) => {
          const el = d as HTMLElement;
          const img = el.querySelector("img");
          if (!img) return false;
          return { src: img.getAttribute("src"), alt: img.getAttribute("alt") || "", caption: el.querySelector("figcaption")?.textContent || "" };
        },
      },
      { tag: "img[src]", getAttrs: (d) => ({ src: (d as HTMLElement).getAttribute("src"), alt: (d as HTMLElement).getAttribute("alt") || "" }) },
    ],
    toDOM: (n) => ["figure", { class: `img-${n.attrs.size}` }, ["img", { src: n.attrs.src, alt: n.attrs.alt }], ["figcaption", n.attrs.caption]],
  },
  embed: {
    group: "block",
    atom: true,
    draggable: true,
    attrs: { url: {} },
    parseDOM: [{ tag: "div[data-embed]", getAttrs: (d) => ({ url: (d as HTMLElement).dataset.embed }) }],
    toDOM: (n) => ["div", { "data-embed": n.attrs.url }],
  },
  button: {
    group: "block",
    atom: true,
    attrs: { label: { default: "Assine" }, href: { default: "" } },
    parseDOM: [{ tag: "p.cta a", getAttrs: (d) => ({ label: (d as HTMLElement).textContent, href: (d as HTMLElement).getAttribute("href") }) }],
    toDOM: (n) => ["p", { class: "cta" }, ["a", { href: n.attrs.href }, n.attrs.label]],
  },
  paywall: {
    group: "block",
    atom: true,
    parseDOM: [{ tag: "div.paywall" }],
    toDOM: () => ["div", { class: "paywall" }],
  },
  text: { group: "inline" },
  hard_break: {
    inline: true,
    group: "inline",
    selectable: false,
    parseDOM: [{ tag: "br" }],
    toDOM: () => ["br"],
  },
  footnote: {
    inline: true,
    group: "inline",
    atom: true,
    attrs: { text: { default: "" } },
    parseDOM: [{ tag: "sup.fn", getAttrs: (d) => ({ text: (d as HTMLElement).dataset.text || "" }) }],
    toDOM: (n) => ["sup", { class: "fn", "data-text": n.attrs.text }],
  },
};

const marks: Record<string, MarkSpec> = {
  link: {
    attrs: { href: {} },
    inclusive: false,
    parseDOM: [{ tag: "a[href]", getAttrs: (d) => ({ href: (d as HTMLElement).getAttribute("href") }) }],
    toDOM: (m) => ["a", { href: m.attrs.href, rel: "noopener noreferrer", target: "_blank" }, 0],
  },
  strong: { parseDOM: [{ tag: "strong" }, { tag: "b" }], toDOM: () => ["strong", 0] },
  em: { parseDOM: [{ tag: "em" }, { tag: "i" }], toDOM: () => ["em", 0] },
  underline: { parseDOM: [{ tag: "u" }], toDOM: () => ["u", 0] },
  strike: { parseDOM: [{ tag: "s" }, { tag: "del" }], toDOM: () => ["s", 0] },
  code: { parseDOM: [{ tag: "code" }], toDOM: () => ["code", 0] },
};

export const postSchema = new Schema({ nodes, marks });

export const BLOCKS = [
  { id: "paragraph", label: "Texto" },
  { id: "h2", label: "Título" },
  { id: "h3", label: "Subtítulo" },
  { id: "h4", label: "Seção" },
  { id: "blockquote", label: "Citação" },
  { id: "pullquote", label: "Destaque" },
  { id: "bullet_list", label: "Lista" },
  { id: "ordered_list", label: "Lista numerada" },
  { id: "code_block", label: "Código" },
] as const;
export type BlockId = (typeof BLOCKS)[number]["id"];

export function emptyPost() {
  return postSchema.node("doc", null, [postSchema.node("paragraph")]);
}
