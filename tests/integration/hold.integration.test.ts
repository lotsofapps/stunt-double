// SD-HB-03 integration: a valid upload makes exactly one hold with units 1,
// the configured operation and ttl 1800; the job queues only on allowed.
import { beforeAll, beforeEach, afterAll, describe, expect, test } from "bun:test";
import { ensureBuilt, startService, type RunningService } from "./helpers.js";
import {
  extractBootstrap,
  fixtureBytes,
  openUseLink,
  submissionBody,
  submitRaw,
} from "./intake-helpers.js";
import { startUsageStandIn, type StandIn } from "../support/hummingbird-standin.js";
import { waitFor } from "../support/built-app.js";

const API_TOKEN = "usage-api-token-hb03";
const OFFER_URL = "https://buyer.example.test/buy/example";
const ALLOWED_CODE = "allowed-code-hb03";
const ALLOWED_CODE_TWO = "allowed-code-two-hb03";

let standin: StandIn;
let service: RunningService;
let sally: Uint8Array;

beforeAll(async () => {
  await ensureBuilt();
  sally = await fixtureBytes("sally-ride.jpg");
  standin = startUsageStandIn({
    apiToken: API_TOKEN,
    entitlements: [
      { accessSecret: ALLOWED_CODE, quota: 3, operation: "sd_use" },
      { accessSecret: ALLOWED_CODE_TWO, quota: 3, operation: "sd_use" },
    ],
  });
  service = await startService({
    HUMMINGBIRD_USAGE_API_BASE_URL: standin.url,
    HUMMINGBIRD_API_TOKEN: API_TOKEN,
    STUNT_DOUBLE_OPERATION: "sd_use",
    HUMMINGBIRD_OFFER_PAGE_URL: OFFER_URL,
  });
}, 240_000);

afterAll(async () => {
  if (service) await service.stop();
  if (standin) await standin.stop();
}, 10_000);

beforeEach(() => {
  standin.resetCalls();
});

async function pageScreen(cookie: string): Promise<ReturnType<typeof extractBootstrap>> {
  const page = await fetch(`${service.url}/`, { headers: { cookie } });
  expect(page.status).toBe(200);
  return extractBootstrap(await page.text());
}

describe("SD-HB-03 one allowed hold and a queued job", () => {
  test("valid upload sends one hold with the exact v1 shape and creates a queued job", async () => {
    const opened = await openUseLink(service.url, ALLOWED_CODE);
    expect(opened.response.status).toBe(200);
    expect(extractBootstrap(opened.html).screen).toBe("upload");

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
    expect(Object.keys(submitted.body).sort()).toEqual(["pending_token", "preview", "status"]);
    expect(submitted.body.preview).toEqual({
      name: "Mia",
      storyline: "A cover story.",
      style: "K-Pop Star for a Day",
      layout: "High-Fashion Gloss",
    });
    const pendingToken: string = submitted.body.pending_token;

    const queued = await waitFor(async () => {
      const page = await fetch(`${service.url}/`, { headers: { cookie: opened.cookie } });
      if (page.status !== 200) return undefined;
      const bootstrap = extractBootstrap(await page.text());
      return bootstrap.screen === "queued" ? bootstrap : undefined;
    });
    expect(queued.screen).toBe("queued");
    expect(queued.jobToken).toBeDefined();
    expect(String(queued.jobToken).length).toBeGreaterThanOrEqual(32);
    expect(String(queued.jobToken)).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(queued.preview).toEqual(submitted.body.preview);

    await waitFor(() => (standin.calls.length >= 1 ? true : undefined));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(standin.calls).toHaveLength(1);
    const call = standin.calls[0];
    expect(call?.method).toBe("POST");
    expect(call?.path).toBe("/v1/usage/hold");
    expect(call?.authorization).toBe(`Bearer ${API_TOKEN}`);
    const sent = JSON.parse(call?.body ?? "{}") as Record<string, unknown>;
    expect(Object.keys(sent).sort()).toEqual([
      "access_secret",
      "idempotency_key",
      "operation",
      "ttl_seconds",
      "units",
    ]);
    expect(sent["access_secret"]).toBe(ALLOWED_CODE);
    expect(sent["operation"]).toBe("sd_use");
    expect(sent["units"]).toBe(1);
    expect(sent["ttl_seconds"]).toBe(1800);
    expect(sent["idempotency_key"]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );

    // The pending token stops working once the job is queued; the job token works.
    const pendingStatus = await fetch(
      `${service.url}/v1/status?pending_token=${encodeURIComponent(pendingToken)}`,
    );
    expect(pendingStatus.status).toBe(404);
    const jobPage = await fetch(
      `${service.url}/?job_token=${encodeURIComponent(String(queued.jobToken))}`,
    );
    expect(jobPage.status).toBe(200);
    expect(extractBootstrap(await jobPage.text()).screen).toBe("queued");
    const randomJob = await fetch(`${service.url}/?job_token=not-a-real-job-token-0123456789`);
    expect(randomJob.status).toBe(404);

    const logs = service.logs();
    expect(logs).not.toContain(ALLOWED_CODE);
    expect(logs).not.toContain(API_TOKEN);
    expect(logs).not.toContain(String(sent["idempotency_key"]));
    expect(logs).not.toContain("Bearer");
  });

  test("failed input makes no hold and no job; a later valid upload makes one hold", async () => {
    const opened = await openUseLink(service.url, ALLOWED_CODE_TWO);
    expect(opened.response.status).toBe(200);

    const rejected = await submitRaw(
      service.url,
      opened.cookie,
      submissionBody([], { layout: "High-Fashion Gloss", style: "K-Pop Star for a Day" }),
    );
    expect(rejected.response.status).toBe(400);
    expect(rejected.body.status).toBe("rejected");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(standin.calls).toHaveLength(0);
    expect((await pageScreen(opened.cookie)).screen).toBe("upload");

    const submitted = await submitRaw(
      service.url,
      opened.cookie,
      submissionBody([sally], { layout: "High-Fashion Gloss", style: "K-Pop Star for a Day" }),
    );
    expect(submitted.response.status).toBe(201);
    const queued = await waitFor(async () => {
      const page = await fetch(`${service.url}/`, { headers: { cookie: opened.cookie } });
      if (page.status !== 200) return undefined;
      const bootstrap = extractBootstrap(await page.text());
      return bootstrap.screen === "queued" ? bootstrap : undefined;
    });
    expect(queued.jobToken).toBeDefined();
    await waitFor(() => (standin.calls.length >= 1 ? true : undefined));
    expect(standin.calls).toHaveLength(1);
    expect(JSON.parse(standin.calls[0]?.body ?? "{}").access_secret).toBe(ALLOWED_CODE_TWO);
  });
});
