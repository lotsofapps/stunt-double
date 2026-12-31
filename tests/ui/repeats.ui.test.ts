// SD-HB-08 E2E: 04-queued, 05-generating refresh, repeated submit and reopen
// all show one job with one hold; refresh while generating stays on the same job.
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import type { Browser, BrowserContext, Page } from "playwright";
import { ensureBuilt, ROOT } from "../integration/helpers.js";
import {
  startUsageStandIn,
  type StandIn,
} from "../support/hummingbird-standin.js";
import { FAKE_DETECTOR, loadBuiltModules, testConfig, waitFor } from "../support/built-app.js";
import { launchBrowser } from "./browser.js";

const SALLY = join(ROOT, "tests/fixtures/images/sally-ride.jpg");
const API_TOKEN = "ui-repeat-api-token";
const CODE = "ui-repeat-code-hb08";
const FINE =
  "You can close this page. Come back with the same link, or refresh. You’ll see this same issue, not a new one.";
const NOTE =
  "This is the issue you already started. Opening your link again, refreshing, or sending twice doesn’t start a second issue or use anything extra.";

let modules: Awaited<ReturnType<typeof loadBuiltModules>>;
let browser: Browser;
let standin: StandIn;
let app: ReturnType<typeof modules.buildApp>;
let store: InstanceType<typeof modules.MemoryStore>;
let baseUrl: string;
let context: BrowserContext | undefined;
const extraPages: Page[] = [];

beforeAll(async () => {
  await ensureBuilt();
  modules = await loadBuiltModules();
  browser = await launchBrowser();
}, 240_000);

afterEach(async () => {
  if (context !== undefined) {
    await context.close();
    context = undefined;
  }
  extraPages.length = 0;
});

afterAll(async () => {
  if (browser) await browser.close();
  if (app) await app.close();
  if (standin) await standin.stop();
}, 20_000);

async function openUpload(target: Page): Promise<void> {
  const response = await target.goto(`${baseUrl}/?hb_use=${encodeURIComponent(CODE)}`, {
    waitUntil: "networkidle",
  });
  expect(response?.status()).toBe(200);
  await target.locator(".upload-screen").waitFor();
  await target.locator('input[data-slot="1"]').setInputFiles(SALLY);
  await target.locator(".replacepill").waitFor();
}

