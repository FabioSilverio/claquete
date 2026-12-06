import type { WebWorkerMLCEngine } from "@mlc-ai/web-llm";
import { createStore, ls } from "../lib/store";

export type AIConfig = { kind: "webllm"; model: string } | { kind: "ollama"; model: string };
export type AIStatus = "off" | "checking" | "downloading" | "loading" | "ready" | "error" | "unsupported";

export type WebModel = { base: string; name: string; tag: string; size: string; note: string; mobile?: boolean };

export const WEB_MODELS: WebModel[] = [
  { base: "Qwen3.5-4B", name: "Qwen 3.5 · 4B", tag: "Melhor qualidade", size: "≈2,6 GB", note: "Recomendado para PC" },
  { base: "Qwen3.5-9B", name: "Qwen 3.5 · 9B", tag: "Máxima", size: "≈5,5 GB", note: "Precisa de GPU com 8 GB+" },
  { base: "Qwen3.5-2B", name: "Qwen 3.5 · 2B", tag: "Rápido", size: "≈1,4 GB", note: "Bom em notebooks" },
  { base: "Qwen3.5-0.8B", name: "Qwen 3.5 · 0.8B", tag: "Leve", size: "≈0,6 GB", note: "Ideal para celular", mobile: true },
];

export const isMobile = () => matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 820;

export const ai = createStore({
  status: "off" as AIStatus,
  progress: 0,
  message: "",
  config: null as AIConfig | null,
  ollamaModels: [] as string[],
  f16: true,
  webgpu: typeof navigator !== "undefined" && "gpu" in navigator,
  enabled: ls.get("claquete:ai-on") !== "0",
});

let engine: WebWorkerMLCEngine | null = null;
let worker: Worker | null = null;
const OLLAMA = "http://127.0.0.1:11434";

export function setEnabled(on: boolean) {
  ls.set("claquete:ai-on", on ? "1" : "0");
  ai.set({ enabled: on });
}

async function gpuInfo() {
  if (!("gpu" in navigator)) return null;
  try {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) return null;
    return { f16: adapter.features.has("shader-f16") };
  } catch {
    return null;
  }
}

export const modelId = (base: string, f16: boolean) => `${base}-${f16 ? "q4f16_1" : "q4f32_1"}-MLC`;

export async function detectOllama(): Promise<string[]> {
  try {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 1500);
    const r = await fetch(`${OLLAMA}/api/tags`, { signal: ctrl.signal });
    clearTimeout(to);
    if (!r.ok) return [];
    const j = (await r.json()) as { models?: { name: string; size: number }[] };
    const models = (j.models || [])
      .filter((m) => !/embed|bge|nomic|minilm/i.test(m.name))
      .sort((a, b) => b.size - a.size)
      .map((m) => m.name);
    ai.set({ ollamaModels: models });
    return models;
  } catch {
    return [];
  }
}

export async function init() {
  const saved = ls.get("claquete:ai");
  const gpu = await gpuInfo();
  ai.set({ f16: gpu?.f16 ?? false, webgpu: !!gpu });
  const ollama = await detectOllama();
  if (!saved) return;
  let cfg: AIConfig;
  try {
    cfg = JSON.parse(saved);
  } catch {
    return;
  }
  if (cfg.kind === "ollama") {
    if (ollama.includes(cfg.model)) ai.set({ config: cfg, status: "ready", message: cfg.model });
    return;
  }
  if (cfg.kind === "webllm" && gpu) {
    const { hasModelInCache, prebuiltAppConfig } = await import("@mlc-ai/web-llm");
    if (await hasModelInCache(cfg.model, prebuiltAppConfig).catch(() => false)) void useWebModel(cfg.model);
  }
}

export async function useOllama(model: string) {
  await unloadWeb();
  const cfg: AIConfig = { kind: "ollama", model };
  ls.set("claquete:ai", JSON.stringify(cfg));
  ai.set({ config: cfg, status: "ready", message: model, progress: 1 });
}

async function unloadWeb() {
  if (engine) {
    await engine.unload().catch(() => {});
    engine = null;
  }
  worker?.terminate();
  worker = null;
}

