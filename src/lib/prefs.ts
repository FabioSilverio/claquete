import { createStore, ls } from "./store";

export type ScriptFontId = "courier" | "plex" | "jetbrains" | "classic" | "inter" | "lora";
export type PostFontId = "newsreader" | "literata" | "lora" | "jakarta" | "inter" | "plex";
export type PageWidth = "narrow" | "normal" | "wide";
export type Leading = "tight" | "normal" | "loose";

export type FontOption<T extends string> = {
  id: T;
  name: string;
  hint: string;
  sample: string;
  stack: string;
};

export const SCRIPT_FONTS: FontOption<ScriptFontId>[] = [
  {
    id: "courier",
    name: "Courier Prime",
    hint: "Padrão de cinema",
    sample: "INT. NOITE",
    stack: '"Courier Prime", "Courier New", Courier, monospace',
  },
  {
    id: "plex",
    name: "IBM Plex Mono",
    hint: "Editorial & iA",
    sample: "INT. NOITE",
    stack: '"IBM Plex Mono", "Courier Prime", monospace',
  },
  {
    id: "jetbrains",
    name: "JetBrains Mono",
    hint: "Moderna e nítida",
    sample: "INT. NOITE",
    stack: '"JetBrains Mono Variable", "Courier Prime", monospace',
  },
  {
    id: "classic",
    name: "Courier Clássica",
    hint: "Máquina leve",
    sample: "INT. NOITE",
    stack: '"Courier New", Courier, monospace',
  },
  {
    id: "inter",
    name: "Inter",
    hint: "Sem serifa limpa",
    sample: "Cena & diálogo",
    stack: '"Inter Variable", "Segoe UI Variable Text", system-ui, -apple-system, sans-serif',
  },
  {
    id: "lora",
    name: "Lora",
    hint: "Serifa literária",
    sample: "Cena & diálogo",
    stack: '"Lora Variable", Georgia, serif',
  },
];

export const POST_FONTS: FontOption<PostFontId>[] = [
  {
    id: "newsreader",
    name: "Newsreader",
    hint: "Editorial Substack",
    sample: "Aa",
    stack: '"Newsreader Variable", "Iowan Old Style", Georgia, serif',
  },
  {
    id: "literata",
    name: "Literata",
    hint: "Leitura longa",
    sample: "Aa",
    stack: '"Literata Variable", Georgia, serif',
  },
  {
    id: "lora",
    name: "Lora",
    hint: "Livro clássico",
    sample: "Aa",
    stack: '"Lora Variable", Georgia, serif',
  },
  {
    id: "jakarta",
    name: "Plus Jakarta",
    hint: "Moderna e leve",
    sample: "Aa",
    stack: '"Plus Jakarta Sans Variable", "Inter Variable", system-ui, sans-serif',
  },
  {
    id: "inter",
    name: "Inter",
    hint: "Neutra e precisa",
    sample: "Aa",
    stack: '"Inter Variable", "Segoe UI Variable Text", system-ui, -apple-system, sans-serif',
  },
  {
    id: "plex",
    name: "IBM Plex Mono",
    hint: "Máquina minimal",
    sample: "Aa",
    stack: '"IBM Plex Mono", "Courier Prime", monospace',
  },
];

export const ZOOM_STEPS = [70, 80, 90, 100, 110, 125, 140, 155, 175, 200] as const;
export const ZOOM_MIN = 70;
export const ZOOM_MAX = 200;

export type Prefs = {
  zoom: number;
  scriptFont: ScriptFontId;
  postFont: PostFontId;
  scriptWidth: PageWidth;
  postWidth: PageWidth;
  leading: Leading;
  typewriter: boolean;
  focusLine: boolean;
  sceneNums: boolean;
  pageGuides: boolean;
  zen: boolean;
};

export const DEFAULT_PREFS: Prefs = {
  zoom: 100,
  scriptFont: "courier",
  postFont: "newsreader",
  scriptWidth: "normal",
  postWidth: "normal",
  leading: "normal",
  typewriter: false,
  focusLine: false,
  sceneNums: true,
  pageGuides: true,
  zen: false,
};