function normalized(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

describe("SD-HB-08 repeat screens in the browser", () => {
  test("queued, repeated submit, generating refresh and reopen share one job", async () => {
    standin = startUsageStandIn({
      apiToken: API_TOKEN,
      entitlements: [{ accessSecret: CODE, quota: 2, operation: "sd_use" }],
    });
    const now = 1_700_000_000_000;
    store = new modules.MemoryStore(() => now);
    app = modules.buildApp(
      testConfig({ usageApiBaseUrl: standin.url, usageApiKey: API_TOKEN }),
      { store, detector: FAKE_DETECTOR, now: () => now },
    );
    await app.listen({ host: "127.0.0.1", port: 0 });
    const address = app.server.address();
    if (address === null || typeof address === "string") throw new Error("no listen address");
    baseUrl = `http://127.0.0.1:${address.port}`;

    context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const pageA = await context.newPage();
    const pageB = await context.newPage();
    await openUpload(pageA);
    await openUpload(pageB);

    // A submits; B is a second tab already on the upload page for the same use.
    await pageA.getByRole("button", { name: "Make my issue" }).click();
    await pageA.locator(".checking-screen").waitFor();
    await pageA.locator(".checking-copy h1", { hasText: "Your issue is" }).waitFor({
      timeout: 15_000,
    });
    await waitFor(() => (standin.calls.length === 1 ? true : undefined), 5000, "one hold");

    // 04-queued: exact copy, pill, steps, fine, and the job-token URL.
    expect(await pageA.locator(".topbar .now").innerText()).toBe("In line");
    expect(await pageA.locator("h1").innerText()).toBe("Your issue is in line.");
    expect(await pageA.locator(".lede").innerText()).toBe(
      "Your photos passed and your use is held. We’ll start making it in a moment.",
    );
    expect(await pageA.locator(".checking-cover .photocap").innerText()).toBe(
      "The cover you put together",
    );
    expect(await pageA.locator(".steps li").count()).toBe(4);
    expect(await pageA.locator(".steps li.done .stxt").allInnerTexts()).toEqual([
      "Photos checked",
    ]);
    expect(await pageA.locator(".steps li.now .stxt").innerText()).toContain("In line");
    expect(await pageA.locator(".steps li.now .stxt").innerText()).toContain("Now");
    expect(await pageA.locator(".steps li:not(.done):not(.now) .stxt").allInnerTexts()).toEqual([
      "Making your issue",
      "Ready",
    ]);
    expect(await pageA.locator(".fine").innerText()).toBe(FINE);
    expect(await pageA.locator(".note").count()).toBe(0);
    const jobUrlA = pageA.url();
    const jobToken = new URL(jobUrlA).searchParams.get("job_token");
    if (jobToken === null || jobToken === "") throw new Error("missing job_token in queued URL");
    expect(jobUrlA).not.toContain(CODE);
    expect(await pageA.content()).not.toContain(CODE);
    expect(standin.calls).toHaveLength(1);
    expect(store.jobsForCode(CODE)).toHaveLength(1);

    // Repeated submit from the second tab: 06-repeat for the same job, no hold.
    await pageB.getByRole("button", { name: "Make my issue" }).click();
    await pageB.locator(".note").waitFor();
    expect(await pageB.locator(".topbar .now").innerText()).toBe("Making it");
    expect(await pageB.locator("h1").innerText()).toBe("We’re making your issue.");
    expect(await pageB.locator(".lede").innerText()).toBe(
      "Your photos, story and pages are coming together. This page updates by itself.",
    );
    expect(await pageB.locator(".note b").innerText()).toBe(
      "This is the issue you already started.",
    );
    expect(normalized(await pageB.locator(".note").innerText())).toBe(NOTE);
    expect(await pageB.locator(".steps li").count()).toBe(4);
    expect(await pageB.locator(".steps li.done").count()).toBe(2);
    expect(await pageB.locator(".steps li.now .stxt").innerText()).toContain(
      "Making your issue",
    );
    expect(await pageB.locator(".steps li.now .stxt").innerText()).toContain("Now");
    expect(await pageB.locator(".fine").innerText()).toBe(FINE);
    expect(new URL(pageB.url()).searchParams.get("job_token")).toBe(jobToken);
    expect(pageB.url()).not.toContain(CODE);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(standin.calls).toHaveLength(1);
    expect(store.jobsForCode(CODE)).toHaveLength(1);

    // Refresh while generating shows 05-generating for the same job.
    const job = store.jobsForCode(CODE)[0];
    if (job === undefined) throw new Error("missing job");
    expect(store.transitionJob(job.token, "generating")?.state).toBe("generating");
    const refreshed = await pageA.reload({ waitUntil: "networkidle" });
    expect(refreshed?.status()).toBe(200);
    await pageA.locator(".checking-screen").waitFor();
    expect(pageA.url()).toBe(jobUrlA);
    expect(await pageA.locator(".topbar .now").innerText()).toBe("Making it");
    expect(await pageA.locator("h1").innerText()).toBe("We’re making your issue.");
    expect(await pageA.locator(".lede").innerText()).toBe(
      "Your photos, story and pages are coming together. This page updates by itself.",
    );
    expect(await pageA.locator(".note").count()).toBe(0);
    expect(await pageA.locator(".steps li.done").count()).toBe(2);
    expect(await pageA.locator(".steps li.now .stxt").innerText()).toContain(
      "Making your issue",
    );
    expect(await pageA.locator(".steps li.now .stxt").innerText()).toContain("Now");
    expect(await pageA.locator(".fine").innerText()).toBe(FINE);
    expect(await pageA.content()).not.toContain(CODE);
    expect(standin.calls).toHaveLength(1);

    // Reopening the use link while generating shows 06-repeat for the same job.
    const pageC = await context.newPage();
    extraPages.push(pageC);
    const reopened = await pageC.goto(
      `${baseUrl}/?hb_use=${encodeURIComponent(CODE)}`,
      { waitUntil: "networkidle" },
    );
    expect(reopened?.status()).toBe(200);
    await pageC.locator(".note").waitFor();
    expect(await pageC.locator(".topbar .now").innerText()).toBe("Making it");
    expect(await pageC.locator("h1").innerText()).toBe("We’re making your issue.");
    expect(normalized(await pageC.locator(".note").innerText())).toBe(NOTE);
    expect(await pageC.locator(".steps li.done").count()).toBe(2);
    expect(await pageC.locator(".steps li.now .stxt").innerText()).toContain(
      "Making your issue",
    );
    expect(await pageC.locator(".fine").innerText()).toBe(FINE);
    expect(pageC.url()).not.toContain(CODE);
    expect(pageC.url()).not.toContain("hb_use");
    expect(await pageC.content()).not.toContain(CODE);
    const state = await pageC.evaluate(
      () =>
        (window as unknown as { __SD_STATE__?: { jobToken?: string; screen?: string } })
          .__SD_STATE__,
    );
    expect(state?.screen).toBe("repeat");
    expect(state?.jobToken).toBe(jobToken);
    expect(standin.calls).toHaveLength(1);
    expect(store.jobsForCode(CODE)).toHaveLength(1);
  }, 60_000);
});
