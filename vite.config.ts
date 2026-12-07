import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: [
    react(),
    mode !== "electron" &&
      VitePWA({
        registerType: "prompt",
        injectRegister: null,
        includeAssets: ["icon.svg"],
        workbox: {
          globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
          // the AI runtime (~12 MB) and non-Latin font subsets are not forced on every visitor
          globIgnores: ["**/worker-*.js", "**/lib-*.js", "**/*-cyrillic*.woff2", "**/*-greek*.woff2", "**/*-vietnamese*.woff2", "**/*-math*.woff2", "**/*-symbols*.woff2"],
          runtimeCaching: [{ urlPattern: /assets\/(worker|lib)-.*\.js$/, handler: "CacheFirst", options: { cacheName: "ai-runtime" } }],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          navigateFallbackDenylist: [/^\/api\//, /privacidade/],
        },
        manifest: {
          name: "Claquete",
          short_name: "Claquete",
          description: "Escreva roteiros com prazer.",
          theme_color: "#141210",
          background_color: "#141210",
          display: "standalone",
          orientation: "any",
          lang: "pt-BR",
          icons: [
            { src: "icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "icon-512.png", sizes: "512x512", type: "image/png" },
            { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        },
      }),
  ].filter(Boolean),
  worker: { format: "es" },
  build: { target: "es2022", chunkSizeWarningLimit: 8000 },
}));
