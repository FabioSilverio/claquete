import type { Node as PMNode } from "prosemirror-model";
import type { El } from "./schema";

export type ACItem = { label: string; insert: string; detail?: string; reopen?: boolean };
export type AC = { kind: El; items: ACItem[]; from: number; to: number; index: number };

const PREFIXES: ACItem[] = [
  { label: "INT.", insert: "INT. ", detail: "interior", reopen: true },
  { label: "EXT.", insert: "EXT. ", detail: "exterior", reopen: true },
  { label: "INT./EXT.", insert: "INT./EXT. ", detail: "interior / exterior", reopen: true },
  { label: "EXT./INT.", insert: "EXT./INT. ", detail: "exterior / interior", reopen: true },
];
const PREFIX_RE = /^(int\.?\s*\/\s*ext\.?|ext\.?\s*\/\s*int\.?|i\/e\.?|int\.|ext\.|est\.)\s*/i;

const TIMES_PT = ["DIA", "NOITE", "CONTÍNUO", "MAIS TARDE", "MOMENTOS DEPOIS", "AMANHECER", "ENTARDECER", "MADRUGADA", "MESMO MOMENTO"];
const TIMES_EN = ["DAY", "NIGHT", "CONTINUOUS", "LATER", "MOMENTS LATER", "DAWN", "DUSK", "MORNING", "EVENING"];
const EXTENSIONS: ACItem[] = [
  { label: "(V.O.)", insert: "(V.O.)", detail: "voz over" },
  { label: "(O.S.)", insert: "(O.S.)", detail: "fora de cena" },
  { label: "(CONT'D)", insert: "(CONT'D)", detail: "continuação" },
  { label: "(O.C.)", insert: "(O.C.)", detail: "fora de quadro" },
];
const TRANSITIONS_PT = ["CORTA PARA:", "FADE IN:", "FADE OUT.", "FUSÃO PARA:", "CORTE SECO PARA:", "CORTE EM MOVIMENTO PARA:"];
const TRANSITIONS_EN = ["CUT TO:", "SMASH CUT TO:", "MATCH CUT TO:", "DISSOLVE TO:", "FADE TO BLACK."];

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase();

type Index = { locations: Map<string, number>; chars: string[]; charCount: Map<string, number>; en: number; pt: number };
let cache: { doc: PMNode | null; idx: Index | null } = { doc: null, idx: null };

export function splitHeading(text: string) {
  const m = text.match(PREFIX_RE);
  const prefix = m ? m[0] : "";
  const rest = text.slice(prefix.length);
  const dash = rest.search(/\s[-–—]\s?[^-–—]*$/);
  const location = (dash >= 0 ? rest.slice(0, dash) : rest).trim();
  const time = dash >= 0 ? rest.slice(dash).replace(/^\s[-–—]\s?/, "").trim() : "";
  return { prefix, location, time, hasDash: dash >= 0 };
}

export function charName(text: string) {
  return text.replace(/\(.*?\)/g, "").replace(/\^$/, "").trim().toUpperCase();
}

function buildIndex(doc: PMNode): Index {
  if (cache.doc === doc && cache.idx) return cache.idx;
  const locations = new Map<string, number>();
  const charCount = new Map<string, number>();
  const chars: string[] = [];
  let en = 0,
    pt = 0;
  doc.forEach((n) => {
    const t = n.attrs.t as El;
    const text = n.textContent;
    if (t === "scene") {
      const { location, time } = splitHeading(text);
      if (location) locations.set(location.toUpperCase(), (locations.get(location.toUpperCase()) || 0) + 1);
      const T = norm(time);
      if (TIMES_EN.includes(T)) en++;
      if (TIMES_PT.map(norm).includes(T)) pt++;
    } else if (t === "character") {
      const nm = charName(text);
      if (nm) {
        charCount.set(nm, (charCount.get(nm) || 0) + 1);
        chars.push(nm);
      }
    } else if (t === "transition") {
      if (/ TO:$/i.test(text)) en++;
      if (/ PARA:$/i.test(text)) pt++;
    }
  });
  const idx = { locations, chars, charCount, en, pt };
  cache = { doc, idx };
  return idx;
}

function filter(list: ACItem[], q: string) {
  const Q = norm(q.trim());
  if (!Q) return list;
  const starts = list.filter((i) => norm(i.label).startsWith(Q) && norm(i.label) !== Q);
  const incl = list.filter((i) => !norm(i.label).startsWith(Q) && norm(i.label).includes(Q));
  return [...starts, ...incl];
}

