import { describe, expect, test } from "bun:test";
import {
  HOLD_TTL_SECONDS,
  UsageClient,
  holdBody,
  type HoldInput,
  type UsageClientOptions,
} from "../src/usage.js";
import { JOB_DEADLINE_MS, MemoryStore } from "../src/store.js";

const INPUT: HoldInput = {
  baseUrl: "https://usage.example.test",
  apiToken: "api-token-secret-123",
  accessSecret: "access-secret-code-456",
  operation: "sd_use",
  units: 1,
  idempotencyKey: "idem-key-789",
};

const ALLOWED = {
  decision: "allowed",
  hold_id: "hold-id-abc",
  units_held: 1,
  remaining: 4,
  expires_at: "2027-01-01T00:00:00.000Z",
};

interface FakeCall {
  url: string;
  init: RequestInit;
  body: string;
}

function scriptedFetch(
  script: Array<Response | Error | "hang">,
  calls: FakeCall[],
): typeof fetch {
  let index = 0;
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const entry = script[Math.min(index, script.length - 1)];
    index += 1;
    calls.push({ url: String(input), init: init ?? {}, body: String(init?.body ?? "") });
    if (entry === "hang") {
      return await new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      });
    }
    if (entry instanceof Error) throw entry;
    return (entry as Response).clone();
  }) as typeof fetch;
}

function clientOptions(
  fetchImpl: typeof fetch,
  overrides: Partial<UsageClientOptions> = {},
): UsageClientOptions {
  const sleeps: number[] = [];
  return {
    fetch: fetchImpl,
    timeoutMs: 2000,
    retryBaseMs: 100,
    retryMaxMs: 250,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    random: () => 0,
    ...overrides,
  };
}

