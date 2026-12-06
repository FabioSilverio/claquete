import { createStore } from "./store";

/** A new version is downloaded and waiting (Windows app via GitHub Releases, or the web app's service worker). */
export const update = createStore({ ready: false, version: "", apply: (() => {}) as () => void });

type Bridge = { onUpdateReady?: (cb: (v: string) => void) => void; installUpdate?: () => void };
const bridge = (window as unknown as { claquete?: Bridge }).claquete;

bridge?.onUpdateReady?.((version) => update.set({ ready: true, version, apply: () => bridge.installUpdate?.() }));
