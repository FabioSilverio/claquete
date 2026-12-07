import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import "@fontsource-variable/inter";
import "@fontsource/courier-prime/400.css";
import "@fontsource/courier-prime/700.css";
import "@fontsource/courier-prime/400-italic.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-400-italic.css";
import "@fontsource/ibm-plex-mono/latin-ext-400.css";
import "@fontsource/ibm-plex-mono/latin-ext-700.css";
import "@fontsource/ibm-plex-mono/latin-ext-400-italic.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "@fontsource-variable/jetbrains-mono/wght-italic.css";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/newsreader/opsz-italic.css";
import "@fontsource-variable/literata/opsz.css";
import "@fontsource-variable/literata/opsz-italic.css";
import "@fontsource-variable/lora/wght.css";
import "@fontsource-variable/lora/wght-italic.css";
import "@fontsource-variable/plus-jakarta-sans/wght.css";
import "@fontsource-variable/plus-jakarta-sans/wght-italic.css";
import "./styles.css";
import App from "./App";
import { update } from "./lib/update";
import { applyPrefs } from "./lib/prefs";

applyPrefs();

// Offline + installable on the web; the Windows app ships its files already.
if (/^https?:$/.test(location.protocol) && "serviceWorker" in navigator && !import.meta.env.DEV) {
  // A new version waits until you leave the app (tab hidden), then swaps in quietly.
  import("virtual:pwa-register")
    .then(({ registerSW }) => {
      let ready = false;
      const apply = registerSW({
        immediate: true,
        onNeedRefresh: () => {
          ready = true;
          update.set({ ready: true, apply: () => void apply(true) });
        },
        // look for a new deploy whenever the app comes back to the foreground
        onRegisteredSW: (_url, reg) => reg && document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && reg.update().catch(() => {})),
      });
      document.addEventListener("visibilitychange", () => {
        if (ready && document.visibilityState === "hidden") setTimeout(() => void apply(true), 600);
      });
    })
    .catch(() => {});
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>,
);