describe("SD-HB-07 hold shape and timing", () => {
  test("the hold body is exactly the v1 shape with ttl_seconds 1800", () => {
    expect(HOLD_TTL_SECONDS).toBe(1800);
    const body = holdBody(INPUT);
    expect(body).toEqual({
      access_secret: "access-secret-code-456",
      operation: "sd_use",
      units: 1,
      ttl_seconds: 1800,
      idempotency_key: "idem-key-789",
    });
    expect(Object.keys(body).sort()).toEqual([
      "access_secret",
      "idempotency_key",
      "operation",
      "ttl_seconds",
      "units",
    ]);

    // A caller cannot set another TTL: extra fields are ignored and 1800 is fixed.
    const withExtra = holdBody({ ...INPUT, ttl_seconds: 300, ttlSeconds: 60 } as HoldInput);
    expect(withExtra.ttl_seconds).toBe(1800);
  });

  test("attemptHold posts with Bearer auth and parses allowed, denied, and 4xx", async () => {
    const calls: FakeCall[] = [];
    const fetchImpl = scriptedFetch(
      [
        Response.json(ALLOWED),
        Response.json({ decision: "denied", hold_id: null, units_held: 0, remaining: 0, expires_at: null }),
        Response.json({ code: "forbidden", message: "invalid access secret" }, { status: 403 }),
      ],
      calls,
    );
    const client = new UsageClient(clientOptions(fetchImpl));

    const allowed = await client.attemptHold({ ...INPUT, baseUrl: "https://usage.example.test/" });
    expect(allowed).toEqual({
      kind: "definite",
      answer: {
        kind: "allowed",
        holdId: "hold-id-abc",
        unitsHeld: 1,
        remaining: 4,
        expiresAt: "2027-01-01T00:00:00.000Z",
      },
    });
    expect(calls[0]?.url).toBe("https://usage.example.test/v1/usage/hold");
    expect(calls[0]?.init.method).toBe("POST");
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer api-token-secret-123");
    expect(headers["content-type"]).toBe("application/json");
    expect(headers.accept).toBe("application/json");
    expect(JSON.parse(calls[0]?.body ?? "")).toEqual(holdBody(INPUT));

    const denied = await client.attemptHold(INPUT);
    expect(denied).toEqual({
      kind: "definite",
      answer: { kind: "refused", reason: "denied", status: 200 },
    });

    const forbidden = await client.attemptHold(INPUT);
    expect(forbidden).toEqual({
      kind: "definite",
      answer: {
        kind: "refused",
        reason: "http",
        status: 403,
        code: "forbidden",
        message: "invalid access secret",
      },
    });
  });

  test("timeout, transport error, 5xx and malformed 200 are unknown and retried with the same body", async () => {
    const calls: FakeCall[] = [];
    const fetchImpl = scriptedFetch(
      [
        "hang",
        new TypeError("connection reset"),
        new Response("oops", { status: 503 }),
        Response.json({ unexpected: true }),
        Response.json(ALLOWED),
      ],
      calls,
    );
    const logs: string[] = [];
    const client = new UsageClient(
      clientOptions(fetchImpl, {
        timeoutMs: 20,
        log: (line) => logs.push(line),
      }),
    );

    const answer = await client.holdToDefinite(INPUT);
    expect(answer.kind).toBe("allowed");
    expect(calls).toHaveLength(5);
    const firstBody = calls[0]?.body;
    for (const call of calls) {
      expect(call.url).toBe("https://usage.example.test/v1/usage/hold");
      expect(call.body).toBe(firstBody ?? "");
    }
    const parsed = JSON.parse(firstBody ?? "") as Record<string, unknown>;
    expect(parsed["ttl_seconds"]).toBe(1800);
    expect(parsed["idempotency_key"]).toBe("idem-key-789");

    expect(logs).toEqual([
      "usage hold attempt 1 unknown (timeout); retrying in 100ms",
      "usage hold attempt 2 unknown (transport); retrying in 200ms",
      "usage hold attempt 3 unknown (server status=503); retrying in 250ms",
      "usage hold attempt 4 unknown (malformed status=200); retrying in 250ms",
    ]);
  });

  test("pacing is controllable and keeps retrying with no hold retry limit", async () => {
    const calls: FakeCall[] = [];
    const script: Response[] = [];
    for (let i = 0; i < 30; i += 1) {
      script.push(new Response("unavailable", { status: 503 }));
    }
    script.push(Response.json(ALLOWED));
    const sleeps: number[] = [];
    const client = new UsageClient({
      fetch: scriptedFetch(script, calls),
      timeoutMs: 100,
      retryBaseMs: 10,
      retryMaxMs: 40,
      random: () => 0.5,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });

    const answer = await client.holdToDefinite(INPUT);
    expect(answer.kind).toBe("allowed");
    expect(calls).toHaveLength(31);
    expect(sleeps).toHaveLength(30);
    // 10, 20, 40 capped, each plus floor(0.5 * min(250, base * 0.25)).
    expect(sleeps.slice(0, 4)).toEqual([11, 22, 45, 45]);
    for (const call of calls) expect(call.body).toBe(calls[0]?.body ?? "");
  });

  test("a definite refusal stops immediately and logs contain no secrets or codes", async () => {
    const calls: FakeCall[] = [];
    const logs: string[] = [];
    const fetchImpl = scriptedFetch(
      [new Response("unavailable", { status: 500 }), Response.json(ALLOWED)],
      calls,
    );
    const client = new UsageClient(clientOptions(fetchImpl, { log: (line) => logs.push(line) }));
    const answer = await client.holdToDefinite(INPUT);
    expect(answer.kind).toBe("allowed");
    expect(calls).toHaveLength(2);
    const joined = logs.join("\n");
    expect(joined).not.toContain(INPUT.apiToken);
    expect(joined).not.toContain(INPUT.accessSecret);
    expect(joined).not.toContain(INPUT.idempotencyKey);
    expect(joined).not.toContain("hold-id-abc");
    expect(joined).not.toContain("Bearer");

    const refusedCalls: FakeCall[] = [];
    const refused = new UsageClient(
      clientOptions(scriptedFetch([Response.json({ code: "forbidden" }, { status: 403 })], refusedCalls)),
    );
    const result = await refused.holdToDefinite(INPUT);
    expect(result).toMatchObject({ kind: "refused", reason: "http", status: 403 });
    expect(refusedCalls).toHaveLength(1);
  });

  test("settle and release send their v1 request shapes without a hold body", async () => {
    const calls: FakeCall[] = [];
    const client = new UsageClient(
      clientOptions(
        scriptedFetch(
          [
            Response.json({ settled: 1, units_returned: 0, remaining: 3 }),
            Response.json({ released: true, remaining: 3 }),
          ],
          calls,
        ),
      ),
    );
    await client.settle({
      baseUrl: "https://usage.example.test",
      apiToken: INPUT.apiToken,
      holdId: "hold-1",
      actualUnits: 1,
      idempotencyKey: "settle-key",
    });
    await client.release({
      baseUrl: "https://usage.example.test",
      apiToken: INPUT.apiToken,
      holdId: "hold-1",
      idempotencyKey: "release-key",
    });
    expect(calls[0]?.url).toBe("https://usage.example.test/v1/usage/settle");
    expect(JSON.parse(calls[0]?.body ?? "")).toEqual({
      hold_id: "hold-1",
      actual_units: 1,
      idempotency_key: "settle-key",
    });
    expect(calls[1]?.url).toBe("https://usage.example.test/v1/usage/release");
    expect(JSON.parse(calls[1]?.body ?? "")).toEqual({
      hold_id: "hold-1",
      idempotency_key: "release-key",
    });
  });
});

describe("SD-HB-07 job deadline", () => {
  test("queuedAt is set when the job queues and deadlineAt is 20 minutes later", () => {
    let now = 1_700_000_000_000;
    const store = new MemoryStore(() => now);
    expect(JOB_DEADLINE_MS).toBe(20 * 60 * 1000);

    const session = store.createSession("code-deadline");
    const pending = store.createPending(
      session,
      { name: "Mia", storyline: "", style: "K-Pop Star for a Day", layout: "High-Fashion Gloss" },
      "hold-idem-key",
    );
    const job = store.createJobFromPending(pending, "hold-123");
    expect(job).toBeDefined();
    if (job === undefined) return;
    expect(job.state).toBe("queued");
    expect(job.holdId).toBe("hold-123");
    expect(job.holdIdempotencyKey).toBe("hold-idem-key");
    expect(job.createdAt).toBe(now);
    expect(job.queuedAt).toBe(now);
    expect(job.deadlineAt).toBe(now + 20 * 60 * 1000);

    const deadline = job.deadlineAt;
    now += JOB_DEADLINE_MS - 1;
    expect(job.deadlineAt).toBe(deadline);
    expect(now).toBeLessThan(job.deadlineAt);
    now += 1;
    expect(now).toBe(job.deadlineAt);
    expect(store.jobByToken(job.token)).toBe(job);
  });
});
