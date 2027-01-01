// SD-HB-03 integration: no hold before every input check passes, and the job
// keeps the hold_id and the hold idempotency key only after an allowed answer.
import { beforeAll, describe, expect, test } from "bun:test";
import { extractBootstrap, fixtureBytes, submissionBody } from "./intake-helpers.js";
import { FAKE_DETECTOR, loadBuiltModules, testConfig, waitFor } from "../support/built-app.js";

let modules: Awaited<ReturnType<typeof loadBuiltModules>>;

beforeAll(async () => {
  modules = await loadBuiltModules();
}, 240_000);

describe("SD-HB-03 hold only after inputs pass", () => {
  test("failed input sends no hold; allowed hold links hold_id and idempotency key to the queued job", async () => {
    const { buildApp, MemoryStore, UsageClient } = modules;
    const bodies: string[] = [];
    const authorizations: string[] = [];
    let releaseHold: ((response: Response) => void) | undefined;
    const holdGate = new Promise<Response>((resolve) => {
      releaseHold = resolve;
    });
    const usage = new UsageClient({
      fetch: (async (_input, init) => {
        bodies.push(String(init?.body ?? ""));
        authorizations.push(String((init?.headers as Record<string, string>).authorization));
        return await holdGate;
      }) as typeof fetch,
      timeoutMs: 60_000,
      retryBaseMs: 10,
      retryMaxMs: 10,
      sleep: async () => {},
      random: () => 0,
    });

    let now = 1_700_000_000_000;
    const store = new MemoryStore(() => now);
    const app = buildApp(
      testConfig({
        usageApiBaseUrl: "https://usage.example.test",
        usageApiKey: "usage-api-key-77",
        operation: "sd_use",
      }),
      { store, usage, detector: FAKE_DETECTOR, now: () => now },
    );

    const code = "allowed-code-hb03";
    const opened = await app.inject({ method: "GET", url: `/?hb_use=${code}` });
    expect(opened.statusCode).toBe(200);
    const cookie = (opened.headers["set-cookie"] ?? "").toString().split(";")[0] ?? "";

    // Zero photos fails the first input check: no hold, no pending, no job.
    const rejected = await app.inject({
      method: "POST",
      url: "/v1/submissions",
      headers: { cookie, "content-type": "application/json" },
      payload: JSON.stringify(
        submissionBody([], { layout: "High-Fashion Gloss", style: "K-Pop Star for a Day" }),
      ),
    });
    expect(rejected.statusCode).toBe(400);
    expect(rejected.json().status).toBe("rejected");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(bodies).toHaveLength(0);
    expect(store.activeJobForCode(code)).toBeUndefined();

    const sally = await fixtureBytes("sally-ride.jpg");
    const submitted = await app.inject({
      method: "POST",
      url: "/v1/submissions",
      headers: { cookie, "content-type": "application/json" },
      payload: JSON.stringify(
        submissionBody([sally], {
          layout: "High-Fashion Gloss",
          style: "K-Pop Star for a Day",
          name: "Mia",
        }),
      ),
    });
    expect(submitted.statusCode).toBe(201);
    const pendingToken: string = submitted.json().pending_token;
    await waitFor(() => (bodies.length === 1 ? true : undefined), 5000, "hold request");
    expect(store.activeJobForCode(code)).toBeUndefined();
    expect(store.pendingByToken(pendingToken)?.state).toBe("checking");

    expect(bodies).toHaveLength(1);
    const sent = JSON.parse(bodies[0] ?? "{}") as Record<string, unknown>;
    expect(sent).toEqual({
      access_secret: code,
      operation: "sd_use",
      units: 1,
      ttl_seconds: 1800,
      idempotency_key: sent["idempotency_key"],
    });
    expect(typeof sent["idempotency_key"]).toBe("string");
    expect(String(sent["idempotency_key"]).length).toBeGreaterThanOrEqual(16);
    expect(authorizations[0]).toBe("Bearer usage-api-key-77");

    releaseHold?.(
      Response.json({
        decision: "allowed",
        hold_id: "hold-xyz-123",
        units_held: 1,
        remaining: 4,
        expires_at: "2027-01-01T00:00:00.000Z",
      }),
    );
    const job = await waitFor(
      () => store.activeJobForCode(code),
      5000,
      "queued job",
    );
    expect(job.holdId).toBe("hold-xyz-123");
    expect(job.holdIdempotencyKey).toBe(String(sent["idempotency_key"]));
    expect(job.state).toBe("queued");
    expect(job.queuedAt).toBe(now);
    expect(job.deadlineAt).toBe(now + 20 * 60 * 1000);
    expect(job.preview).toEqual({
      name: "Mia",
      storyline: "",
      style: "K-Pop Star for a Day",
      layout: "High-Fashion Gloss",
    });

    // The pending token is no longer valid after queueing; the job token is.
    const pendingStatus = await app.inject({
      method: "GET",
      url: `/v1/status?pending_token=${pendingToken}`,
    });
    expect(pendingStatus.statusCode).toBe(404);
    const page = await app.inject({ method: "GET", url: "/", headers: { cookie } });
    expect(page.statusCode).toBe(200);
    const bootstrap = extractBootstrap(page.body);
    expect(bootstrap.screen).toBe("queued");
    expect(bootstrap.jobToken).toBe(job.token);
    expect(page.body).not.toContain("hold-xyz-123");
    expect(page.body).not.toContain(code);
    now += 1;
    await app.close();
  });
});
