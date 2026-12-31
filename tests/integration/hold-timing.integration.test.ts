// SD-HB-07 integration: hold retry pacing and timeout are configurable and
// clock-driven; the queued job stores its 20-minute deadline from queuedAt.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  ensureBuilt,
  loadBuiltConfig,
  startService,
  type RunningService,
} from "./helpers.js";
import {
  base64,
  extractBootstrap,
  fixtureBytes,
  openUseLink,
  submissionBody,
  submitRaw,
} from "./intake-helpers.js";
import { FAKE_DETECTOR, loadBuiltModules, testConfig, waitFor } from "../support/built-app.js";
import { startUsageStandIn, type StandIn } from "../support/hummingbird-standin.js";

let modules: Awaited<ReturnType<typeof loadBuiltModules>>;

beforeAll(async () => {
  modules = await loadBuiltModules();
}, 240_000);

interface SentCall {
  url: string;
  authorization: string;
  body: string;
}

describe("SD-HB-07 controllable clocks and pacing", () => {
  test("built config reads the hold pacing settings", async () => {
    const config = await loadBuiltConfig({
      HUMMINGBIRD_USAGE_API_BASE_URL: "https://usage.example.test",
      HUMMINGBIRD_API_TOKEN: "usage-key",
      STUNT_DOUBLE_OPERATION: "sd_use",
      HUMMINGBIRD_OFFER_PAGE_URL: "https://buyer.example.test/buy/example",
      HUMMINGBIRD_SERVICE_SECRET: "service-secret",
      STUNT_DOUBLE_HOLD_TIMEOUT_MS: "1234",
      STUNT_DOUBLE_HOLD_RETRY_MS: "50",
      STUNT_DOUBLE_HOLD_RETRY_MAX_MS: "400",
    });
    expect(config.holdTimeoutMs).toBe(1234);
    expect(config.holdRetryBaseMs).toBe(50);
    expect(config.holdRetryMaxMs).toBe(400);
  });

  test("timeout and 5xx retry with recorded pacing until allowed; job deadline uses the injected clock", async () => {
    const { buildApp, MemoryStore, UsageClient } = modules;
    const calls: SentCall[] = [];
    const sleeps: number[] = [];
    let attempt = 0;
    const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      attempt += 1;
      calls.push({
        url: String(input),
        authorization: String((init?.headers as Record<string, string>)?.authorization),
        body: String(init?.body ?? ""),
      });
      if (attempt === 1) {
        return await new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const error = new Error("aborted");
            error.name = "AbortError";
            reject(error);
          });
        });
      }
      if (attempt === 2) return new Response("unavailable", { status: 503 });
      return Response.json({
        decision: "allowed",
        hold_id: "hold-timing-1",
        units_held: 1,
        remaining: 1,
        expires_at: "2027-01-01T00:00:00.000Z",
      });
    }) as typeof fetch;

    const usage = new UsageClient({
      fetch: fakeFetch,
      timeoutMs: 20,
      retryBaseMs: 100,
      retryMaxMs: 250,
      random: () => 0,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });

    let now = 1_800_000_000_000;
    const store = new MemoryStore(() => now);
    const code = "timing-clock-code";
    const app = buildApp(
      testConfig({
        usageApiBaseUrl: "https://usage.example.test",
        usageApiKey: "usage-api-key-timing",
        operation: "sd_use",
      }),
      { store, usage, detector: FAKE_DETECTOR, now: () => now },
    );

    const opened = await app.inject({ method: "GET", url: `/?hb_use=${code}` });
    expect(opened.statusCode).toBe(200);
    const cookie = (opened.headers["set-cookie"] ?? "").toString().split(";")[0] ?? "";
    const sally = await fixtureBytes("sally-ride.jpg");
    const submitted = await app.inject({
      method: "POST",
      url: "/v1/submissions",
      headers: { cookie, "content-type": "application/json" },
      payload: JSON.stringify(
        submissionBody([sally], {
          layout: "High-Fashion Gloss",
          style: "K-Pop Star for a Day",
        }),
      ),
    });
    expect(submitted.statusCode).toBe(201);

    const job = await waitFor(() => store.activeJobForCode(code), 5000, "queued job");
    expect(calls).toHaveLength(3);
    expect(sleeps).toEqual([100, 200]);
    expect(new Set(calls.map((call) => call.body)).size).toBe(1);
    expect(new Set(calls.map((call) => call.url)).size).toBe(1);
    expect(calls[0]?.url).toBe("https://usage.example.test/v1/usage/hold");
    expect(calls[0]?.authorization).toBe("Bearer usage-api-key-timing");
    const sent = JSON.parse(calls[0]?.body ?? "{}") as Record<string, unknown>;
    expect(sent["ttl_seconds"]).toBe(1800);
    expect(sent["units"]).toBe(1);
    expect(sent["operation"]).toBe("sd_use");

    expect(job.holdId).toBe("hold-timing-1");
    expect(job.queuedAt).toBe(now);
    expect(job.deadlineAt).toBe(now + 20 * 60 * 1000);
    expect(job.deadlineAt - job.queuedAt).toBeLessThan(1800 * 1000);

    const deadline = job.deadlineAt;
    now += 20 * 60 * 1000 - 1;
    expect(job.deadlineAt).toBe(deadline);
    expect(now).toBeLessThan(job.deadlineAt);
    now += 1;
    expect(now).toBe(job.deadlineAt);
    expect(store.jobByToken(job.token)?.state).toBe("queued");
    await app.close();
  });
});

