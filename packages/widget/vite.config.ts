import { defineConfig } from "vite";

// Standalone bundle served at https://stalla.askpinda.com/widget.js (see apps/web).
export default defineConfig({
  build: {
    lib: { entry: "src/index.ts", formats: ["es"], fileName: () => "stalla.js" },
    target: "es2020",
    minify: "esbuild",
    emptyOutDir: true,
  },
});
