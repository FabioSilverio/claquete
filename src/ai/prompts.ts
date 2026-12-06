import type { EditorState } from "prosemirror-state";
import type { El } from "../editor/schema";
import { fromFountain, type Line } from "../editor/fountain";
import { chat, complete } from "./engine";

const UP: El[] = ["scene", "character", "transition", "shot"];

function fountainLine(t: El, text: string) {
  if (UP.includes(t)) text = text.toUpperCase();
  if (t === "transition" && !/TO:|PARA:/.test(text)) text = "> " + text;
  return text;
}

/** Fountain text of everything before the cursor (last ~maxChars). */
export function contextBefore(state: EditorState, maxChars = 1800) {
  const { $from } = state.selection;
  const idx = $from.index(0);
  const parts: string[] = [];
  let len = 0;
  for (let i = idx - 1; i >= 0 && len < maxChars; i--) {
    const n = state.doc.child(i);
    const t = n.attrs.t as El;
    const text = n.textContent.trim();
    if (!text) continue;
    const line = fountainLine(t, text);
    const next = state.doc.child(i + 1).attrs.t as El;
    const tight = (t === "character" || t === "paren" || t === "dialogue") && (next === "paren" || next === "dialogue");
    parts.unshift(line + (tight ? "\n" : "\n\n"));
    len += line.length + 2;
  }
  const cur = $from.parent;
  const t = cur.attrs.t as El;
  const partial = fountainLine(t, cur.textContent.slice(0, $from.parentOffset));
  let ctx = parts.join("");
  const prevT = idx > 0 ? (state.doc.child(idx - 1).attrs.t as El) : null;
  // A dialogue line glued to its speaker; anything else gets the blank line Fountain expects.
  if ((t === "dialogue" || t === "paren") && (prevT === "character" || prevT === "paren" || prevT === "dialogue")) ctx = ctx.replace(/\n\n$/, "\n");
  return { ctx: ctx + partial, partial, t };
}

export async function ghostFor(state: EditorState, title: string): Promise<string | null> {
  const { ctx, partial, t } = contextBefore(state);
  if (t === "transition") return null;
  const header = `Roteiro de cinema em formato Fountain, escrito em português do Brasil.\nTítulo: ${title || "Sem título"}\n\n`;
  const out = await complete(header + ctx, { maxTokens: t === "action" ? 40 : 28, stop: ["\n"], temperature: 0.6 });
  if (!out) return null;
  let g = out.split("\n")[0].replace(/\s+$/, "");
  if (!partial.trim()) g = g.trimStart();
  else if (/\s$/.test(partial)) g = g.trimStart();
  if (t === "character") g = g.replace(/[a-zà-ÿ].*$/, "").trimEnd();
  if (!g.trim() || g.length < 2) return null;
  return g.slice(0, 160);
}

const SYSTEM = `Você é um roteirista experiente e coautor. Escreve em português do Brasil, em formato Fountain:
- Cabeçalho de cena em maiúsculas (INT. LOCAL - DIA).
- Nome do personagem em MAIÚSCULAS numa linha, a fala logo abaixo.
- Rubricas (ação) curtas, visuais, no presente.
Nunca explique nada. Responda só com o texto pedido.`;

export type IdeaMode = "continue" | "rewrite" | "ideas";

