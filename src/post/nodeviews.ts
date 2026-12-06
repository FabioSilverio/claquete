import type { Node as PMNode } from "prosemirror-model";
import type { EditorView, NodeView } from "prosemirror-view";
import { embedKind } from "./commands";

type GetPos = () => number | undefined;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function setAttrs(view: EditorView, getPos: GetPos, attrs: Record<string, unknown>) {
  const pos = getPos();
  if (pos === undefined) return;
  const node = view.state.doc.nodeAt(pos);
  if (!node) return;
  view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs }));
}

/** Inputs inside atoms keep their own events; ProseMirror stays out of their way. */
const base = {
  stopEvent: (e: Event) => e.target instanceof HTMLInputElement || (e.target as HTMLElement)?.closest?.(".nv-tools") != null,
  ignoreMutation: () => true,
};

export function imageView(node: PMNode, view: EditorView, getPos: GetPos): NodeView {
  const dom = el("figure", `nv-img img-${node.attrs.size}`);
  const img = el("img");
  img.src = node.attrs.src;
  img.alt = node.attrs.alt;
  img.draggable = false;
  const cap = el("input", "nv-cap");
  cap.placeholder = "Escreva uma legenda (opcional)";
  cap.value = node.attrs.caption;
  cap.addEventListener("change", () => setAttrs(view, getPos, { caption: cap.value }));
  cap.addEventListener("keydown", (e) => e.key === "Enter" && (cap.blur(), view.focus()));
  const tools = el("div", "nv-tools");
  const sizes: [string, string][] = [
    ["normal", "Normal"],
    ["wide", "Largo"],
    ["full", "Tela cheia"],
  ];
  const btns = sizes.map(([k, label]) => {
    const b = el("button", k === node.attrs.size ? "on" : "", label);
    b.type = "button";
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", () => setAttrs(view, getPos, { size: k }));
    tools.appendChild(b);
    return [k, b] as const;
  });
  dom.append(tools, img, cap);
  return {
    ...base,
    dom,
    update(n) {
      if (n.type !== node.type) return false;
      node = n;
      dom.className = `nv-img img-${n.attrs.size}`;
      if (img.src !== n.attrs.src) img.src = n.attrs.src;
      if (document.activeElement !== cap) cap.value = n.attrs.caption;
      btns.forEach(([k, b]) => b.classList.toggle("on", k === n.attrs.size));
      return true;
    },
    selectNode: () => dom.classList.add("sel"),
    deselectNode: () => dom.classList.remove("sel"),
  };
}

export function embedView(node: PMNode): NodeView {
  const dom = el("div", "nv-embed");
  const { kind, src } = embedKind(node.attrs.url);
  if (kind === "link") {
    const a = el("a", "nv-link");
    a.href = src;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    let host = src;
    try {
      host = new URL(src).hostname.replace(/^www\./, "");
    } catch {
      /* not a URL */
    }
    a.append(el("span", "nv-link-host", host), el("span", "nv-link-url", src));
    dom.appendChild(a);
  } else {
    const f = el("iframe");
    f.src = src;
    f.loading = "lazy";
    f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    f.className = `nv-frame nv-${kind}`;
    dom.appendChild(f);
  }
  return {
    ...base,
    dom,
    selectNode: () => dom.classList.add("sel"),
    deselectNode: () => dom.classList.remove("sel"),
  };
}

export function buttonView(node: PMNode, view: EditorView, getPos: GetPos): NodeView {
  const dom = el("div", "nv-btn");
  const face = el("span", "nv-btn-face", node.attrs.label);
  const tools = el("div", "nv-tools nv-btn-edit");
  const label = el("input");
  label.placeholder = "Texto do botão";
  label.value = node.attrs.label;
  const href = el("input");
  href.placeholder = "Link (https://…)";
  href.value = node.attrs.href;
  for (const [i, k] of [
    [label, "label"],
    [href, "href"],
  ] as const) {
    i.addEventListener("input", () => {
      if (k === "label") face.textContent = i.value || "Botão";
    });
    i.addEventListener("change", () => setAttrs(view, getPos, { [k]: i.value }));
    i.addEventListener("keydown", (e) => e.key === "Enter" && (i.blur(), view.focus()));
  }
  tools.append(label, href);
  dom.append(face, tools);
  return {
    ...base,
    dom,
    update(n) {
      if (n.type !== node.type) return false;
      face.textContent = n.attrs.label || "Botão";
      return true;
    },
    selectNode: () => {
      dom.classList.add("sel");
      setTimeout(() => label.focus(), 0);
    },
    deselectNode: () => dom.classList.remove("sel"),
  };
}

export function footnoteView(node: PMNode, view: EditorView, getPos: GetPos): NodeView {
  const dom = el("sup", "nv-fn");
  const pop = el("span", "nv-tools nv-fn-pop");
  const input = el("input");
  input.placeholder = "Texto da nota de rodapé";
  input.value = node.attrs.text;
  input.addEventListener("change", () => setAttrs(view, getPos, { text: input.value }));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === "Escape") {
      e.preventDefault();
      setAttrs(view, getPos, { text: input.value });
      view.focus();
    }
  });
  pop.appendChild(input);
  dom.appendChild(pop);
  return {
    ...base,
    dom,
    update(n) {
      if (n.type !== node.type) return false;
      if (document.activeElement !== input) input.value = n.attrs.text;
      dom.title = n.attrs.text;
      return true;
    },
    selectNode: () => {
      dom.classList.add("sel");
      setTimeout(() => input.focus(), 0);
    },
    deselectNode: () => dom.classList.remove("sel"),
  };
}

export function paywallView(): NodeView {
  const dom = el("div", "nv-paywall");
  dom.append(el("span", "", "Só para assinantes pagos a partir daqui"));
  return { dom, ignoreMutation: () => true, selectNode: () => dom.classList.add("sel"), deselectNode: () => dom.classList.remove("sel") };
}
