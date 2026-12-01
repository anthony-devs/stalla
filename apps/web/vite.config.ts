import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const api = process.env.STALLA_API_ORIGIN ?? "http://localhost:8080";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true, proxy: { "/api": { target: api, changeOrigin: true } } },
  preview: { port: 5173, proxy: { "/api": { target: api, changeOrigin: true } } },
});