export async function ideas(state: EditorState, title: string, mode: IdeaMode): Promise<Line[][] | null> {
  const { ctx } = contextBefore(state, 2000);
  const cur = state.selection.$from.parent;
  const curText = cur.textContent.trim();
  const seen = new Set(
    ctx
      .split(/\n+/)
      .map((l) => l.trim().toUpperCase())
      .filter(Boolean),
  );
  const asks: Record<IdeaMode, string[]> = {
    continue: [
      "Continue a cena exatamente de onde o texto parou, com 3 a 6 elementos novos (ação e diálogos). Não repita nada do que já foi escrito.",
      "Continue a cena de onde parou, com 3 a 6 elementos novos, levando a um rumo inesperado. Não repita nada do que já foi escrito.",
    ],
    rewrite: [1, 2, 3].map(
      (i) => `Reescreva esta linha do roteiro de um jeito diferente (versão ${i}), mais afiada e com mais subtexto, mesmo tom: "${curText}". Responda só com a nova linha.`,
    ),
    ideas: [1, 2, 3].map(
      (i) => `Dê uma ideia surpreendente (ideia ${i} de 3, fuja do óbvio) do que pode acontecer a seguir nesta cena, em uma ou duas frases de ação no presente.`,
    ),
  };
  const out: Line[][] = [];
  for (const ask of asks[mode]) {
    const r = await chat(
      [
        { role: "system", content: SYSTEM },
        { role: "user", content: `Título: ${title || "Sem título"}\n\nRoteiro até agora:\n\n${ctx}\n\n---\n${ask}` },
      ],
      { maxTokens: mode === "continue" ? 220 : 90, temperature: mode === "rewrite" ? 0.9 : 0.85 },
    );
    if (r === null) return out.length ? out : null;
    const b = r.replace(/^```\w*|```$/g, "").trim();
    if (!b) continue;
    const strip = (x: string) => x.replace(/^["“]|["”]$/g, "").replace(/^[-•*\d.)\s]+/, "");
    if (mode === "rewrite") out.push([{ t: cur.attrs.t as El, text: strip(b.split("\n")[0]) }]);
    else if (mode === "ideas") out.push([{ t: "action", text: strip(b).replace(/\n+/g, " ") }]);
    else {
      // small models love to echo the script back: keep only what's new, stop at the first loop
      const lines = fromFountain("\n" + b + "\n").lines.filter((l) => l.t === "character" || !seen.has(l.text.trim().toUpperCase()));
      const uniq: Line[] = [];
      for (const l of lines) {
        if (l.t !== "character" && uniq.some((u) => u.text === l.text)) break;
        uniq.push(l);
      }
      while (uniq.length && uniq[uniq.length - 1].t === "character") uniq.pop();
      if (uniq.length) out.push(uniq.slice(0, 8));
    }
  }
  return out;
}

const POST_SYSTEM = `Você é um editor e coautor de newsletters e blogs em português do Brasil.
Escreve com clareza, ritmo e voz pessoal, sem clichês, sem listas desnecessárias e sem emojis.
Nunca explique o que fez. Responda só com o texto pedido.`;

/** Blog/newsletter suggestions: paragraphs to continue, rewrites of the current one, or titles. */
export async function postIdeas(state: EditorState, title: string, mode: IdeaMode): Promise<string[] | null> {
  const end = state.selection.from;
  const ctx = state.doc.textBetween(Math.max(0, end - 3000), end, "\n\n", " ").slice(-2200);
  const whole = state.doc.textBetween(0, state.doc.content.size, "\n\n", " ").slice(0, 2400);
  const cur = state.selection.$from.parent.textContent.trim();
  const asks: string[] =
    mode === "continue"
      ? [
          "Escreva o próximo parágrafo deste texto, continuando exatamente de onde parou. Um parágrafo só.",
          "Escreva um próximo parágrafo alternativo, que leve o texto para um ângulo novo e interessante. Um parágrafo só.",
        ]
      : mode === "rewrite"
        ? [1, 2, 3].map((i) => `Reescreva este parágrafo (versão ${i}), mais claro, vivo e enxuto, mantendo a voz do autor:\n\n"${cur}"\n\nResponda só com o parágrafo reescrito.`)
        : ["Sugira 5 títulos fortes e específicos para este texto, no estilo de uma boa newsletter. Um por linha, sem numeração, sem aspas."];
  const out: string[] = [];
  for (const ask of asks) {
    const body = mode === "ideas" ? `Título provisório: ${title || "Sem título"}\n\nTexto:\n\n${whole}` : `Título: ${title || "Sem título"}\n\nTexto até agora:\n\n${ctx}`;
    const r = await chat(
      [
        { role: "system", content: POST_SYSTEM },
        { role: "user", content: `${body}\n\n---\n${ask}` },
      ],
      { maxTokens: mode === "ideas" ? 160 : 260, temperature: 0.85 },
    );
    if (r === null) return out.length ? out : null;
    const clean = r.replace(/^```\w*|```$/g, "").trim();
    if (!clean) continue;
    if (mode === "ideas")
      out.push(
        ...clean
          .split("\n")
          .map((l) => l.replace(/^[-•*\d.)\s]+/, "").replace(/^["“]|["”]$/g, "").trim())
          .filter((l) => l.length > 3)
          .slice(0, 5),
      );
    else out.push(clean.replace(/^["“]|["”]$/g, "").split(/\n{2,}/)[0].trim());
  }
  return out;
}
