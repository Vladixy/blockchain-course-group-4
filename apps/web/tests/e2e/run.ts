import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import type { Browser } from "playwright-core";
import { Actor } from "./fixtures/actor.ts";
import type { DemoKey } from "./fixtures/actor.ts";
import type { Journey, JourneyContext, Notes } from "./fixtures/journey.ts";
import { buildWeb, REPO_ROOT, Stack } from "./fixtures/stack.ts";
import { JOURNEYS } from "./journeys/index.ts";

/*
 * Browser end-to-end tests: the demonstration of the runbook, driven through the real pages
 * with the dev wallet, each person in their own browser profile. Uses the installed Edge.
 *
 *   pnpm test:e2e              all journeys on a fresh deployment
 *   pnpm test:e2e -- --headed  watch it happen
 */
const ARTIFACTS = resolve(REPO_ROOT, ".local/test-e2e-artifacts");
const headed = process.argv.includes("--headed");

/*
 * One browser profile per person for the whole run, as on demonstration day: logging in again
 * for every journey would run into the API's sign-in rate limit.
 */
const actors = new Map<DemoKey, Actor>();

async function runJourney(
  journey: Journey,
  browser: Browser,
  stack: Stack,
  notes: Notes,
): Promise<void> {
  const closeActors = async (): Promise<void> => {
    for (const actor of actors.values()) await actor.close();
    actors.clear();
  };
  const context: JourneyContext = {
    stack,
    notes,
    closeActors,
    log: (message) => {
      console.log(`      ${message}`);
    },
    as: async (key) => {
      const existing = actors.get(key);
      if (existing !== undefined) return existing;
      const actor = await Actor.open(browser, key);
      actors.set(key, actor);
      return actor;
    },
  };
  try {
    await journey.run(context);
    const errors = [...actors.values()].flatMap((actor) => actor.errors);
    if (errors.length > 0) throw new Error(`Uncaught errors in the page:\n${errors.join("\n")}`);
  } catch (error) {
    const slug = journey.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 40);
    for (const actor of actors.values())
      await actor.screenshot(resolve(ARTIFACTS, `${slug}-${actor.key}.png`));
    const trace = [...actors.values()].flatMap((actor) => actor.trace.slice(-8));
    if (trace.length > 0)
      console.log(["      refused calls and console errors:", ...trace].join("\n      "));
    throw error;
  }
}

async function main(): Promise<number> {
  mkdirSync(ARTIFACTS, { recursive: true });
  const stack = new Stack();
  let browser: Browser | null = null;
  let failed = 0;
  try {
    console.log("/// building the web application into apps/web/dist-e2e");
    buildWeb();
    console.log("/// preparing a fresh deployment under .local/test-e2e");
    stack.prepare();
    await stack.startServer();
    browser = await chromium.launch({ channel: "msedge", headless: !headed });
    const notes: Notes = new Map();
    for (const journey of JOURNEYS) {
      const started = Date.now();
      try {
        console.log(`  ... ${journey.name}`);
        await runJourney(journey, browser, stack, notes);
        console.log(
          `  [ PASS ] ${journey.name} (${String(Math.round((Date.now() - started) / 1000))} s)`,
        );
      } catch (error) {
        failed += 1;
        console.log(
          `  [ FAIL ] ${journey.name}\n${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
        );
        // Later journeys build on earlier ones; stop at the first failure.
        break;
      }
    }
    if (failed > 0)
      console.log(
        `\nScreenshots: ${ARTIFACTS}\nServer log (tail):\n${stack.serverLog().slice(-3000)}`,
      );
  } finally {
    await browser?.close();
    await stack.shutdown();
  }
  console.log(failed === 0 ? "\n/// all journeys passed" : "\n/// failed");
  return failed === 0 ? 0 : 1;
}

process.exitCode = await main();
