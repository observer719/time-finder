import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

export default defineConfig(({ command }) => ({
  // Relative asset URLs: the server injects <base href> for whatever path the app is mounted under.
  base: command === "build" ? "./" : "/",
  plugins: [preact()],
  build: { rollupOptions: { input: ["index.html", "home.html"] }, outDir: "dist", assetsDir: "assets", sourcemap: false, chunkSizeWarningLimit: 1200 },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:8787",
      "^/p/[^/]+/me/": "http://localhost:8787",
      "/tiles": "http://localhost:8787",
      "/healthz": "http://localhost:8787",
    },
  },
}));
