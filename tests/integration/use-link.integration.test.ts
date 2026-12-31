// SD-HB-01 integration: the use code is read on the server and never exposed.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import {
  ensureBuilt,
  startService,
  type RunningService,
  type ServiceEnv,
} from "./helpers.js";
import {
  submissionBody,
  fixtureBytes,
  extractBootstrap,
  openUseLink,
  startUsageSpy,
  submitRaw,
  type UsageSpy,
} from "./intake-helpers.js";

const OFFER_URL = "https://buyer.example.test/buy/example?plan=one&ref=use";

let spy: UsageSpy;
let service: RunningService;

const SERVICE_ENV: ServiceEnv = {
  HUMMINGBIRD_OFFER_PAGE_URL: OFFER_URL,
};

beforeAll(async () => {
  await ensureBuilt();
  spy = startUsageSpy();
  service = await startService({ ...SERVICE_ENV, HUMMINGBIRD_USAGE_API_BASE_URL: spy.url });
}, 240_000);

afterAll(async () => {
  if (service) await service.stop();
  if (spy) await spy.stop();
}, 10_000);

beforeEach(() => {
  spy.reset();
});

function expectMissingLink(response: Response, html: string, extraForbidden: string[] = []): void {
  expect(response.status).toBe(400);
  expect(response.status).toBeGreaterThanOrEqual(400);
  expect(response.headers.get("location")).toBeNull();
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(html).toContain("Link not recognised");
  expect(html).toContain("This link is <em>missing</em> its use code.");
  expect(html).toContain(
    '<a class="go" href="https://buyer.example.test/buy/example?plan=one&amp;ref=use">Back to your purchase</a>',
  );
  expect(html).not.toContain("target=");
  expect(html).not.toContain("_blank");
  expect(html).not.toContain("hb_use");
  expect(html).not.toContain("http-equiv");
  for (const value of extraForbidden) {
    expect(html).not.toContain(value);
  }
}

describe("SD-HB-01 missing, empty, and too-long use codes", () => {
  test("missing hb_use is refused with 01-missing-link and no Usage API call", async () => {
    const response = await fetch(`${service.url}/`, { redirect: "manual" });
    const html = await response.text();
    expectMissingLink(response, html);
    expect(spy.calls).toHaveLength(0);
  });

  test("empty hb_use is refused with 01-missing-link", async () => {
    const response = await fetch(`${service.url}/?hb_use=`, { redirect: "manual" });
    const html = await response.text();
    expectMissingLink(response, html);
    expect(spy.calls).toHaveLength(0);
  });

  test("a 257-character hb_use is refused and not echoed", async () => {
    const longCode = "L".repeat(257);
    const response = await fetch(`${service.url}/?hb_use=${longCode}`, { redirect: "manual" });
    const html = await response.text();
    expectMissingLink(response, html, [longCode]);
    expect(spy.calls).toHaveLength(0);
  });

  test("a repeated hb_use is refused and neither code is echoed", async () => {
    const response = await fetch(
      `${service.url}/?hb_use=first-use-code-11&hb_use=second-use-code-22`,
      { redirect: "manual" },
    );
    const html = await response.text();
    expectMissingLink(response, html, ["first-use-code-11", "second-use-code-22"]);
    expect(spy.calls).toHaveLength(0);
  });

  test("logs contain none of the refused codes", () => {
    const logs = service.logs();
    expect(logs).not.toContain("L".repeat(257));
  });
});

describe("SD-HB-01 valid use link and stripped address", () => {
  const code = "valid-use-code-6f1c2b";

  test("the upload page loads, the code is in no HTML or asset, and the clean path is injected", async () => {
    const opened = await openUseLink(service.url, code);
    // Add no extra params through the helper; the code itself is what must go.
    expect(opened.response.status).toBe(200);
    expect(opened.response.headers.get("location")).toBeNull();
    expect(opened.response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(opened.response.headers.get("cache-control")).toBe("no-store");
    expect(opened.setCookie).toContain("sd_session=");
    expect(opened.setCookie).toContain("HttpOnly");
    expect(opened.setCookie).toContain("SameSite=Lax");
    expect(opened.setCookie).not.toContain(code);

    const html = opened.html;
    expect(html).not.toContain(code);
    expect(html).not.toContain("hb_use");
    expect(html).toContain('history.replaceState(null,"","/")');
    const bootstrap = extractBootstrap(html);
    expect(bootstrap.screen).toBe("upload");
    expect(bootstrap.catalog).toEqual({
      layouts: ["High-Fashion Gloss", "Indie Film Zine"],
      styles: ["K-Pop Star for a Day", "90s Hong Kong Cinema", "Paris Fashion Week"],
    });

    const scriptMatch = /<script[^>]*src="([^"]+\.js)"/.exec(html);
    expect(scriptMatch?.[1]).toBeDefined();
    const scriptResponse = await fetch(`${service.url}${scriptMatch?.[1] ?? ""}`);
    const script = await scriptResponse.text();
    expect(script).not.toContain(code);
    expect(script).not.toContain("hb_use");

    expect(spy.calls).toHaveLength(0);
    expect(service.logs()).not.toContain(code);
  });

  test("a refresh with the session cookie and no hb_use reloads the upload page", async () => {
    const opened = await openUseLink(service.url, "refresh-use-code-912a");
    const response = await fetch(`${service.url}/`, {
      headers: { cookie: opened.cookie },
    });
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).not.toContain("refresh-use-code-912a");
    expect(html).not.toContain("hb_use");
    expect(extractBootstrap(html).screen).toBe("upload");
    expect(spy.calls).toHaveLength(0);
    expect(service.logs()).not.toContain("refresh-use-code-912a");
  });

  test("a valid code with other query parameters strips them from the later address", async () => {
    const codeWithParams = "strip-params-code-33ab";
    const response = await fetch(
      `${service.url}/?utm_source=news&hb_use=${codeWithParams}`,
      { redirect: "manual" },
    );
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('history.replaceState(null,"","/")');
    expect(html).not.toContain("utm_source=news");
    expect(html).not.toContain(codeWithParams);
    expect(html).not.toContain("hb_use");
  });
});

