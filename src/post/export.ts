import { DOMSerializer, type Node as PMNode, type Mark } from "prosemirror-model";
import { postSchema as s } from "./schema";
import { embedKind } from "./commands";

export type PostMeta = { title: string; subtitle: string; cover: string };

const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Clean, portable HTML: what you paste into Substack, Medium, WordPress or an e-mail. */
export function toHTML(doc: PMNode, meta: PostMeta, opts: { full?: boolean } = {}) {
  const host = document.createElement("div");
  host.appendChild(DOMSerializer.fromSchema(s).serializeFragment(doc.content));
  host.querySelectorAll("div[data-embed]").forEach((d) => {
    const url = (d as HTMLElement).dataset.embed || "";
    const { kind, src } = embedKind(url);
    const out = document.createElement(kind === "link" ? "p" : "div");
    out.innerHTML =
      kind === "link"
        ? `<a href="${esc(src)}">${esc(src)}</a>`
        : `<iframe src="${esc(src)}" width="100%" height="${kind === "spotify" ? 152 : 400}" frameborder="0" allowfullscreen></iframe>`;
    d.replaceWith(out);
  });
  const notes: string[] = [];
  host.querySelectorAll("sup.fn").forEach((f) => {
    const n = notes.push((f as HTMLElement).dataset.text || "");
    f.innerHTML = `<a href="#nota-${n}" id="ref-${n}">${n}</a>`;
    f.removeAttribute("data-text");
  });
  host.querySelectorAll("div.paywall").forEach((p) => p.replaceWith(document.createComment(" paywall ")));
  host.querySelectorAll("figure").forEach((f) => {
    const cap = f.querySelector("figcaption");
    if (cap && !cap.textContent) cap.remove();
  });
  let body = host.innerHTML;
  if (notes.length) body += `<hr><ol class="notas">${notes.map((t, i) => `<li id="nota-${i + 1}">${esc(t)} <a href="#ref-${i + 1}">↩</a></li>`).join("")}</ol>`;
  const head = `${meta.cover ? `<img src="${meta.cover}" alt="">` : ""}<h1>${esc(meta.title || "Sem título")}</h1>${meta.subtitle ? `<h3 class="subtitle">${esc(meta.subtitle)}</h3>` : ""}`;
  if (!opts.full) return head + body;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(meta.title)}</title>
<style>body{max-width:680px;margin:48px auto;padding:0 20px;font:19px/1.65 Georgia,'Newsreader',serif;color:#1c1915}h1{font-size:2.4em;line-height:1.1;letter-spacing:-.02em}h2,h3,h4{line-height:1.2}.subtitle{font-weight:400;color:#5f584f}img{max-width:100%;border-radius:6px}figcaption{font-size:.8em;color:#777;text-align:center}blockquote{border-left:3px solid #f0532c;margin:0;padding-left:20px;color:#444}aside.pullquote{font-size:1.4em;text-align:center;font-style:italic;margin:1.6em 0}p.cta{text-align:center}p.cta a{display:inline-block;background:#f0532c;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-family:system-ui;font-weight:600}pre{background:#f4f1ec;padding:16px;border-radius:8px;overflow:auto}</style>
</head><body>${head}${body}</body></html>`;
}

function inlineMD(n: PMNode): string {
  let out = "";
  n.forEach((c) => {
    if (c.type === s.nodes.hard_break) return void (out += "  \n");
    if (c.type === s.nodes.footnote) return void (out += "[^n]");
    let t = c.text || "";
    const has = (name: string) => c.marks.some((m: Mark) => m.type.name === name);
    if (has("code")) t = "`" + t + "`";
    if (has("strong")) t = `**${t}**`;
    if (has("em")) t = `*${t}*`;
    if (has("strike")) t = `~~${t}~~`;
    const link = c.marks.find((m: Mark) => m.type.name === "link");
    if (link) t = `[${t}](${link.attrs.href})`;
    out += t;
  });
  return out;
}

export function toMarkdown(doc: PMNode, meta: PostMeta) {
  const notes: string[] = [];
  const block = (n: PMNode, indent = ""): string => {
    switch (n.type.name) {
      case "paragraph":
        return indent + inlineMD(n);
      case "heading":
        return "#".repeat(n.attrs.level) + " " + inlineMD(n);
      case "pullquote":
        return "> **" + inlineMD(n) + "**";
      case "blockquote": {
        const parts: string[] = [];
        n.forEach((c) => parts.push(block(c)));
        return parts.join("\n\n").replace(/^/gm, "> ");
      }
      case "bullet_list":
      case "ordered_list": {
        const parts: string[] = [];
        let i = n.attrs.order || 1;
        n.forEach((li) => {
          const bullet = n.type.name === "bullet_list" ? "- " : `${i++}. `;
          const inner: string[] = [];
          li.forEach((c) => inner.push(block(c)));
          parts.push(bullet + inner.join("\n\n").replace(/\n/g, "\n   "));
        });
        return parts.join("\n");
      }
      case "code_block":
        return "```\n" + n.textContent + "\n```";
      case "horizontal_rule":
        return "---";
      case "image":
        return `![${n.attrs.alt || n.attrs.caption}](${n.attrs.src.startsWith("data:") ? "imagem-embutida" : n.attrs.src})${n.attrs.caption ? `\n*${n.attrs.caption}*` : ""}`;
      case "embed":
        return n.attrs.url;
      case "button":
        return `[**${n.attrs.label}**](${n.attrs.href})`;
      case "paywall":
        return "<!-- paywall -->";
      default:
        return n.textContent;
    }
  };
  const parts: string[] = [`# ${meta.title || "Sem título"}`];
  if (meta.subtitle) parts.push(`*${meta.subtitle}*`);
  doc.forEach((n) => {
    let b = block(n);
    b = b.replace(/\[\^n\]/g, () => `[^${notes.push("") }]`);
    parts.push(b);
  });
  let i = 0;
  doc.descendants((n) => {
    if (n.type === s.nodes.footnote) notes[i++] = n.attrs.text;
  });
  if (notes.length) parts.push(notes.map((t, k) => `[^${k + 1}]: ${t}`).join("\n"));
  return parts.join("\n\n") + "\n";
}

export async function copyRich(doc: PMNode, meta: PostMeta) {
  const html = toHTML(doc, meta);
  const md = toMarkdown(doc, meta);
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([md], { type: "text/plain" }) }),
    ]);
    return true;
  } catch {
    // Fallback: copy a rendered selection
    const div = document.createElement("div");
    div.innerHTML = html;
    div.style.cssText = "position:fixed;left:-9999px;top:0";
    document.body.appendChild(div);
    const r = document.createRange();
    r.selectNodeContents(div);
    const sel = getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
    const ok = document.execCommand("copy");
    sel.removeAllRanges();
    div.remove();
    return ok;
  }
}