export async function useWebModel(id: string) {
  if (!ai.get().webgpu) {
    ai.set({ status: "unsupported", message: "Este navegador não tem WebGPU." });
    return;
  }
  await unloadWeb();
  ai.set({ status: "loading", progress: 0, message: "Preparando…", config: { kind: "webllm", model: id } });
  try {
    const { CreateWebWorkerMLCEngine, hasModelInCache, prebuiltAppConfig } = await import("@mlc-ai/web-llm");
    const cached = await hasModelInCache(id, prebuiltAppConfig).catch(() => false);
    ai.set({ status: cached ? "loading" : "downloading" });
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    engine = await CreateWebWorkerMLCEngine(worker, id, {
      appConfig: prebuiltAppConfig,
      initProgressCallback: (p) => {
        const pct = Math.max(ai.get().progress, p.progress || 0);
        ai.set({ progress: pct, message: /cache|shader|GPU/i.test(p.text) && pct > 0.98 ? "Aquecendo a GPU…" : cached ? "Carregando do disco…" : "Baixando modelo…" });
      },
    });
    ls.set("claquete:ai", JSON.stringify({ kind: "webllm", model: id }));
    ai.set({ status: "ready", progress: 1, message: id });
  } catch (e) {
    console.error(e);
    ai.set({ status: "error", message: e instanceof Error ? e.message : String(e) });
    await unloadWeb();
  }
}

export async function forgetModel() {
  await unloadWeb();
  ls.del("claquete:ai");
  ai.set({ status: "off", config: null, progress: 0, message: "" });
}

/* ------------------------------ generation API ----------------------------- */

let busy: Promise<unknown> = Promise.resolve();
/** Ghost requests are superseded by typing; panel requests (chat) never are. */
let ghostSeq = 0;
let running: "ghost" | "chat" | null = null;

export function cancel() {
  ghostSeq++;
  if (running === "ghost") engine?.interruptGenerate();
}

const clean = (s: string) => s.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/^<think>[\s\S]*/, "");

/** Raw continuation (no chat template). Resolves null if superseded. */
export async function complete(prompt: string, opts: { maxTokens: number; stop: string[]; temperature?: number }): Promise<string | null> {
  const s = ai.get();
  if (s.status !== "ready" || !s.config) return null;
  const my = ++ghostSeq;
  const run = async () => {
    if (my !== ghostSeq) return null;
    running = "ghost";
    if (s.config!.kind === "ollama") {
      const r = await fetch(`${OLLAMA}/api/generate`, {
        method: "POST",
        body: JSON.stringify({
          model: s.config!.model,
          prompt,
          raw: true,
          stream: false,
          keep_alive: "30m",
          options: { num_predict: opts.maxTokens, stop: opts.stop, temperature: opts.temperature ?? 0.7 },
        }),
      });
      const j = await r.json();
      running = null;
      return my === ghostSeq ? clean(j.response || "") : null;
    }
    if (!engine) return null;
    try {
      const r = await engine.completions.create({ prompt, max_tokens: opts.maxTokens, stop: opts.stop, temperature: opts.temperature ?? 0.7, top_p: 0.9 });
      return my === ghostSeq ? clean(r.choices[0]?.text || "") : null;
    } catch (e) {
      console.warn(e);
      return null;
    } finally {
      running = null;
    }
  };
  const p = busy.then(run, run);
  busy = p.catch(() => {});
  return p;
}

export type Msg = { role: "system" | "user" | "assistant"; content: string };

export async function chat(messages: Msg[], opts: { maxTokens: number; temperature?: number }): Promise<string | null> {
  const s = ai.get();
  if (s.status !== "ready" || !s.config) return null;
  const run = async () => {
    running = "chat";
    try {
    if (s.config!.kind === "ollama") {
      const body = (think: boolean) =>
        JSON.stringify({
          model: s.config!.model,
          messages,
          stream: false,
          keep_alive: "30m",
          ...(think ? { think: false } : {}),
          options: { num_predict: opts.maxTokens, temperature: opts.temperature ?? 0.85, repeat_penalty: 1.15 },
        });
      let r = await fetch(`${OLLAMA}/api/chat`, { method: "POST", body: body(true) });
      if (!r.ok) r = await fetch(`${OLLAMA}/api/chat`, { method: "POST", body: body(false) });
      const j = await r.json();
      return clean(j.message?.content || "");
    }
    if (!engine) return null;
    const r = await engine.chat.completions.create({
      messages,
      max_tokens: opts.maxTokens,
      temperature: opts.temperature ?? 0.85,
      top_p: 0.92,
      frequency_penalty: 0.5,
      presence_penalty: 0.3,
      extra_body: { enable_thinking: false },
    } as Parameters<typeof engine.chat.completions.create>[0]);
    const c = r as { choices: { message: { content: string | null } }[] };
    return clean(c.choices[0]?.message?.content || "");
    } finally {
      running = null;
    }
  };
  const p = busy.then(run, run);
  busy = p.catch(() => {});
  return p;
}

// Console handle for debugging the local model: window.__claquete.complete("...", {...})
(globalThis as unknown as { __claquete: unknown }).__claquete = { ai, complete, chat };