/** Characters who spoke before this line, most recent first. */
function speakersBefore(doc: PMNode, lineIndex: number) {
  const out: string[] = [];
  for (let i = lineIndex - 1; i >= 0 && out.length < 6; i--) {
    const n = doc.child(i);
    if (n.attrs.t === "scene") break;
    if (n.attrs.t === "character") {
      const nm = charName(n.textContent);
      if (nm && !out.includes(nm)) out.push(nm);
    }
  }
  return out;
}

export function computeAC(doc: PMNode, lineIndex: number, t: El, text: string): AC | null {
  const idx = buildIndex(doc);
  const en = idx.en > idx.pt;
  if (t === "scene") {
    const { prefix } = splitHeading(text);
    if (!prefix) {
      const items = filter(PREFIXES, text);
      if (!text.trim()) return { kind: t, items: PREFIXES, from: 0, to: text.length, index: 0 };
      if (items.length) return { kind: t, items, from: 0, to: text.length, index: 0 };
      return null;
    }
    const rest = text.slice(prefix.length);
    const dashAt = rest.search(/\s?[-–—]\s?[^-–—]*$/);
    if (dashAt >= 0 && /[-–—]/.test(rest)) {
      const after = rest.slice(dashAt).replace(/^\s?[-–—]\s?/, "");
      const from = text.length - after.length;
      const base = en ? [...TIMES_EN, ...TIMES_PT] : [...TIMES_PT, ...TIMES_EN];
      const items = filter(
        base.map((x) => ({ label: x, insert: x })),
        after,
      ).slice(0, 7);
      if (!items.length || (items.length === 1 && norm(items[0].label) === norm(after))) return null;
      return { kind: t, items, from, to: text.length, index: 0 };
    }
    const locs = [...idx.locations.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([l, c]) => ({ label: l, insert: l + " - ", detail: c > 1 ? `${c} cenas` : "1 cena", reopen: true }));
    const items = filter(locs, rest).filter((i) => norm(i.label) !== norm(rest.trim()));
    if (!items.length) return null;
    return { kind: t, items: items.slice(0, 7), from: prefix.length, to: text.length, index: 0 };
  }
  if (t === "character") {
    const open = text.lastIndexOf("(");
    if (open >= 0 && !text.slice(open).includes(")")) {
      const items = filter(EXTENSIONS, text.slice(open));
      return items.length ? { kind: t, items, from: open, to: text.length, index: 0 } : null;
    }
    if (/\)\s*$/.test(text)) return null;
    const recent = speakersBefore(doc, lineIndex);
    const byFreq = [...idx.charCount.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
    // the line being typed is itself in the index; don't let it count as a known name
    const self = charName(text);
    const count = (n: string) => (idx.charCount.get(n) || 0) - (n === self ? 1 : 0);
    // alternate: whoever spoke before the last speaker is the likeliest next; the last speaker goes last
    const last = recent[0];
    const names = [...new Set([...recent.slice(1), ...byFreq.filter((n) => n !== last), ...(last ? [last] : [])])].filter((n) => count(n) > 0);
    if (self && names.some((n) => norm(n) === norm(self))) return null; // already a complete name
    const items = filter(
      names.map((n) => ({ label: n, insert: n, detail: `${count(n)} falas` })),
      text,
    ).filter((i) => norm(i.label) !== norm(text.trim()));
    if (!items.length) return null;
    return { kind: t, items: items.slice(0, 7), from: 0, to: text.length, index: 0 };
  }
  if (t === "transition") {
    const base = en ? [...TRANSITIONS_EN, ...TRANSITIONS_PT] : [...TRANSITIONS_PT, ...TRANSITIONS_EN];
    const items = filter(
      base.map((x) => ({ label: x, insert: x })),
      text,
    ).slice(0, 7);
    if (!items.length || norm(items[0].label) === norm(text)) return null;
    return { kind: t, items, from: 0, to: text.length, index: 0 };
  }
  return null;
}

export function sceneList(doc: PMNode) {
  const scenes: { pos: number; text: string; summary: string; index: number }[] = [];
  let pos = 0;
  let current: (typeof scenes)[number] | null = null;
  doc.forEach((n, offset) => {
    pos = offset;
    if (n.attrs.t === "scene") {
      current = { pos, text: n.textContent || "Nova cena", summary: "", index: scenes.length + 1 };
      scenes.push(current);
    } else if (current && !current.summary && n.attrs.t === "action" && n.textContent.trim()) {
      current.summary = n.textContent.trim();
    }
  });
  return scenes;
}
