import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: { host: true, port: 4173 },
  preview: { host: true, port: 4173 },
});
