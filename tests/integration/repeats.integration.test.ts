// SD-HB-08 integration: one active job per use code; repeated submit, refresh
// and reopen return that job with no new hold; unknown hold stays checking and
// a later allowed hold makes exactly one job.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ensureBuilt, startService, type RunningService } from "./helpers.js";
import {
  extractBootstrap,
  fixtureBytes,
  openUseLink,
  submissionBody,
  submitRaw,
  type PageBootstrap,
} from "./intake-helpers.js";
import { startUsageStandIn, type StandIn } from "../support/hummingbird-standin.js";
import { FAKE_DETECTOR, loadBuiltModules, testConfig, waitFor } from "../support/built-app.js";

const API_TOKEN = "usage-api-token-hb08";
const CODE = "repeat-code-hb08";
const PREVIEW_FIELDS = {
  layout: "High-Fashion Gloss",
  style: "K-Pop Star for a Day",
  name: "Mia",
  storyline: "First try",
};

let modules: Awaited<ReturnType<typeof loadBuiltModules>>;

beforeAll(async () => {
  modules = await loadBuiltModules();
}, 240_000);

async function pageScreen(url: string, cookie: string): Promise<PageBootstrap> {
  const page = await fetch(url, { headers: { cookie } });
  expect(page.status).toBe(200);
  return extractBootstrap(await page.text());
}

describe("SD-HB-08 repeats on the built service", () => {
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
    });
  }, 240_000);

  afterAll(async () => {
    if (service) await service.stop();
    if (standin) await standin.stop();
  }, 10_000);

  test("repeated submit, refresh and reopen return the same queued job with no new hold", async () => {
    const sally = await fixtureBytes("sally-ride.jpg");
    const opened = await openUseLink(service.url, CODE);
    expect(opened.response.status).toBe(200);
    const submitted = await submitRaw(
      service.url,
      opened.cookie,
      submissionBody([sally], PREVIEW_FIELDS),
    );
    expect(submitted.response.status).toBe(201);
    const queued = await waitFor(async () => {
      const screen = await pageScreen(`${service.url}/`, opened.cookie);
      return screen.screen === "queued" ? screen : undefined;
    }, 15_000, "queued screen");
    const jobToken = String(queued.jobToken);
    expect(jobToken.length).toBeGreaterThanOrEqual(32);
    await waitFor(() => (standin.calls.length >= 1 ? true : undefined));
    expect(standin.calls).toHaveLength(1);

    const repeated = await submitRaw(
      service.url,
      opened.cookie,
      submissionBody([sally], { ...PREVIEW_FIELDS, name: "Changed" }),
    );
    expect(repeated.response.status).toBe(200);
    expect(repeated.body).toEqual({
      status: "repeat",
      job_token: jobToken,
      preview: PREVIEW_FIELDS,
    });

    const refreshed = await pageScreen(`${service.url}/`, opened.cookie);
    expect(refreshed.screen).toBe("queued");
    expect(refreshed.jobToken).toBe(jobToken);
    expect(refreshed.preview).toEqual(PREVIEW_FIELDS);

    const jobRefresh = await pageScreen(
      `${service.url}/?job_token=${encodeURIComponent(jobToken)}`,
      opened.cookie,
    );
    expect(jobRefresh.screen).toBe("queued");
    expect(jobRefresh.jobToken).toBe(jobToken);

    const reopened = await openUseLink(service.url, CODE);
    expect(reopened.response.status).toBe(200);
    const reopenedBootstrap = extractBootstrap(reopened.html);
    expect(reopenedBootstrap.screen).toBe("repeat");
    expect(reopenedBootstrap.jobToken).toBe(jobToken);
    expect(reopenedBootstrap.preview).toEqual(PREVIEW_FIELDS);
    expect(reopened.html).not.toContain(CODE);
    expect(reopened.html).not.toContain("hb_use");

    const reopenedAgain = await openUseLink(service.url, CODE);
    expect(extractBootstrap(reopenedAgain.html).screen).toBe("repeat");
    expect(extractBootstrap(reopenedAgain.html).jobToken).toBe(jobToken);
    expect(standin.calls).toHaveLength(1);

    const status = await fetch(
      `${service.url}/v1/status?job_token=${encodeURIComponent(jobToken)}`,
    );
    expect(status.status).toBe(200);
    expect(await status.json()).toEqual({ state: "queued" });
  });
});