describe("SD-HB-07 retries until definite with no limit", () => {
  const API_TOKEN = "usage-api-token-hb07";
  const CODE = "timing-code-hb07";
  let standin: StandIn;
  let service: RunningService;

  beforeAll(async () => {
    await ensureBuilt();
    standin = startUsageStandIn({
      apiToken: API_TOKEN,
      entitlements: [{ accessSecret: CODE, quota: 2, operation: "sd_use" }],
    });
    service = await startService({
      HUMMINGBIRD_USAGE_API_BASE_URL: standin.url,
      HUMMINGBIRD_API_TOKEN: API_TOKEN,
      STUNT_DOUBLE_OPERATION: "sd_use",
      HUMMINGBIRD_OFFER_PAGE_URL: "https://buyer.example.test/buy/example",
      STUNT_DOUBLE_HOLD_TIMEOUT_MS: "500",
      STUNT_DOUBLE_HOLD_RETRY_MS: "5",
      STUNT_DOUBLE_HOLD_RETRY_MAX_MS: "10",
    });
  }, 240_000);

  afterAll(async () => {
    if (service) await service.stop();
    if (standin) await standin.stop();
  }, 10_000);

  test("more than three unknown answers keep retrying the same key and body until allowed", async () => {
    for (let i = 0; i < 4; i += 1) {
      standin.pushFault({ kind: "status", status: 503 });
    }
    const opened = await openUseLink(service.url, CODE);
    expect(opened.response.status).toBe(200);
    const sally = await fixtureBytes("sally-ride.jpg");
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
    }, 8000);
    expect(queued.jobToken).toBeDefined();
    expect(standin.calls).toHaveLength(5);
    const bodies = standin.calls.map((call) => call.body);
    expect(new Set(bodies).size).toBe(1);
    for (const call of standin.calls) {
      expect(call.path).toBe("/v1/usage/hold");
      expect(call.authorization).toBe(`Bearer ${API_TOKEN}`);
    }
    const sent = JSON.parse(bodies[0] ?? "{}") as Record<string, unknown>;
    expect(sent["access_secret"]).toBe(CODE);
    expect(sent["ttl_seconds"]).toBe(1800);
    expect(sent["units"]).toBe(1);
    expect(sent["operation"]).toBe("sd_use");
  });
});
