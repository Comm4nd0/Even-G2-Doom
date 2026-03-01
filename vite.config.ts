import { defineConfig } from "vite";

export default defineConfig({
  root: ".",
  publicDir: "public",
  build: {
    outDir: "dist",
    target: "es2022",
  },
  server: {
    host: true,
    port: 3000,
  },
  assetsInclude: ["**/*.wasm", "**/*.wad"],
});