function loadInitial(): Prefs {
  try {
    const raw = ls.get("claquete:prefs");
    if (!raw) return DEFAULT_PREFS;
    const j = JSON.parse(raw) as Partial<Prefs>;
    const zoom = typeof j.zoom === "number" && Number.isFinite(j.zoom) ? Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(j.zoom))) : 100;
    const scriptFont = SCRIPT_FONTS.some((f) => f.id === j.scriptFont) ? j.scriptFont! : DEFAULT_PREFS.scriptFont;
    const postFont = POST_FONTS.some((f) => f.id === j.postFont) ? j.postFont! : DEFAULT_PREFS.postFont;
    const validW = (w: unknown): w is PageWidth => w === "narrow" || w === "normal" || w === "wide";
    const validL = (l: unknown): l is Leading => l === "tight" || l === "normal" || l === "loose";
    return {
      zoom,
      scriptFont,
      postFont,
      scriptWidth: validW(j.scriptWidth) ? j.scriptWidth : "normal",
      postWidth: validW(j.postWidth) ? j.postWidth : "normal",
      leading: validL(j.leading) ? j.leading : "normal",
      typewriter: !!j.typewriter,
      focusLine: !!j.focusLine,
      sceneNums: j.sceneNums !== false,
      pageGuides: j.pageGuides !== false,
      zen: false,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export const prefs = createStore<Prefs>(loadInitial());

const SCRIPT_W: Record<PageWidth, string> = {
  narrow: "46.5em",
  normal: "51em",
  wide: "58.5em",
};

const POST_W: Record<PageWidth, string> = {
  narrow: "660px",
  normal: "780px",
  wide: "940px",
};

const SCRIPT_LH: Record<Leading, string> = {
  tight: "1.36",
  normal: "1.52",
  loose: "1.72",
};

const POST_LH: Record<Leading, string> = {
  tight: "1.48",
  normal: "1.64",
  loose: "1.82",
};

export function applyPrefs(p: Prefs = prefs.get()) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const sf = SCRIPT_FONTS.find((f) => f.id === p.scriptFont)?.stack || SCRIPT_FONTS[0].stack;
  const pf = POST_FONTS.find((f) => f.id === p.postFont)?.stack || POST_FONTS[0].stack;
  root.style.setProperty("--zoom", (p.zoom / 100).toFixed(3));
  root.style.setProperty("--script-font", sf);
  root.style.setProperty("--post-font", pf);
  root.style.setProperty("--script-w", SCRIPT_W[p.scriptWidth]);
  root.style.setProperty("--post-w", POST_W[p.postWidth]);
  root.style.setProperty("--script-lh", SCRIPT_LH[p.leading]);
  root.style.setProperty("--post-lh", POST_LH[p.leading]);
  root.dataset.focusLine = p.focusLine ? "1" : "0";
  root.dataset.sceneNums = p.sceneNums ? "1" : "0";
  root.dataset.pageGuides = p.pageGuides ? "1" : "0";
  root.dataset.zen = p.zen ? "1" : "0";
}

function savePrefs(p: Prefs) {
  const { zen: _zen, ...persisted } = p;
  void _zen;
  ls.set("claquete:prefs", JSON.stringify(persisted));
}

export function patchPrefs(patch: Partial<Prefs>) {
  const cur = prefs.get();
  const next: Prefs = {
    ...cur,
    ...patch,
  };
  if (typeof next.zoom === "number") {
    next.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(next.zoom)));
  }
  prefs.set(next);
  applyPrefs(next);
  savePrefs(next);
}

export function setZoom(z: number) {
  patchPrefs({ zoom: z });
}

export function stepZoom(dir: 1 | -1) {
  const cur = prefs.get().zoom;
  if (dir > 0) {
    const next = ZOOM_STEPS.find((s) => s > cur + 1) ?? ZOOM_MAX;
    setZoom(next);
  } else {
    const prev = [...ZOOM_STEPS].reverse().find((s) => s < cur - 1) ?? ZOOM_MIN;
    setZoom(prev);
  }
}

export function resetPrefs() {
  const zen = prefs.get().zen;
  const next = { ...DEFAULT_PREFS, zen };
  prefs.set(next);
  applyPrefs(next);
  savePrefs(next);
}

export function isCustomPrefs(p: Prefs) {
  return (
    p.zoom !== DEFAULT_PREFS.zoom ||
    p.scriptFont !== DEFAULT_PREFS.scriptFont ||
    p.postFont !== DEFAULT_PREFS.postFont ||
    p.scriptWidth !== DEFAULT_PREFS.scriptWidth ||
    p.postWidth !== DEFAULT_PREFS.postWidth ||
    p.leading !== DEFAULT_PREFS.leading ||
    p.typewriter !== DEFAULT_PREFS.typewriter ||
    p.focusLine !== DEFAULT_PREFS.focusLine ||
    p.sceneNums !== DEFAULT_PREFS.sceneNums ||
    p.pageGuides !== DEFAULT_PREFS.pageGuides
  );
}
