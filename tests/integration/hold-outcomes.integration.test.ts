// SD-HB-04 integration: definite non-allowed holds show 01b-use-unavailable
// with no job; unknown outcomes stay on checking, retry the same key and body
// server-side, and make no new hold on reload, reopen, or resubmit.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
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
import { waitFor } from "../support/built-app.js";

const API_TOKEN = "usage-api-token-hb04";
const OFFER_URL = "https://buyer.example.test/buy/abc?plan=one&ref=use";
const DENIED_CODE = "denied-code-hb04";
const INVALID_CODE = "invalid-secret-code-hb04";
const UNKNOWN_OPERATION_CODE = "unknown-operation-code-hb04";
const OTHER_4XX_CODE = "other-4xx-code-hb04";
const UNKNOWN_FLOW_CODE = "unknown-flow-code-hb04";

let standin: StandIn;
let service: RunningService;
let sally: Uint8Array;

beforeAll(async () => {
  await ensureBuilt();
  sally = await fixtureBytes("sally-ride.jpg");
  standin = startUsageStandIn({
    apiToken: API_TOKEN,
    entitlements: [
      { accessSecret: DENIED_CODE, quota: 0, operation: "sd_use" },
      { accessSecret: UNKNOWN_OPERATION_CODE, quota: 5, operation: "other_op" },
      { accessSecret: OTHER_4XX_CODE, quota: 5, operation: "sd_use" },
      { accessSecret: UNKNOWN_FLOW_CODE, quota: 2, operation: "sd_use" },
    ],
  });
  service = await startService({
    HUMMINGBIRD_USAGE_API_BASE_URL: standin.url,
    HUMMINGBIRD_API_TOKEN: API_TOKEN,
    STUNT_DOUBLE_OPERATION: "sd_use",
    HUMMINGBIRD_OFFER_PAGE_URL: OFFER_URL,
    STUNT_DOUBLE_HOLD_TIMEOUT_MS: "1000",
    STUNT_DOUBLE_HOLD_RETRY_MS: "10",
    STUNT_DOUBLE_HOLD_RETRY_MAX_MS: "20",
  });
}, 240_000);

afterAll(async () => {
  if (service) await service.stop();
  if (standin) await standin.stop();
}, 10_000);

beforeEach(() => {
  standin.resetCalls();
});

async function pageWithCookie(cookie: string, path = "/"): Promise<PageBootstrap> {
  const response = await fetch(`${service.url}${path}`, { headers: { cookie } });
  expect(response.status).toBe(200);
  return extractBootstrap(await response.text());
}

async function submitValid(cookie: string) {
  return submitRaw(
    service.url,
    cookie,
    submissionBody([sally], {
      layout: "High-Fashion Gloss",
      style: "K-Pop Star for a Day",
    }),
  );
}

async function expectUseUnavailable(code: string): Promise<void> {
  const opened = await openUseLink(service.url, code);
  expect(opened.response.status).toBe(200);
  const submitted = await submitValid(opened.cookie);
  expect(submitted.response.status).toBe(201);
  expect(submitted.body.status).toBe("checking");
  const pendingToken: string = submitted.body.pending_token;

  const unavailable = await waitFor(async () => {
    const bootstrap = await pageWithCookie(opened.cookie);
    return bootstrap.screen === "use_unavailable" ? bootstrap : undefined;
  });
  expect(unavailable.offerUrl).toBe(OFFER_URL);
  expect(unavailable.jobToken).toBeUndefined();
  expect(unavailable.pendingToken).toBeUndefined();

  await waitFor(() => (standin.calls.length >= 1 ? true : undefined));
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(standin.calls).toHaveLength(1);
  expect(standin.calls[0]?.method).toBe("POST");
  expect(standin.calls[0]?.path).toBe("/v1/usage/hold");
  expect(standin.calls[0]?.authorization).toBe(`Bearer ${API_TOKEN}`);
  expect(JSON.parse(standin.calls[0]?.body ?? "{}").access_secret).toBe(code);

  // The pending token is no longer valid; reload and reopen keep showing 01b.
  const status = await fetch(
    `${service.url}/v1/status?pending_token=${encodeURIComponent(pendingToken)}`,
  );
  expect(status.status).toBe(404);
  const withPending = await fetch(`${service.url}/?pending=${encodeURIComponent(pendingToken)}`, {
    headers: { cookie: opened.cookie },
  });
  expect(withPending.status).toBe(200);
  const pendingBootstrap = extractBootstrap(await withPending.text());
  expect(pendingBootstrap.screen).toBe("use_unavailable");
  expect(JSON.stringify(pendingBootstrap)).not.toContain(pendingToken);

  // A repeated submit makes no new hold and reports the same unavailable use.
  const repeated = await submitValid(opened.cookie);
  expect(repeated.response.status).toBe(200);
  expect(repeated.body).toEqual({ status: "use_unavailable", offer_url: OFFER_URL });

  // Re-opening the use link also shows 01b without a hold.
  const reopened = await openUseLink(service.url, code);
  expect(reopened.response.status).toBe(200);
  expect(extractBootstrap(reopened.html).screen).toBe("use_unavailable");
  expect(reopened.html).not.toContain(code);
  expect(reopened.html).not.toContain("hb_use");
  expect(standin.calls).toHaveLength(1);
}

