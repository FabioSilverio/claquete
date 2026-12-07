import { Node as PMNode } from "prosemirror-model";
import { schema, type El } from "./schema";

export type Line = { t: El; text: string };

const SCENE_RE = /^(int|ext|est|int\.?\/ext|ext\.?\/int|i\/e|e\/i)[.\s]/i;
const TRANS_RE = /^[A-ZÀ-Ý0-9 .'’]+(TO:|PARA:)$/;

export function isSceneText(s: string) {
  return SCENE_RE.test(s.trim());
}

/* ------------------------------ doc <-> lines ----------------------------- */

export function docToLines(doc: PMNode): Line[] {
  const out: Line[] = [];
  doc.forEach((n) => out.push({ t: n.attrs.t as El, text: n.textContent }));
  return out;
}

export function linesToDoc(lines: Line[]): PMNode {
  const nodes = (lines.length ? lines : [{ t: "scene" as El, text: "" }]).map((l) =>
    schema.node("line", { t: l.t }, l.text ? schema.text(l.text) : undefined),
  );
  return schema.node("doc", null, nodes);
}

/* --------------------------------- Fountain -------------------------------- */

function inlineFountain(n: PMNode) {
  let s = "";
  n.forEach((t) => {
    let txt = t.text || "";
    const m = t.marks.map((x) => x.type.name);
    if (m.includes("underline")) txt = `_${txt}_`;
    if (m.includes("em")) txt = `*${txt}*`;
    if (m.includes("strong")) txt = `**${txt}**`;
    s += txt;
  });
  return s;
}

export function toFountain(doc: PMNode, title: string, author = ""): string {
  const parts: string[] = [];
  if (title || author) {
    const tp = [`Title: ${title || "Sem título"}`];
    if (author.trim()) tp.push(`Credit: Escrito por`, `Author: ${author.trim()}`);
    parts.push(tp.join("\n") + "\n");
  }
  let prev: El | null = null;
  doc.forEach((n) => {
    const t = n.attrs.t as El;
    let text = inlineFountain(n).trim();
    if (!text) return;
    const tight = (prev === "character" || prev === "paren" || prev === "dialogue") && (t === "paren" || t === "dialogue");
    if (t === "scene") text = (isSceneText(text) ? "" : ".") + text.toUpperCase();
    if (t === "character") text = /^[^a-zà-ÿ]*$/.test(text) && !/^[0-9]/.test(text) ? text.toUpperCase() : "@" + text.toUpperCase();
    if (t === "transition") text = TRANS_RE.test(text.toUpperCase()) ? text.toUpperCase() : "> " + text.toUpperCase();
    if (t === "shot") text = "!" + text.toUpperCase();
    if (t === "paren" && !text.startsWith("(")) text = `(${text})`;
    if (t === "action" && (isSceneText(text) || /^[A-ZÀ-Ý0-9 ]+$/.test(text))) text = "!" + text;
    parts.push((tight ? "" : "\n") + text);
    prev = t;
  });
  return parts.join("\n").replace(/^\n+/, "").trim() + "\n";
}

export function fromFountain(src: string): { title: string; lines: Line[] } {
  let body = src.replace(/\r\n?/g, "\n");
  let title = "";
  // title page: key: value pairs before the first blank line
  const tp = body.match(/^((?:[A-Za-z ]+:.*\n?(?:[ \t]+.*\n?)*)+)\n/);
  if (tp && /^(title|credit|author|authors|source|draft date|contact)\s*:/im.test(tp[1])) {
    const m = tp[1].match(/^title\s*:\s*(.*)$/im);
    if (m) title = m[1].replace(/[*_]/g, "").trim();
    body = body.slice(tp[0].length);
  }
  body = body.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\[\[[\s\S]*?\]\]/g, "");
  const raw = body.split("\n");
  const lines: Line[] = [];
  let inDialogue = false;
  for (let i = 0; i < raw.length; i++) {
    const l = raw[i].replace(/\s+$/, "");
    const trimmed = l.trim();
    const prevBlank = i === 0 || raw[i - 1].trim() === "";
    const nextBlank = i === raw.length - 1 || raw[i + 1].trim() === "";
    if (!trimmed) {
      inDialogue = false;
      continue;
    }
    if (/^(=|#)/.test(trimmed)) continue; // synopses, sections
    const clean = trimmed.replace(/\*\*|\*|_/g, "");
    if (inDialogue) {
      lines.push({ t: /^\(.*\)$/.test(clean) ? "paren" : "dialogue", text: clean });
      continue;
    }
    if (clean.startsWith("!")) {
      lines.push({ t: "action", text: clean.slice(1) });
      continue;
    }
    if (clean.startsWith(".") && !clean.startsWith("..")) {
      lines.push({ t: "scene", text: clean.slice(1).replace(/\s*#.*#$/, "") });
      continue;
    }
    if (prevBlank && isSceneText(clean)) {
      lines.push({ t: "scene", text: clean.replace(/\s*#.*#$/, "") });
      continue;
    }
    if (clean.startsWith(">") && !clean.endsWith("<")) {
      lines.push({ t: "transition", text: clean.slice(1).trim() });
      continue;
    }
    if (prevBlank && nextBlank && TRANS_RE.test(clean)) {
      lines.push({ t: "transition", text: clean });
      continue;
    }
    if (clean.startsWith("@") || (prevBlank && !nextBlank && /^[^a-zà-ÿ]+$/.test(clean.replace(/\(.*\)/, "")) && /[A-ZÀ-Ý]/.test(clean))) {
      lines.push({ t: "character", text: clean.replace(/^@/, "").replace(/\s*\^$/, "") });
      inDialogue = true;
      continue;
    }
    lines.push({ t: "action", text: clean.replace(/^>\s*|\s*<$/g, "") });
  }
  return { title, lines };
}

/* ----------------------------------- FDX ----------------------------------- */

const FDX_TYPE: Record<El, string> = {
  scene: "Scene Heading",
  action: "Action",
  character: "Character",
  paren: "Parenthetical",
  dialogue: "Dialogue",
  transition: "Transition",
  shot: "Shot",
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function toFDX(doc: PMNode, title: string, author = ""): string {
  const paras: string[] = [];
  doc.forEach((n) => {
    const t = n.attrs.t as El;
    let text = n.textContent.trim();
    if (!text) return;
    if (t !== "action" && t !== "dialogue" && t !== "paren") text = text.toUpperCase();
    paras.push(`    <Paragraph Type="${FDX_TYPE[t]}"><Text>${esc(text)}</Text></Paragraph>`);
  });
  const credit = author.trim()
    ? `\n      <Paragraph Alignment="Center" Type="Action"><Text>Escrito por ${esc(author.trim())}</Text></Paragraph>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>
<FinalDraft DocumentType="Script" Template="No" Version="5">
  <Content>
${paras.join("\n")}
  </Content>
  <TitlePage>
    <Content>
      <Paragraph Alignment="Center" Type="Action"><Text>${esc(title.toUpperCase())}</Text></Paragraph>${credit}
    </Content>
  </TitlePage>
</FinalDraft>
`;
}

export function fromFDX(xml: string): { title: string; lines: Line[] } {
  const dom = new DOMParser().parseFromString(xml, "application/xml");
  const rev = Object.fromEntries(Object.entries(FDX_TYPE).map(([k, v]) => [v, k])) as Record<string, El>;
  const lines: Line[] = [];
  dom.querySelectorAll("FinalDraft > Content > Paragraph").forEach((p) => {
    const t = rev[p.getAttribute("Type") || ""] || "action";
    const text = Array.from(p.querySelectorAll("Text")).map((x) => x.textContent || "").join("");
    if (text.trim()) lines.push({ t, text: text.trim() });
  });
  const titleEl = dom.querySelector("TitlePage Paragraph Text");
  return { title: titleEl?.textContent?.trim() || "", lines };
}

/* ------------------------------ starter script ----------------------------- */

export const STARTER: Line[] = [
  { t: "transition", text: "FADE IN:" },
  { t: "scene", text: "INT. CAFÉ DA ESQUINA - NOITE" },
  { t: "action", text: "Chuva fina escorre pela vitrine. LUÍSA (30), casaco encharcado, encara uma xícara que já esfriou faz tempo." },
  { t: "action", text: "A porta range. TOMÁS (32) entra, sacudindo o guarda-chuva." },
  { t: "character", text: "TOMÁS" },
  { t: "paren", text: "(sem fôlego)" },
  { t: "dialogue", text: "Desculpa. O metrô parou entre duas estações." },
  { t: "character", text: "LUÍSA" },
  { t: "dialogue", text: "Duas horas, Tomás. Duas horas parado entre duas estações?" },
  { t: "action", text: "Ele senta. Pega a xícara dela, toma um gole, faz careta." },
  { t: "character", text: "TOMÁS" },
  { t: "dialogue", text: "Tá gelado." },
  { t: "character", text: "LUÍSA" },
  { t: "dialogue", text: "Tava quente quando eu cheguei." },
  { t: "transition", text: "CORTA PARA:" },
  { t: "scene", text: "EXT. RUA DO CAFÉ - CONTÍNUO" },
  { t: "action", text: "" },
];
