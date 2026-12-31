// SD-HB-01 UI: the missing-link screen and the use-code strip in a real browser.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import { ensureBuilt, startService, type RunningService } from "../integration/helpers.js";
import { startUsageSpy, type UsageSpy } from "../integration/intake-helpers.js";
import { launchBrowser } from "./browser.js";

const OFFER_URL = "https://buyer.example.test/buy/AbCdEf123456";

let browser: Browser;
let spy: UsageSpy;
let service: RunningService;
let page: Page;

beforeAll(async () => {
  await ensureBuilt();
  spy = startUsageSpy();
  service = await startService({
    HUMMINGBIRD_OFFER_PAGE_URL: OFFER_URL,
    HUMMINGBIRD_USAGE_API_BASE_URL: spy.url,
  });
  browser = await launchBrowser();
  page = await browser.newPage();
}, 240_000);

afterAll(async () => {
  if (page) await page.close();
  if (browser) await browser.close();
  if (service) await service.stop();
  if (spy) await spy.stop();
}, 20_000);

async function expectMissingLink(urlPath: string, forbidden: string[]): Promise<void> {
  const response = await page.goto(`${service.url}${urlPath}`, { waitUntil: "networkidle" });
  expect(response?.status()).toBe(400);
  expect(await page.locator(".topbar .now").innerText()).toBe("Link not recognised");
  expect(await page.locator("h1").innerText()).toBe("This link is missing its use code.");
  const link = page.getByRole("link", { name: "Back to your purchase" });
  expect(await link.getAttribute("href")).toBe(OFFER_URL);
  expect(await link.getAttribute("target")).toBeNull();
  const content = await page.content();
  expect(content).not.toContain("hb_use");
  for (const value of forbidden) expect(content).not.toContain(value);
}

describe("SD-HB-01 missing-link screen in the browser", () => {
  test("a missing use code shows 01-missing-link with the same-tab purchase link", async () => {
    await expectMissingLink("/", []);
    expect(spy.calls).toHaveLength(0);
  });

  test("an empty use code shows the same missing-link screen", async () => {
    await expectMissingLink("/?hb_use=", []);
    expect(spy.calls).toHaveLength(0);
  });

  test("a 257-character use code shows the missing-link screen without echoing it", async () => {
    const longCode = "Q".repeat(257);
    await expectMissingLink(`/?hb_use=${longCode}`, [longCode]);
    expect(spy.calls).toHaveLength(0);
  });

  test("Back to your purchase goes to the configured offer page in the same tab", async () => {
    await expectMissingLink("/", []);
    await page.route(OFFER_URL, (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<h1>Offer</h1>" }),
    );
    const pagesBefore = page.context().pages().length;
    await Promise.all([
      page.waitForURL(OFFER_URL),
      page.getByRole("link", { name: "Back to your purchase" }).click(),
    ]);
    expect(page.url()).toBe(OFFER_URL);
    expect(page.context().pages().length).toBe(pagesBefore);
    expect(await page.locator("h1").innerText()).toBe("Offer");
    await page.unroute(OFFER_URL);
  });
});

describe("SD-HB-01 use link in the browser", () => {
  test("the code is stripped from the address and never appears in the page or later requests", async () => {
    const code = "ui-secret-use-code-9z";
    const requests: Array<{ url: string; resourceType: string; isFirstDocument: boolean }> = [];
    let firstDocument = true;
    page.on("request", (request) => {
      const isDocument = request.resourceType() === "document";
      const isFirstDocument = isDocument && firstDocument;
      if (isFirstDocument) firstDocument = false;
      requests.push({ url: request.url(), resourceType: request.resourceType(), isFirstDocument });
    });

    const response = await page.goto(`${service.url}/?hb_use=${code}`, {
      waitUntil: "networkidle",
    });
    expect(response?.status()).toBe(200);
    await page.locator(".upload-screen").waitFor();

    expect(page.url()).toBe(`${service.url}/`);
    expect(await page.locator(".topbar .now").innerText()).toBe("Your cover");
    expect(await page.locator("h1").innerText()).toContain("Put yourself");

    const content = await page.content();
    expect(content).not.toContain(code);
    expect(content).not.toContain("hb_use");
    expect(await page.evaluate(() => location.href)).toBe(`${service.url}/`);

    const laterRequests = requests.filter((request) => !request.isFirstDocument);
    expect(laterRequests.length).toBeGreaterThan(0);
    for (const request of laterRequests) {
      expect(request.url).not.toContain(code);
      expect(request.url).not.toContain("hb_use");
    }
    expect(spy.calls).toHaveLength(0);
  });

  test("a reload keeps the upload page with no use code and no Usage API call", async () => {
    const response = await page.reload({ waitUntil: "networkidle" });
    expect(response?.status()).toBe(200);
    await page.locator(".upload-screen").waitFor();
    expect(page.url()).toBe(`${service.url}/`);
    expect(await page.locator(".topbar .now").innerText()).toBe("Your cover");
    expect(await page.content()).not.toContain("hb_use");
    expect(spy.calls).toHaveLength(0);
  });
});
