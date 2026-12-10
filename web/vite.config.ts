import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Relative base so the same build works locally and on GitHub Pages (/CubeBoard/)
export default defineConfig({
  plugins: [react()],
  base: "./",
  // three.js is ~150 KB gzipped in its own lazy chunk (Board3D), loaded after the page is usable
  build: { chunkSizeWarningLimit: 700 },
  // src/firmware.ts bundles ../firmware/*.py, so the dev server may read the repo root
  server: { fs: { allow: [".."] } },
});