describe("SD-HB-04 definite non-allowed hold outcomes", () => {
  test("200 denied shows 01b-use-unavailable with no job", async () => {
    await expectUseUnavailable(DENIED_CODE);
  });

  test("403 invalid secret shows 01b-use-unavailable with no retry", async () => {
    await expectUseUnavailable(INVALID_CODE);
  });

  test("403 unknown operation shows 01b-use-unavailable with no retry", async () => {
    await expectUseUnavailable(UNKNOWN_OPERATION_CODE);
  });

  test("another 4xx such as 404 is also a definite refusal", async () => {
    standin.pushFault({
      kind: "status",
      status: 404,
      body: { code: "not_found", message: "not found" },
    });
    await expectUseUnavailable(OTHER_4XX_CODE);
  });
});

describe("SD-HB-04 unknown hold outcomes", () => {
  test("timeout and 5xx stay on checking, retry the same key and body, and make no new hold", async () => {
    const opened = await openUseLink(service.url, UNKNOWN_FLOW_CODE);
    expect(extractBootstrap(opened.html).screen).toBe("upload");
    standin.pushFault({ kind: "hang" });
    standin.pushFault({ kind: "status", status: 503 });

    const submitted = await submitValid(opened.cookie);
    expect(submitted.response.status).toBe(201);
    expect(submitted.body.status).toBe("checking");
    const pendingToken: string = submitted.body.pending_token;

    await waitFor(() => (standin.calls.length >= 1 ? true : undefined));
    expect(standin.calls).toHaveLength(1);

    // While the outcome is unknown: refresh, reopen, and resubmit all show
    // checking for the same submission and add no hold.
    const pendingBootstrap = await pageWithCookie(opened.cookie);
    expect(pendingBootstrap.screen).toBe("checking");
    expect(pendingBootstrap.pendingToken).toBe(pendingToken);
    const pendingPath = await pageWithCookie(
      opened.cookie,
      `/?pending=${encodeURIComponent(pendingToken)}`,
    );
    expect(pendingPath.screen).toBe("checking");
    expect(pendingPath.pendingToken).toBe(pendingToken);

    const reopened = await fetch(`${service.url}/?hb_use=${UNKNOWN_FLOW_CODE}`, {
      headers: { cookie: opened.cookie },
    });
    expect(reopened.status).toBe(200);
    const reopenedBootstrap = extractBootstrap(await reopened.text());
    expect(reopenedBootstrap.screen).toBe("checking");
    expect(reopenedBootstrap.pendingToken).toBe(pendingToken);

    const resubmitted = await submitValid(opened.cookie);
    expect(resubmitted.response.status).toBe(200);
    expect(resubmitted.body.status).toBe("checking");
    expect(resubmitted.body.pending_token).toBe(pendingToken);
    expect(standin.calls).toHaveLength(1);

    const status = await fetch(
      `${service.url}/v1/status?pending_token=${encodeURIComponent(pendingToken)}`,
    );
    expect(status.status).toBe(200);
    expect(await status.json()).toEqual({ state: "checking" });

    // Server-side retries continue without the page and reach an allowed answer.
    const queued = await waitFor(async () => {
      const bootstrap = await pageWithCookie(opened.cookie);
      return bootstrap.screen === "queued" ? bootstrap : undefined;
    }, 8000);
    expect(queued.jobToken).toBeDefined();
    expect(queued.preview).toEqual(submitted.body.preview);
    expect(standin.calls).toHaveLength(3);
    const bodies = standin.calls.map((call) => call.body);
    expect(new Set(bodies).size).toBe(1);
    for (const call of standin.calls) {
      expect(call.path).toBe("/v1/usage/hold");
      expect(call.authorization).toBe(`Bearer ${API_TOKEN}`);
    }
    const sent = JSON.parse(bodies[0] ?? "{}") as Record<string, unknown>;
    expect(sent["access_secret"]).toBe(UNKNOWN_FLOW_CODE);
    expect(sent["ttl_seconds"]).toBe(1800);
    expect(sent["units"]).toBe(1);
    expect(sent["operation"]).toBe("sd_use");

    const done = await fetch(
      `${service.url}/v1/status?pending_token=${encodeURIComponent(pendingToken)}`,
    );
    expect(done.status).toBe(404);
    const jobStatus = await fetch(
      `${service.url}/v1/status?job_token=${encodeURIComponent(String(queued.jobToken))}`,
    );
    expect(jobStatus.status).toBe(200);
    expect(await jobStatus.json()).toEqual({ state: "queued" });
  });
});
