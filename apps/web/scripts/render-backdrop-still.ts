import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import type * as SceneModule from "../src/shared/ui/backdrop/backdrop-scene.ts";
import type * as ViewModule from "../src/shared/ui/backdrop/backdrop-view.ts";
import { STILL_HEIGHT, STILL_WIDTH } from "../src/shared/ui/backdrop/backdrop-view.ts";

const WEB_ROOT = fileURLToPath(new URL("..", import.meta.url));
const STILLS = [
  { forward: 0, file: "backdrop-still.webp" },
  { forward: 1, file: "backdrop-still-forward.webp" },
] as const;
// own page, so the app never starts
const PAGE_PATH = "/__backdrop-still";
const PAGE = `<!doctype html><link rel="stylesheet" href="/src/styles/tokens.css" /><body></body>`;
const WEBP_QUALITY = 0.82;

// runs in the page
async function drawStill(size: {
  width: number;
  height: number;
  quality: number;
  forward: number;
}): Promise<string> {
  const scenePath = "/src/shared/ui/backdrop/backdrop-scene.ts";
  const viewPath = "/src/shared/ui/backdrop/backdrop-view.ts";
  const [{ createBackdropScene }, { restFrame }] = await Promise.all([
    import(/* @vite-ignore */ scenePath) as Promise<typeof SceneModule>,
    import(/* @vite-ignore */ viewPath) as Promise<typeof ViewModule>,
  ]);
  const style = getComputedStyle(document.documentElement);
  const token = (name: string): string => style.getPropertyValue(name).trim();
  const canvas = document.createElement("canvas");
  const scene = await createBackdropScene(canvas, {
    colours: {
      figure: token("--color-figure"),
      keyLight: token("--backdrop-key-light"),
      rimLight: token("--backdrop-rim-light"),
      waveLight: token("--backdrop-wave-light"),
      fogDark: token("--color-bg"),
      fogMid: token("--color-bg-raised"),
      fogLight: token("--color-surface"),
    },
    still: true,
  });
  scene.resize({ width: size.width, height: size.height, pixelRatio: 1, leftInset: 0 });
  scene.render({ ...restFrame(), forward: size.forward });
  const url = canvas.toDataURL("image/webp", size.quality);
  scene.dispose();
  return url;
}

const server = await createServer({ root: WEB_ROOT, server: { port: 0, host: "127.0.0.1" } });
await server.listen();
const origin = server.resolvedUrls?.local[0]?.replace(/\/$/, "");
if (origin === undefined) throw new Error("The Vite server did not report its address.");

const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: STILL_WIDTH, height: STILL_HEIGHT },
    deviceScaleFactor: 1,
  });
  // shader errors only reach the page console
  page.on("console", (message) => {
    if (message.type() === "error") console.error(`Page: ${message.text()}`);
  });
  await page.route(`${origin}${PAGE_PATH}`, (route) =>
    route.fulfill({ contentType: "text/html", body: PAGE }),
  );
  await page.goto(`${origin}${PAGE_PATH}`);
  for (const { forward, file } of STILLS) {
    const url = await page.evaluate(drawStill, {
      width: STILL_WIDTH,
      height: STILL_HEIGHT,
      quality: WEBP_QUALITY,
      forward,
    });
    const bytes = Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
    const output = fileURLToPath(new URL(`../src/assets/models/${file}`, import.meta.url));
    writeFileSync(output, bytes);
    console.log(`Wrote ${output} (${bytes.length} bytes)`);
  }
} finally {
  await browser.close();
  await server.close();
}
