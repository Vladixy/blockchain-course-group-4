import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { fileURLToPath } from "node:url";

// dev proxy to `pnpm start`; origin passes its checks
const APPLICATION = "http://localhost:3000";
const forward = { target: APPLICATION, changeOrigin: true, headers: { origin: APPLICATION } };

// DEV builds into dist-dev beside DEPLOY's dist; own cache too, since vite's build lock lives there
const OUT_DIR = process.env["WEB_DIST"] || "dist";
if (!/^dist(-[a-z0-9]+)?$/.test(OUT_DIR)) throw new Error(`WEB_DIST must be dist or dist-<name>`);

export default defineConfig({
  cacheDir: OUT_DIR === "dist" ? undefined : `node_modules/.vite-${OUT_DIR}`,
  server: { proxy: { "/api": forward, "/rpc": forward } },
  plugins: [vue()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 900,
  },
});
