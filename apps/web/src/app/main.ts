import { createApp } from "vue";
import "@/styles/fonts.css";
import "@/styles/tokens.css";
import "@/styles/base.css";
import { initWallet } from "@/shared/chain";
import { loadRuntimeConfig } from "@/shared/config/runtime-config";
import App from "./App.vue";
import { router } from "./router";

async function start(): Promise<void> {
  try {
    await loadRuntimeConfig();
    await initWallet();
  } catch {
    const root = document.getElementById("app");
    if (root !== null)
      root.textContent =
        "The server is not reachable. Start it with `pnpm dev` and reload this page.";
    return;
  }
  createApp(App).use(router).mount("#app");
}

void start();
