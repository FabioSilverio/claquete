import type { Node as PMNode } from "prosemirror-model";
import { fromFDX, fromFountain, toFDX, toFountain, type Line } from "../editor/fountain";

type Bridge = { printPDF?: (name: string) => Promise<boolean>; isElectron?: boolean };
export const bridge = (window as unknown as { claquete?: Bridge }).claquete;

export const slug = (s: string) =>
  (s || "texto")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\w\- ]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase() || "texto";

export function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function exportFountain(doc: PMNode, title: string, author = "") {
  download(`${slug(title)}.fountain`, toFountain(doc, title, author), "text/plain;charset=utf-8");
}

export function exportFDX(doc: PMNode, title: string, author = "") {
  download(`${slug(title)}.fdx`, toFDX(doc, title, author), "application/xml");
}

export async function exportPDF(title: string) {
  if (bridge?.printPDF) {
    await bridge.printPDF(`${slug(title)}.pdf`);
    return;
  }
  const prev = document.title;
  document.title = title || "Texto";
  window.print();
  document.title = prev;
}

export type Picked = { kind: "script"; title: string; lines: Line[] } | { kind: "post"; title: string; html: string };

const escHTML = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function mdInline(x: string) {
  return escHTML(x)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '<img src="$2" alt="$1">')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
    .replace(/~~([^~]+)~~/g, "<s>$1</s>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

/** Small Markdown reader: enough for posts written elsewhere (headings, lists, quotes, code, images). */
export function mdToHTML(md: string) {
  const out: string[] = [];
  const lines = (b: string) => b.split("\n");
  for (const raw of md.replace(/\r\n?/g, "\n").split(/\n{2,}/)) {
    const b = raw.trim();
    if (!b) continue;
    const h = b.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      const l = Math.min(4, h[1].length + 1);
      out.push(`<h${l}>${mdInline(h[2])}</h${l}>`);
    } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(b)) out.push("<hr>");
    else if (b.startsWith("```")) out.push(`<pre><code>${escHTML(b.replace(/^```\w*\n?|```$/g, ""))}</code></pre>`);
    else if (lines(b).every((l) => /^>\s?/.test(l))) out.push(`<blockquote><p>${mdInline(b.replace(/^>\s?/gm, "").replace(/\n/g, " "))}</p></blockquote>`);
    else if (lines(b).every((l) => /^\s*[-*+]\s+/.test(l))) out.push(`<ul>${lines(b).map((l) => `<li><p>${mdInline(l.replace(/^\s*[-*+]\s+/, ""))}</p></li>`).join("")}</ul>`);
    else if (lines(b).every((l) => /^\s*\d+[.)]\s+/.test(l))) out.push(`<ol>${lines(b).map((l) => `<li><p>${mdInline(l.replace(/^\s*\d+[.)]\s+/, ""))}</p></li>`).join("")}</ol>`);
    else if (/^!\[[^\]]*\]\([^)]+\)$/.test(b)) out.push(`<figure>${mdInline(b)}</figure>`);
    else out.push(`<p>${mdInline(b).replace(/\n/g, "<br>")}</p>`);
  }
  return out.join("");
}

export function pickFile(): Promise<Picked | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".fountain,.spmd,.txt,.fdx,.md,.markdown,.html,.htm,text/plain,text/markdown,text/html";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      const text = await f.text();
      const base = f.name.replace(/\.[^.]+$/, "");
      if (/\.(md|markdown)$/i.test(f.name)) {
        const t = text.match(/^#\s+(.+)$/m)?.[1]?.trim();
        return resolve({ kind: "post", title: t || base, html: mdToHTML(t ? text.replace(/^#\s+.+$/m, "") : text) });
      }
      if (/\.html?$/i.test(f.name)) {
        const doc = new DOMParser().parseFromString(text, "text/html");
        const h1 = doc.querySelector("h1");
        const t = h1?.textContent?.trim();
        h1?.remove();
        return resolve({ kind: "post", title: t || doc.title || base, html: doc.body.innerHTML });
      }
      const parsed = /\.fdx$/i.test(f.name) || text.includes("<FinalDraft") ? fromFDX(text) : fromFountain(text);
      resolve({ kind: "script", title: parsed.title || base, lines: parsed.lines });
    };
    input.click();
  });
}
