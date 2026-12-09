import assert from "node:assert/strict";
import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import { downloadPath, sha256OfPath } from "./files.ts";
import { BASE_URL } from "./stack.ts";

export type DemoKey = "seller" | "buyer1" | "buyer2" | "admin" | "arbitrator";

const ACTION_TIMEOUT_MS = 20_000;
/** A transaction is mined within a second; the indexer and the refetch follow. */
const SETTLE_TIMEOUT_MS = 45_000;

/**
 * One person of the demonstration in their own browser profile (cookies and storage are not
 * shared between actors), logged in through the dev wallet exactly as a user would.
 */
export class Actor {
  readonly key: DemoKey;
  readonly page: Page;
  readonly errors: string[] = [];
  /** Refused API calls and console errors, printed when a journey fails. */
  readonly trace: string[] = [];
  private readonly context: BrowserContext;

  private constructor(key: DemoKey, context: BrowserContext, page: Page) {
    this.key = key;
    this.context = context;
    this.page = page;
    page.on("pageerror", (error) => this.errors.push(`${key}: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error") this.trace.push(`${key} console: ${message.text()}`);
    });
    page.on("response", (response) => {
      if (response.status() >= 400 && response.url().includes("/api/")) {
        void response
          .text()
          .catch(() => "")
          .then((body) =>
            this.trace.push(
              `${key} ${response.request().method()} ${new URL(response.url()).pathname} -> ${response.status()} ${body.slice(0, 300)}`,
            ),
          );
      }
    });
  }

  static async open(browser: Browser, key: DemoKey): Promise<Actor> {
    const context = await browser.newContext({
      baseURL: BASE_URL,
      acceptDownloads: true,
      viewport: { width: 1360, height: 900 },
    });
    context.setDefaultTimeout(ACTION_TIMEOUT_MS);
    const actor = new Actor(key, context, await context.newPage());
    await actor.login();
    return actor;
  }

  /** Choose the demo account in the wallet bar; that signs in. */
  async login(): Promise<void> {
    await this.page.goto("/login");
    await this.page
      .locator('[data-testid="dev-account"] [role="option"][data-value="' + this.key + '"]')
      .first()
      .dispatchEvent("click");
    await this.page
      .locator('[data-testid="logout"]')
      .first()
      .waitFor()
      .catch(async (error: unknown) => {
        const shown = await this.page
          .locator("body")
          .innerText()
          .catch(() => "");
        const report = [
          `${this.key} could not log in.`,
          ...this.trace,
          `Page text: ${shown.slice(0, 600)}`,
        ];
        throw new Error(report.join(" | "), { cause: error });
      });
  }

  async goto(path: string): Promise<void> {
    await this.page.goto(path);
  }

  at(testId: string): Locator {
    return this.page.locator(`[data-testid="${testId}" i]`).first();
  }

  /** The form control behind a test id: the element itself, or the one inside a field wrapper. */
  private async control(testId: string): Promise<Locator> {
    const element = this.at(testId);
    await element.waitFor();
    const tag = await element.evaluate((node) => node.tagName.toLowerCase());
    return ["input", "textarea", "select"].includes(tag)
      ? element
      : element.locator("input, textarea, select").first();
  }

  /** Click the button or link behind a test id; a stretched wrapper's centre can lie beside it. */
  async click(testId: string): Promise<void> {
    const element = this.at(testId);
    await element.waitFor();
    const inner = element.locator("button, a").first();
    await ((await inner.count()) > 0 ? inner : element).click();
  }

  async fill(testId: string, value: string): Promise<void> {
    await (await this.control(testId)).fill(value);
  }

  /** A duration field: the amount and its unit ("60" minutes, "3600" hours, "86400" days). */
  async duration(
    testId: string,
    amount: string,
    unitSeconds: "60" | "3600" | "86400",
  ): Promise<void> {
    await this.at(testId).locator("input").first().fill(amount);
    // The unit is the custom dropdown: open it, then press the option that carries the value.
    const dropdown = this.at(testId).locator("[data-dropdown]").first();
    if ((await dropdown.getAttribute("data-value")) === unitSeconds) return;
    await this.choose(dropdown, unitSeconds);
    await this.page
      .locator(`[data-testid="${testId}" i] [data-dropdown][data-value="${unitSeconds}"]`)
      .first()
      .waitFor();
  }

  /** The value of a data attribute, once the element is on the page. */
  async data(testId: string, name: string): Promise<string> {
    await this.at(testId).waitFor({ timeout: SETTLE_TIMEOUT_MS });
    return (await this.at(testId).getAttribute(`data-${name}`)) ?? "";
  }

  /** Wait until a data attribute matches, e.g. the order state after a mined transaction. */
  async expectData(testId: string, name: string, pattern: RegExp): Promise<void> {
    const deadline = Date.now() + SETTLE_TIMEOUT_MS;
    let last = "(not on the page)";
    while (Date.now() < deadline) {
      const element = this.at(testId);
      if ((await element.count()) > 0) {
        last = (await element.getAttribute(`data-${name}`).catch(() => null)) ?? "(no attribute)";
        if (pattern.test(last)) return;
      }
      await this.page.waitForTimeout(250);
    }
    assert.fail(
      `${this.key}: "${testId}" data-${name} should match ${String(pattern)} but is: ${last}`,
    );
  }

  /** The last path segment of the current address, e.g. the id in /orders/<id>. */
  async idFromUrl(prefix: string): Promise<string> {
    // Only a UUID counts: /me/products/new is not a product.
    const id = (url: URL): string =>
      url.pathname.startsWith(prefix)
        ? (url.pathname.slice(prefix.length).split("/")[0] ?? "")
        : "";
    await this.page.waitForURL((url) => /^[0-9a-f-]{36}$/.test(id(url)), {
      timeout: SETTLE_TIMEOUT_MS,
    });
    return id(new URL(this.page.url()));
  }

  /** Open a dropdown the way the keyboard does (hovering also opens it, so a click could close it again) and pick. */
  private async choose(dropdown: Locator, value: string): Promise<void> {
    const field = dropdown.locator('[role="combobox"]');
    await field.focus();
    if ((await field.getAttribute("aria-expanded")) !== "true") await field.press("ArrowDown");
    const option = dropdown.locator(`[role="option"][data-value="${value}"]`);
    await option.waitFor();
    // Dispatched, not aimed: the list is still easing open, and a moving target can swallow a real click.
    await option.dispatchEvent("click");
  }

  async select(testId: string, value: string): Promise<void> {
    // A custom dropdown; the test id sits on the dropdown itself or on the field around it.
    const scope = `[data-testid="${testId}" i]`;
    const dropdown = this.page.locator(`${scope}[data-dropdown], ${scope} [data-dropdown]`).first();
    await dropdown.waitFor();
    if ((await dropdown.getAttribute("data-value")) === value) return;
    await this.choose(dropdown, value);
    await this.page
      .locator(
        `${scope}[data-dropdown][data-value="${value}"], ${scope} [data-dropdown][data-value="${value}"]`,
      )
      .first()
      .waitFor();
  }

  async check(testId: string, on = true): Promise<void> {
    await (await this.control(testId)).setChecked(on);
  }

  async attach(testId: string, path: string): Promise<void> {
    await (await this.control(testId)).setInputFiles(path);
  }

  async text(testId: string): Promise<string> {
    return (await this.at(testId).innerText()).trim();
  }

  /** Wait until the element's text matches; this is how a journey waits for chain and indexer. */
  async expectText(testId: string, pattern: RegExp): Promise<void> {
    const deadline = Date.now() + SETTLE_TIMEOUT_MS;
    let last = "(not on the page)";
    while (Date.now() < deadline) {
      const element = this.at(testId);
      if ((await element.count()) > 0) {
        last = (await element.innerText().catch(() => last)).trim();
        if (pattern.test(last)) return;
      }
      await this.page.waitForTimeout(250);
    }
    assert.fail(`${this.key}: "${testId}" should match ${String(pattern)} but shows: ${last}`);
  }

  async expectVisible(testId: string): Promise<void> {
    await this.at(testId).waitFor({ timeout: SETTLE_TIMEOUT_MS });
  }

  async expectAbsent(testId: string): Promise<void> {
    await this.page.waitForTimeout(500);
    assert.equal(
      await this.at(testId).count(),
      0,
      `${this.key}: "${testId}" should not be on the page`,
    );
  }

  async expectDisabled(testId: string): Promise<void> {
    await this.at(testId).waitFor();
    // The test id may sit on a wrapper around the real control.
    const disabled = await this.at(testId).evaluate((node) => {
      const control = node.matches("button, a, input, select, textarea")
        ? node
        : (node.querySelector("button, a, input, select, textarea") ?? node);
      return control.hasAttribute("disabled") || control.getAttribute("aria-disabled") === "true";
    });
    assert.ok(disabled, `${this.key}: "${testId}" should be disabled`);
  }

  /** A control the person cannot use: not drawn at all, or drawn disabled with its reason. */
  async expectUnavailable(testId: string): Promise<void> {
    await this.page.waitForTimeout(500);
    if ((await this.at(testId).count()) > 0) await this.expectDisabled(testId);
  }

  /** Click a download control and return the SHA-256 of what arrived. */
  async download(testId: string): Promise<string> {
    const [download] = await Promise.all([this.page.waitForEvent("download"), this.click(testId)]);
    const path = downloadPath(download.suggestedFilename());
    await download.saveAs(path);
    return sha256OfPath(path);
  }

  /** HTTP status of a same-origin GET with this actor's cookies, for "may not read" checks. */
  async status(path: string): Promise<number> {
    // The API answers 409 to a request that does not name the current deployment.
    const config: unknown = await (await this.context.request.get("/api/v1/config")).json();
    const deploymentId =
      typeof config === "object" &&
      config !== null &&
      "deploymentId" in config &&
      typeof config.deploymentId === "string"
        ? config.deploymentId
        : "";
    return (
      await this.context.request.get(path, {
        failOnStatusCode: false,
        headers: { "x-deployment-id": deploymentId },
      })
    ).status();
  }

  async screenshot(path: string): Promise<void> {
    await this.page.screenshot({ path, fullPage: true }).catch(() => undefined);
  }

  async close(): Promise<void> {
    await this.context.close();
  }
}
