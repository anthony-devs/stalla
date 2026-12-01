import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const api = process.env.STALLA_API_ORIGIN ?? "http://localhost:8080";

export default defineConfig({
  plugins: [react()],
  // In dev the API is proxied, so the session cookie is same-origin.
  server: { port: 5174, strictPort: true, proxy: { "/v1": { target: api, changeOrigin: true } } },
  preview: { port: 5174, proxy: { "/v1": { target: api, changeOrigin: true } } },
});
