import { setBlockType, toggleMark, wrapIn, lift } from "prosemirror-commands";
import { wrapInList, liftListItem } from "prosemirror-schema-list";
import { NodeSelection, TextSelection, type EditorState, type Transaction } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import type { MarkType, Node as PMNode } from "prosemirror-model";
import { postSchema as s, type BlockId } from "./schema";

type Cmd = (state: EditorState, dispatch?: (tr: Transaction) => void, view?: EditorView) => boolean;

export function currentBlock(state: EditorState): BlockId {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d);
    if (n.type === s.nodes.bullet_list) return "bullet_list";
    if (n.type === s.nodes.ordered_list) return "ordered_list";
    if (n.type === s.nodes.blockquote) return "blockquote";
  }
  const p = $from.parent;
  if (p.type === s.nodes.heading) return `h${p.attrs.level}` as BlockId;
  if (p.type === s.nodes.pullquote) return "pullquote";
  if (p.type === s.nodes.code_block) return "code_block";
  return "paragraph";
}

/** Unwrap lists/quotes first so switching between any two block types just works. */
function unwrapAll(view: EditorView) {
  for (let i = 0; i < 4; i++) {
    const b = currentBlock(view.state);
    if (b === "bullet_list" || b === "ordered_list") {
      if (!liftListItem(s.nodes.list_item)(view.state, view.dispatch)) break;
    } else if (b === "blockquote") {
      if (!lift(view.state, view.dispatch)) break;
    } else break;
  }
}

export function setBlock(view: EditorView, id: BlockId) {
  const cur = currentBlock(view.state);
  unwrapAll(view);
  const st = view.state;
  const d = view.dispatch;
  if (id === cur && id !== "paragraph") {
    setBlockType(s.nodes.paragraph)(st, d);
  } else if (id === "paragraph") setBlockType(s.nodes.paragraph)(st, d);
  else if (id === "h2" || id === "h3" || id === "h4") setBlockType(s.nodes.heading, { level: Number(id[1]) })(st, d);
  else if (id === "pullquote") setBlockType(s.nodes.pullquote)(st, d);
  else if (id === "code_block") setBlockType(s.nodes.code_block)(st, d);
  else {
    setBlockType(s.nodes.paragraph)(view.state, view.dispatch);
    if (id === "blockquote") wrapIn(s.nodes.blockquote)(view.state, view.dispatch);
    else wrapInList(id === "bullet_list" ? s.nodes.bullet_list : s.nodes.ordered_list)(view.state, view.dispatch);
  }
  view.focus();
}

export function markActive(state: EditorState, type: MarkType) {
  const { from, $from, to, empty } = state.selection;
  if (empty) return !!type.isInSet(state.storedMarks || $from.marks());
  return state.doc.rangeHasMark(from, to, type);
}

export const toggle = (name: keyof typeof s.marks) => toggleMark(s.marks[name]) as Cmd;

export function linkAt(state: EditorState): string | null {
  const { $from, from, to } = state.selection;
  let href: string | null = null;
  state.doc.nodesBetween(from, Math.max(to, from + 1), (n) => {
    const m = s.marks.link.isInSet(n.marks);
    if (m) href = m.attrs.href;
  });
  if (!href) {
    const m = s.marks.link.isInSet($from.marks());
    if (m) href = m.attrs.href;
  }
  return href;
}

export function setLink(view: EditorView, href: string | null) {
  const { from, to } = view.state.selection;
  let tr = view.state.tr.removeMark(from, to, s.marks.link);
  if (href) {
    const url = /^(https?:|mailto:|\/|#)/.test(href) ? href : `https://${href}`;
    tr = tr.addMark(from, to, s.marks.link.create({ href: url }));
  }
  view.dispatch(tr);
  view.focus();
}

function insertBlock(view: EditorView, node: PMNode, selectIt = false) {
  const { $from } = view.state.selection;
  let tr = view.state.tr;
  // Replace an empty paragraph instead of leaving a blank line behind.
  if ($from.parent.type === s.nodes.paragraph && !$from.parent.content.size && $from.depth === 1) {
    tr = tr.replaceWith($from.before(), $from.after(), node);
    const after = $from.before() + node.nodeSize;
    if (after >= tr.doc.content.size || !tr.doc.nodeAt(after)) tr = tr.insert(after, s.nodes.paragraph.create());
    tr = tr.setSelection(selectIt ? NodeSelection.create(tr.doc, $from.before()) : TextSelection.near(tr.doc.resolve(after + 1)));
  } else {
    const pos = $from.after(1);
    tr = tr.insert(pos, [node, s.nodes.paragraph.create()]);
    tr = tr.setSelection(selectIt ? NodeSelection.create(tr.doc, pos) : TextSelection.near(tr.doc.resolve(pos + node.nodeSize + 1)));
  }
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

export const insertHR = (v: EditorView) => insertBlock(v, s.nodes.horizontal_rule.create());
export const insertPaywall = (v: EditorView) => insertBlock(v, s.nodes.paywall.create());
export const insertButton = (v: EditorView) => insertBlock(v, s.nodes.button.create({ label: "Assine", href: "" }), true);
export const insertEmbed = (v: EditorView, url: string) => insertBlock(v, s.nodes.embed.create({ url }));
export const insertImage = (v: EditorView, src: string, alt = "") => insertBlock(v, s.nodes.image.create({ src, alt }));

export function insertFootnote(view: EditorView) {
  const { from } = view.state.selection;
  const tr = view.state.tr.insert(from, s.nodes.footnote.create({ text: "" }));
  view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, from)));
  view.focus();
}

/** Downscale big photos before they land in the document (and in storage). */
export function fileToDataURL(file: File, max = 1600): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      if (k === 1 && file.size < 400_000) {
        const r = new FileReader();
        r.onload = () => resolve(r.result as string);
        r.readAsDataURL(file);
        return;
      }
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.86));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

export function pickImage(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async () => {
      const f = input.files?.[0];
      resolve(f ? await fileToDataURL(f) : null);
    };
    input.click();
  });
}

export function embedKind(url: string): { kind: "youtube" | "vimeo" | "spotify" | "link"; src: string } {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/);
  if (yt) return { kind: "youtube", src: `https://www.youtube-nocookie.com/embed/${yt[1]}` };
  const vm = url.match(/vimeo\.com\/(\d+)/);
  if (vm) return { kind: "vimeo", src: `https://player.vimeo.com/video/${vm[1]}` };
  const sp = url.match(/open\.spotify\.com\/(track|episode|album|playlist|show)\/(\w+)/);
  if (sp) return { kind: "spotify", src: `https://open.spotify.com/embed/${sp[1]}/${sp[2]}` };
  return { kind: "link", src: url };
}

export function postStats(doc: PMNode) {
  const text = doc.textBetween(0, doc.content.size, " ", " ");
  const words = (text.match(/\S+/g) || []).length;
  return { words, minutes: Math.max(1, Math.round(words / 220)) };
}
