import { Plugin, PluginKey, type EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { insertButton, insertEmbed, insertFootnote, insertHR, insertImage, insertPaywall, pickImage, setBlock } from "./commands";
import { postSchema as s, type BlockId } from "./schema";
import { askText } from "../ui/Ask";

export type SlashItem = { id: string; label: string; hint: string; keys: string; run: (v: EditorView) => void | Promise<void> };

const block = (id: BlockId) => (v: EditorView) => setBlock(v, id);

export const SLASH: SlashItem[] = [
  { id: "h2", label: "Título", hint: "Seção grande", keys: "titulo heading h2 cabecalho", run: block("h2") },
  { id: "h3", label: "Subtítulo", hint: "Seção média", keys: "subtitulo h3", run: block("h3") },
  { id: "h4", label: "Seção", hint: "Título pequeno", keys: "secao h4", run: block("h4") },
  { id: "bullet_list", label: "Lista", hint: "Com marcadores", keys: "lista bullet marcadores ul", run: block("bullet_list") },
  { id: "ordered_list", label: "Lista numerada", hint: "1, 2, 3", keys: "numerada ordenada ol", run: block("ordered_list") },
  { id: "blockquote", label: "Citação", hint: "Recuada, com fio", keys: "citacao quote aspas", run: block("blockquote") },
  { id: "pullquote", label: "Citação em destaque", hint: "Grande e centralizada", keys: "destaque pullquote", run: block("pullquote") },
  {
    id: "image",
    label: "Imagem",
    hint: "Do computador ou celular",
    keys: "imagem foto image figura",
    run: async (v) => {
      const src = await pickImage();
      if (src) insertImage(v, src);
    },
  },
  {
    id: "embed",
    label: "Vídeo ou link",
    hint: "YouTube, Vimeo, Spotify…",
    keys: "video youtube vimeo spotify embed link incorporar",
    run: async (v) => {
      const url = await askText("Vídeo ou link", "Cole o link do YouTube, Vimeo, Spotify ou de uma página");
      if (url) insertEmbed(v, url);
    },
  },
  { id: "button", label: "Botão", hint: "Assine, compartilhe, link", keys: "botao button cta assinar", run: insertButton },
  { id: "footnote", label: "Nota de rodapé", hint: "Numerada no fim", keys: "nota rodape footnote", run: insertFootnote },
  { id: "hr", label: "Divisor", hint: "Separa trechos", keys: "divisor linha hr separador", run: insertHR },
  { id: "paywall", label: "Corte de assinantes", hint: "Daqui pra baixo, só pagantes", keys: "paywall assinantes pago corte", run: insertPaywall },
  { id: "code_block", label: "Código", hint: "Bloco monoespaçado", keys: "codigo code", run: block("code_block") },
];

export type Slash = { from: number; to: number; query: string; index: number; items: SlashItem[] } | null;
export const slashKey = new PluginKey<Slash>("slash");

const norm = (x: string) =>
  x
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

function compute(state: EditorState, prev: Slash, dismissed: boolean): Slash {
  const { $from, empty } = state.selection;
  if (!empty || $from.parent.type !== s.nodes.paragraph || dismissed) return null;
  const text = $from.parent.textBetween(0, $from.parentOffset);
  const m = text.match(/^\/([\p{L}\d ]{0,24})$/u);
  if (!m) return null;
  const q = norm(m[1].trim());
  const items = SLASH.filter((i) => !q || norm(i.label).includes(q) || i.keys.includes(q));
  if (!items.length) return null;
  return { from: $from.start(), to: $from.pos, query: m[1], index: prev && prev.query === m[1] ? Math.min(prev.index, items.length - 1) : 0, items };
}

export const slashPlugin = new Plugin<{ s: Slash; dismissed: number | null }>({
  key: slashKey as unknown as PluginKey<{ s: Slash; dismissed: number | null }>,
  state: {
    init: () => ({ s: null, dismissed: null }),
    apply(tr, prev, _o, state) {
      const meta = tr.getMeta(slashKey) as { index?: number; dismiss?: boolean } | undefined;
      let dismissed = prev.dismissed;
      if (meta?.dismiss) dismissed = state.selection.$from.start();
      else if (tr.docChanged && dismissed !== null && state.selection.$from.start() !== dismissed) dismissed = null;
      if (meta?.index !== undefined && prev.s) return { s: { ...prev.s, index: meta.index }, dismissed };
      const isDismissed = dismissed !== null && dismissed === state.selection.$from.start();
      return { s: tr.docChanged || tr.selectionSet || meta ? compute(state, prev.s, isDismissed) : prev.s, dismissed };
    },
  },
  props: {
    handleKeyDown(view, e) {
      const st = getSlash(view.state);
      if (!st) return false;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const n = st.items.length;
        view.dispatch(view.state.tr.setMeta(slashKey, { index: (st.index + (e.key === "ArrowDown" ? 1 : -1) + n) % n }));
        return true;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        runSlash(view, st.index);
        return true;
      }
      if (e.key === "Escape") {
        view.dispatch(view.state.tr.setMeta(slashKey, { dismiss: true }));
        return true;
      }
      return false;
    },
  },
});

export function getSlash(state: EditorState): Slash {
  return (slashKey.getState(state) as unknown as { s: Slash } | undefined)?.s ?? null;
}

export function runSlash(view: EditorView, index: number) {
  const st = getSlash(view.state);
  if (!st) return;
  const item = st.items[index];
  view.dispatch(view.state.tr.delete(st.from, st.to));
  void item.run(view);
}
