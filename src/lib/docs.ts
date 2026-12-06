import { ls } from "./store";
import { linesToDoc, STARTER, type Line } from "../editor/fountain";
import { schema } from "../editor/schema";
import { emptyPost, postSchema } from "../post/schema";
import type { Node as PMNode } from "prosemirror-model";

export type Kind = "script" | "post";
export type DocMeta = { id: string; kind: Kind; title: string; updated: number; pages: number; driveId?: string; driveSynced?: number };
export type DocData = { kind: Kind; title: string; subtitle: string; cover: string; doc: PMNode };

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function listDocs(): DocMeta[] {
  try {
    return (JSON.parse(ls.get("claquete:docs") || "[]") as DocMeta[]).map((d) => ({ ...d, kind: d.kind || "script" })).sort((a, b) => b.updated - a.updated);
  } catch {
    return [];
  }
}

function saveIndex(list: DocMeta[]) {
  ls.set("claquete:docs", JSON.stringify(list));
}

export function patchMeta(id: string, patch: Partial<DocMeta>) {
  saveIndex(listDocs().map((d) => (d.id === id ? { ...d, ...patch } : d)));
}

export function getMeta(id: string) {
  return listDocs().find((d) => d.id === id);
}

export function parseDocJSON(j: { kind?: Kind; title?: string; subtitle?: string; cover?: string; doc: unknown }): DocData {
  const kind: Kind = j.kind || "script";
  return {
    kind,
    title: j.title || "",
    subtitle: j.subtitle || "",
    cover: j.cover || "",
    doc: (kind === "post" ? postSchema : schema).nodeFromJSON(j.doc),
  };
}

export function serialize(d: DocData) {
  return JSON.stringify({ app: "claquete", v: 1, kind: d.kind, title: d.title, subtitle: d.subtitle, cover: d.cover, doc: d.doc.toJSON() });
}

export function loadDoc(id: string): DocData | null {
  try {
    const raw = ls.get(`claquete:doc:${id}`);
    return raw ? parseDocJSON(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveDoc(id: string, d: DocData, pages: number, keepTime = false) {
  ls.set(`claquete:doc:${id}`, serialize(d));
  const list = listDocs();
  const prev = list.find((x) => x.id === id);
  const rest = list.filter((x) => x.id !== id);
  rest.unshift({ ...prev, id, kind: d.kind, title: d.title, updated: keepTime && prev ? prev.updated : Date.now(), pages });
  saveIndex(rest);
}

export function createDoc(kind: Kind, title: string, lines?: Line[]): string {
  const id = uid();
  const doc = kind === "post" ? emptyPost() : linesToDoc(lines ?? [{ t: "transition", text: "FADE IN:" }, { t: "scene", text: "" }]);
  saveDoc(id, { kind, title, subtitle: "", cover: "", doc }, 1);
  return id;
}

/** Adds a document that came from elsewhere (Drive), keeping its identity. */
export function adoptDoc(d: DocData, meta: Partial<DocMeta>, updated: number): string {
  const id = uid();
  ls.set(`claquete:doc:${id}`, serialize(d));
  const list = listDocs();
  list.unshift({ id, kind: d.kind, title: d.title, updated, pages: 1, ...meta });
  saveIndex(list);
  return id;
}

export function replaceDoc(id: string, d: DocData, updated: number) {
  ls.set(`claquete:doc:${id}`, serialize(d));
  patchMeta(id, { title: d.title, kind: d.kind, updated });
}

export function deleteDoc(id: string) {
  ls.del(`claquete:doc:${id}`);
  saveIndex(listDocs().filter((d) => d.id !== id));
}

export function currentId(): string {
  const cur = ls.get("claquete:current");
  const list = listDocs();
  if (cur && list.some((d) => d.id === cur)) return cur;
  if (list.length) {
    ls.set("claquete:seeded", "1");
    return list[0].id;
  }
  // The sample script only on the very first run, never again after you delete everything.
  if (ls.get("claquete:seeded")) return "";
  ls.set("claquete:seeded", "1");
  const id = createDoc("script", "O Café da Esquina", STARTER);
  ls.set("claquete:current", id);
  return id;
}

export function setCurrent(id: string) {
  ls.set("claquete:current", id);
}

export type Preview = { lines: { t: string; text: string }[]; subtitle: string; cover: string; words: number };

/** A few lines of each document, for the home cards. */
export function previewDoc(id: string): Preview | null {
  const d = loadDoc(id);
  if (!d) return null;
  const lines: { t: string; text: string }[] = [];
  let words = 0;
  d.doc.descendants((n) => {
    if (!n.isTextblock) return true;
    const text = n.textContent.trim();
    words += (text.match(/\S+/g) || []).length;
    if (text && lines.length < 9) lines.push({ t: d.kind === "post" ? n.type.name : (n.attrs.t as string), text });
    return false;
  });
  return { lines, subtitle: d.subtitle, cover: d.cover, words };
}