describe("SD-HB-01 status without hb_use", () => {
  const code = "pending-flow-code-77ab";

  test("a pending submission's token answers checking without hb_use", async () => {
    const opened = await openUseLink(service.url, code);
    expect(opened.response.status).toBe(200);
    const sally = await fixtureBytes("sally-ride.jpg");
    const submitted = await submitRaw(
      service.url,
      opened.cookie,
      submissionBody([sally], {
        layout: "High-Fashion Gloss",
        style: "K-Pop Star for a Day",
        name: "Mia",
        storyline: "A cover story.",
      }),
    );
    expect(submitted.response.status).toBe(201);
    expect(submitted.body.status).toBe("checking");
    const pendingToken: string = submitted.body.pending_token;
    expect(typeof pendingToken).toBe("string");
    expect(pendingToken.length).toBeGreaterThanOrEqual(32);
    expect(pendingToken).toMatch(/^[A-Za-z0-9_-]+$/);
    await spy.waitForCalls(1);
    expect(spy.calls).toHaveLength(1);

    const status = await fetch(`${service.url}/v1/status?pending_token=${pendingToken}`);
    expect(status.status).toBe(200);
    expect(status.headers.get("cache-control")).toBe("no-store");
    expect(status.headers.get("referrer-policy")).toBe("no-referrer");
    const statusBody = await status.json();
    expect(statusBody).toEqual({ state: "checking" });

    const page = await fetch(`${service.url}/?pending=${pendingToken}`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).not.toContain("hb_use");
    expect(html).not.toContain(code);
    const bootstrap = extractBootstrap(html);
    expect(bootstrap.screen).toBe("checking");
    expect(bootstrap.pendingToken).toBe(pendingToken);
    expect(bootstrap.preview).toEqual({
      name: "Mia",
      storyline: "A cover story.",
      style: "K-Pop Star for a Day",
      layout: "High-Fashion Gloss",
    });

    // A bad hb_use alongside a valid pending-submission token is not refused.
    const withBadCode = await fetch(
      `${service.url}/?hb_use=${"x".repeat(257)}&pending=${pendingToken}`,
    );
    expect(withBadCode.status).toBe(200);
    expect(extractBootstrap(await withBadCode.text()).screen).toBe("checking");

    // A reload with only the session cookie stays on the checking screen.
    const cookieOnly = await fetch(`${service.url}/`, {
      headers: { cookie: opened.cookie },
    });
    expect(cookieOnly.status).toBe(200);
    expect(extractBootstrap(await cookieOnly.text()).screen).toBe("checking");

    expect(spy.calls).toHaveLength(1);
    expect(service.logs()).not.toContain(code);
    expect(service.logs()).not.toContain(pendingToken);
  });

  test("random and missing tokens are refused and return no status", async () => {
    const random = "not-a-real-token-0123456789abcdef";
    const statusRandom = await fetch(`${service.url}/v1/status?pending_token=${random}`);
    expect(statusRandom.status).toBe(404);
    expect(await statusRandom.json()).toEqual({ error: "not found" });

    const statusJob = await fetch(`${service.url}/v1/status?job_token=${random}`);
    expect(statusJob.status).toBe(404);
    expect(await statusJob.json()).toEqual({ error: "not found" });

    const statusBare = await fetch(`${service.url}/v1/status`);
    expect(statusBare.status).toBe(404);

    const page = await fetch(`${service.url}/?pending=${random}`);
    expect(page.status).toBe(404);
    expect(await page.text()).not.toContain("checking");

    const noCookie = await submitRaw(
      service.url,
      undefined,
      submissionBody([await fixtureBytes("sally-ride.jpg")], {
        layout: "High-Fashion Gloss",
        style: "K-Pop Star for a Day",
      }),
    );
    expect(noCookie.response.status).toBe(401);
    expect(spy.calls).toHaveLength(0);
  });
});
