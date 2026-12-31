// SD-HB-04 UI: a refused hold shows 01b-use-unavailable with a same-tab link
// back to the purchase page; an unknown hold stays on 02b-checking on reload.
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import { ensureBuilt, ROOT, startService, type RunningService } from "../integration/helpers.js";
import {
  startUsageStandIn,
  type StandIn,
} from "../support/hummingbird-standin.js";
import { launchBrowser } from "./browser.js";

const SALLY = join(ROOT, "tests/fixtures/images/sally-ride.jpg");
const OFFER_URL = "https://buyer.example.test/buy/refused-hb04";
const API_TOKEN = "ui-hold-api-token";

let browser: Browser;
let standin: StandIn;
let service: RunningService;
let page: Page | undefined;

beforeAll(async () => {
  await ensureBuilt();
  standin = startUsageStandIn({
    apiToken: API_TOKEN,
    entitlements: [
      { accessSecret: "ui-denied-code-hb04", quota: 0, operation: "sd_use" },
      { accessSecret: "ui-unknown-code-hb04", quota: 1, operation: "sd_use" },
    ],
  });
  service = await startService({
    HUMMINGBIRD_USAGE_API_BASE_URL: standin.url,
    HUMMINGBIRD_API_TOKEN: API_TOKEN,
    HUMMINGBIRD_OFFER_PAGE_URL: OFFER_URL,
  });
  browser = await launchBrowser();
}, 240_000);

afterEach(async () => {
  if (page !== undefined) {
    await page.close();
    page = undefined;
  }
});

afterAll(async () => {
  if (browser) await browser.close();
  if (service) await service.stop();
  if (standin) await standin.stop();
}, 20_000);

async function submitFor(code: string): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const newPage = await context.newPage();
  const response = await newPage.goto(
    `${service.url}/?hb_use=${encodeURIComponent(code)}`,
    { waitUntil: "networkidle" },
  );
  expect(response?.status()).toBe(200);
  await newPage.locator(".upload-screen").waitFor();
  await newPage.locator('input[data-slot="1"]').setInputFiles(SALLY);
  await newPage.locator(".replacepill").waitFor();
  await newPage.getByRole("button", { name: "Make my issue" }).click();
  page = newPage;
  return newPage;
}

describe("SD-HB-04 hold screens in the browser", () => {
  test("a denied hold shows 01b with the same-tab purchase link and a clean URL", async () => {
    standin.resetCalls();
    const code = "ui-denied-code-hb04";
    const target = await submitFor(code);
    await target.locator(".checking-screen").waitFor();
    await target.locator(".state-screen .statesheet").waitFor({ timeout: 15_000 });
    await target.waitForFunction(() => location.pathname === "/" && location.search === "");

    expect(target.url()).toBe(`${service.url}/`);
    expect(await target.locator(".topbar .now").innerText()).toBe("Use unavailable");
    expect(await target.locator(".state-screen h1").innerText()).toBe(
      "This use can’t be used.",
    );
    expect(await target.locator(".state-screen .lede").innerText()).toBe(
      "We couldn’t reserve your use, so no issue was started and nothing was made.",
    );
    const link = target.getByRole("link", { name: "Back to your purchase" });
    expect(await link.getAttribute("href")).toBe(OFFER_URL);
    expect(await link.getAttribute("target")).toBeNull();
    const content = await target.content();
    expect(content).not.toContain(code);
    expect(content).not.toContain("hb_use");
    expect(await target.locator(".checking-screen").count()).toBe(0);

    expect(standin.calls).toHaveLength(1);
    expect(standin.calls[0]?.path).toBe("/v1/usage/hold");
    const sent = JSON.parse(standin.calls[0]?.body ?? "{}") as Record<string, unknown>;
    expect(sent["access_secret"]).toBe(code);
    expect(sent["units"]).toBe(1);
    expect(sent["ttl_seconds"]).toBe(1800);
    expect(sent["operation"]).toBe("sd_use");

    await target.route(OFFER_URL, (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<h1>Purchase</h1>" }),
    );
    const pagesBefore = target.context().pages().length;
    await Promise.all([
      target.waitForURL(OFFER_URL),
      link.click(),
    ]);
    expect(target.url()).toBe(OFFER_URL);
    expect(target.context().pages().length).toBe(pagesBefore);
    expect(await target.locator("h1").innerText()).toBe("Purchase");
    await target.unroute(OFFER_URL);
  }, 60_000);

  test("an unknown hold stays on 02b-checking under the pending token on reload with no new hold", async () => {
    standin.resetCalls();
    standin.pushFault({ kind: "hang" });
    const code = "ui-unknown-code-hb04";
    const target = await submitFor(code);
    await target.locator(".checking-screen").waitFor();
    await target.waitForFunction(() => {
      return new URL(location.href).searchParams.has("pending");
    });
    const pendingToken = new URL(target.url()).searchParams.get("pending");
    expect(pendingToken).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 1200));

    expect(target.url()).toBe(`${service.url}/?pending=${pendingToken}`);
    expect(await target.locator(".topbar .now").innerText()).toBe("Checking");
    expect(await target.locator("h1").innerText()).toBe("Checking your photos.");
    expect(await target.locator(".steps li.now .stxt").innerText()).toContain(
      "Checking your photos",
    );
    expect((await target.content()).includes(code)).toBe(false);
    expect(standin.calls).toHaveLength(1);

    const reloaded = await target.reload({ waitUntil: "networkidle" });
    expect(reloaded?.status()).toBe(200);
    await target.locator(".checking-screen").waitFor();
    expect(target.url()).toBe(`${service.url}/?pending=${pendingToken}`);
    expect(await target.locator(".topbar .now").innerText()).toBe("Checking");
    expect(await target.locator("h1").innerText()).toBe("Checking your photos.");
    expect((await target.content()).includes(code)).toBe(false);
    expect((await target.content()).includes("hb_use")).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(standin.calls).toHaveLength(1);
  }, 60_000);
});
