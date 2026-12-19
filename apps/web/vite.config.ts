import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  publicDir: fileURLToPath(new URL("../../public", import.meta.url)),
  plugins: [react(), tailwind()],
  resolve: { alias: { "@pkg": fileURLToPath(new URL("../../packages", import.meta.url)) } },
  worker: { format: "es" },
  build: { outDir: "dist", emptyOutDir: true, target: "es2022", chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
  server: { proxy: { "/v1": process.env.API_URL ?? "http://localhost:8080", "/healthz": process.env.API_URL ?? "http://localhost:8080" } },
});