describe("SD-HB-08 unknown hold then allowed, and refresh while generating", () => {
  test("no new hold while unknown or repeated; generating refresh and reopen use the same job", async () => {
    const { buildApp, MemoryStore, UsageClient } = modules;
    const bodies: string[] = [];
    let resolveHold: ((response: Response) => void) | undefined;
    const pendingHold = new Promise<Response>((resolve) => {
      resolveHold = resolve;
    });
    const usage = new UsageClient({
      fetch: (async (_input, init) => {
        bodies.push(String(init?.body ?? ""));
        return await pendingHold;
      }) as typeof fetch,
      timeoutMs: 60_000,
      retryBaseMs: 10,
      retryMaxMs: 10,
      sleep: async () => {},
      random: () => 0,
    });
    const now = 1_700_000_000_000;
    const store = new MemoryStore(() => now);
    const code = "repeat-unknown-code-hb08";
    const app = buildApp(testConfig({ usageApiBaseUrl: "https://usage.example.test" }), {
      store,
      usage,
      detector: FAKE_DETECTOR,
      now: () => now,
    });

    const opened = await app.inject({ method: "GET", url: `/?hb_use=${code}` });
    expect(opened.statusCode).toBe(200);
    const cookie = (opened.headers["set-cookie"] ?? "").toString().split(";")[0] ?? "";
    const sally = await fixtureBytes("sally-ride.jpg");
    const payload = JSON.stringify(submissionBody([sally], PREVIEW_FIELDS));

    const submitted = await app.inject({
      method: "POST",
      url: "/v1/submissions",
      headers: { cookie, "content-type": "application/json" },
      payload,
    });
    expect(submitted.statusCode).toBe(201);
    const pendingToken: string = submitted.json().pending_token;
    await waitFor(() => (bodies.length === 1 ? true : undefined));
    expect(store.activeJobForCode(code)).toBeUndefined();

    // While the hold is unknown: refresh and reopen show checking; resubmit
    // returns the same pending token and makes no new hold.
    const refreshUnknown = await app.inject({ method: "GET", url: "/", headers: { cookie } });
    expect(extractBootstrap(refreshUnknown.body).screen).toBe("checking");
    expect(extractBootstrap(refreshUnknown.body).pendingToken).toBe(pendingToken);
    const reopenUnknown = await app.inject({
      method: "GET",
      url: `/?hb_use=${code}`,
      headers: { cookie },
    });
    expect(extractBootstrap(reopenUnknown.body).screen).toBe("checking");
    const resubmitUnknown = await app.inject({
      method: "POST",
      url: "/v1/submissions",
      headers: { cookie, "content-type": "application/json" },
      payload,
    });
    expect(resubmitUnknown.statusCode).toBe(200);
    expect(resubmitUnknown.json().status).toBe("checking");
    expect(resubmitUnknown.json().pending_token).toBe(pendingToken);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(bodies).toHaveLength(1);

    resolveHold?.(
      Response.json({
        decision: "allowed",
        hold_id: "hold-repeat-1",
        units_held: 1,
        remaining: 1,
        expires_at: "2027-01-01T00:00:00.000Z",
      }),
    );
    const job = await waitFor(() => store.activeJobForCode(code), 5000, "single queued job");
    expect(store.jobsForCode(code)).toHaveLength(1);
    expect(job.holdId).toBe("hold-repeat-1");
    expect(job.state).toBe("queued");
    const jobToken = job.token;
    expect(bodies).toHaveLength(1);

    // A later repeated submit returns the same job and adds no hold.
    const repeated = await app.inject({
      method: "POST",
      url: "/v1/submissions",
      headers: { cookie, "content-type": "application/json" },
      payload,
    });
    expect(repeated.statusCode).toBe(200);
    expect(repeated.json()).toEqual({
      status: "repeat",
      job_token: jobToken,
      preview: PREVIEW_FIELDS,
    });
    expect(bodies).toHaveLength(1);
    expect(store.jobsForCode(code)).toHaveLength(1);

    // Refresh while generating shows 05-generating; reopen shows 06-repeat.
    expect(store.transitionJob(jobToken, "generating")?.state).toBe("generating");
    const generatingRefresh = await app.inject({
      method: "GET",
      url: `/?job_token=${encodeURIComponent(jobToken)}`,
      headers: { cookie },
    });
    expect(generatingRefresh.statusCode).toBe(200);
    const generatingBootstrap = extractBootstrap(generatingRefresh.body);
    expect(generatingBootstrap.screen).toBe("generating");
    expect(generatingBootstrap.jobToken).toBe(jobToken);
    expect(generatingBootstrap.preview).toEqual(PREVIEW_FIELDS);

    const cookieRefresh = await app.inject({ method: "GET", url: "/", headers: { cookie } });
    expect(extractBootstrap(cookieRefresh.body).screen).toBe("generating");
    expect(extractBootstrap(cookieRefresh.body).jobToken).toBe(jobToken);

    const reopen = await app.inject({ method: "GET", url: `/?hb_use=${code}` });
    expect(reopen.statusCode).toBe(200);
    const reopenBootstrap = extractBootstrap(reopen.body);
    expect(reopenBootstrap.screen).toBe("repeat");
    expect(reopenBootstrap.jobToken).toBe(jobToken);
    expect(reopenBootstrap.preview).toEqual(PREVIEW_FIELDS);
    expect(reopen.body).not.toContain(code);

    const repeatedGenerating = await app.inject({
      method: "POST",
      url: "/v1/submissions",
      headers: { cookie, "content-type": "application/json" },
      payload,
    });
    expect(repeatedGenerating.statusCode).toBe(200);
    expect(repeatedGenerating.json().status).toBe("repeat");
    expect(repeatedGenerating.json().job_token).toBe(jobToken);
    expect(bodies).toHaveLength(1);
    expect(store.jobsForCode(code)).toHaveLength(1);
    await app.close();
  });
});
