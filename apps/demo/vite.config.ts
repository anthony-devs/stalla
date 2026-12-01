import { defineConfig } from "vite";

export default defineConfig({
  server: {
    // Same /api path in dev as in production (Firebase Hosting rewrites /api/** to Cloud Run).
    proxy: { "/api": { target: process.env.STALLA_API_ORIGIN ?? "http://localhost:8080", changeOrigin: true } },
  },
  preview: {
    proxy: { "/api": { target: process.env.STALLA_API_ORIGIN ?? "http://localhost:8080", changeOrigin: true } },
  },
});
