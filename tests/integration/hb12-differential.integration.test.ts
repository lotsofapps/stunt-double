// SD-HB-12 differential: send the same hold/settle/release scenario to the
// Hummingbird Usage API stand-in and the real Usage API, then compare outcomes.
// Credentials come from environment variables and are never printed or logged.
import { randomUUID } from "node:crypto";
import { describe, expect, test } from "bun:test";
import { startUsageStandIn, type StandIn } from "../support/hummingbird-standin.js";

const REQUIRED_ENV = [
  "SD_HB12_USAGE_API_BASE_URL",
  "SD_HB12_API_TOKEN",
  "SD_HB12_OPERATION",
  "SD_HB12_ALLOWED_ACCESS_SECRET",
  "SD_HB12_DENIED_ACCESS_SECRET",
] as const;

type RequiredName = (typeof REQUIRED_ENV)[number];

function requiredEnv(name: RequiredName): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") {
    throw new Error(`missing required environment variable: ${name}`);
  }
  return value;
}

interface Target {
  label: string;
  baseUrl: string;
  apiToken: string;
}

interface ApiReply {
  status: number;
  raw: string;
  body: unknown;
}

interface Step extends ApiReply {
  name: string;
}

interface ScenarioIds {
  holdSettle: string;
  holdRelease: string;
  holdExpireSettle: string;
  holdExpireRelease: string;
  holdDenied: string;
  holdInvalidSecret: string;
  settleOpen: string;
  settleClosed: string;
  settleExpired: string;
  releaseOpen: string;
  releaseClosed: string;
  releaseExpired: string;
  invalidSecret: string;
}

interface ScenarioInput {
  operation: string;
  allowedSecret: string;
  deniedSecret: string;
  ids: ScenarioIds;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function post(
  target: Target,
  path: string,
  body: Record<string, unknown>,
): Promise<ApiReply> {
  const response = await fetch(`${target.baseUrl.replace(/\/+$/, "")}${path}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${target.apiToken}`,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const raw = await response.text();
  let parsed: unknown = raw;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    // Keep the raw text; normalization reports malformed JSON clearly.
  }
  return { status: response.status, raw, body: parsed };
}

if (REQUIRED_ENV.some((name) => !process.env[name]?.trim())) {
  const missing = REQUIRED_ENV.filter((name) => !process.env[name]?.trim());
  describe("SD-HB-12 Hummingbird stand-in differential", () => {
    test("fails clearly until staging values are supplied", () => {
      throw new Error(
        `SD-HB-12 differential check is blocked. Missing environment variable(s): ${missing.join(", ")}. ` +
          "Set the real Usage API base URL, API token, operation, allowed access secret " +
          "(at least 2 units remaining) and denied access secret (0 units remaining), then rerun. " +
          "The stand-in is never substituted for the real API.",
      );
    });
  });
} else {
  const realBaseUrl = requiredEnv("SD_HB12_USAGE_API_BASE_URL");
  const apiToken = requiredEnv("SD_HB12_API_TOKEN");
  const operation = requiredEnv("SD_HB12_OPERATION");
  const allowedSecret = requiredEnv("SD_HB12_ALLOWED_ACCESS_SECRET");
  const deniedSecret = requiredEnv("SD_HB12_DENIED_ACCESS_SECRET");

  const ids: ScenarioIds = {
    holdSettle: randomUUID(),
    holdRelease: randomUUID(),
    holdExpireSettle: randomUUID(),
    holdExpireRelease: randomUUID(),
    holdDenied: randomUUID(),
    holdInvalidSecret: randomUUID(),
    settleOpen: randomUUID(),
    settleClosed: randomUUID(),
    settleExpired: randomUUID(),
    releaseOpen: randomUUID(),
    releaseClosed: randomUUID(),
    releaseExpired: randomUUID(),
    invalidSecret: `sd-hb12-not-a-real-secret-${randomUUID()}`,
  };

  const real: Target = {
    label: "real",
    baseUrl: realBaseUrl,
    apiToken,
  };

  let standin: StandIn;
  let standinTarget: Target;

  async function runAll(
    target: Target,
    input: ScenarioInput,
  ): Promise<{ steps: Map<string, Step>; order: string[] }> {
    const steps = new Map<string, Step>();
    const order: string[] = [];
    async function send(
      name: string,
      path: string,
      body: Record<string, unknown>,
    ): Promise<ApiReply> {
      const reply = await post(target, path, body);
      const step: Step = { name, ...reply };
      steps.set(name, step);
      order.push(name);
      return reply;
    }
    const step = async (
      name: string,
      path: string,
      body: Record<string, unknown>,
    ): Promise<void> => {
      await send(name, path, body);
    };

    await step(
      "hold-allowed",
      "/v1/usage/hold",
      {
        access_secret: input.allowedSecret,
        operation: input.operation,
        units: 1,
        ttl_seconds: 1800,
        idempotency_key: input.ids.holdSettle,
      },
    );
    await step(
      "hold-allowed-replay",
      "/v1/usage/hold",
      {
        access_secret: input.allowedSecret,
        operation: input.operation,
        units: 1,
        ttl_seconds: 1800,
        idempotency_key: input.ids.holdSettle,
      },
    );
    await step(
      "hold-denied",
      "/v1/usage/hold",
      {
        access_secret: input.deniedSecret,
        operation: input.operation,
        units: 1,
        ttl_seconds: 1800,
        idempotency_key: input.ids.holdDenied,
      },
    );
    await step(
      "hold-invalid-secret",
      "/v1/usage/hold",
      {
        access_secret: input.ids.invalidSecret,
        operation: input.operation,
        units: 1,
        ttl_seconds: 1800,
        idempotency_key: input.ids.holdInvalidSecret,
      },
    );

    const holdSettleId = holdIdFrom(steps.get("hold-allowed"));
    await step(
      "settle-open",
      "/v1/usage/settle",
      {
        hold_id: holdSettleId,
        actual_units: 1,
        idempotency_key: input.ids.settleOpen,
      },
    );
    await step(
      "settle-open-replay",
      "/v1/usage/settle",
      {
        hold_id: holdSettleId,
        actual_units: 1,
        idempotency_key: input.ids.settleOpen,
      },
    );
    await step(
      "settle-closed",
      "/v1/usage/settle",
      {
        hold_id: holdSettleId,
        actual_units: 1,
        idempotency_key: input.ids.settleClosed,
      },
    );

    await step(
      "hold-open-release",
      "/v1/usage/hold",
      {
        access_secret: input.allowedSecret,
        operation: input.operation,
        units: 1,
        ttl_seconds: 1800,
        idempotency_key: input.ids.holdRelease,
      },
    );
    const holdReleaseId = holdIdFrom(steps.get("hold-open-release"));
    await step(
      "release-open",
      "/v1/usage/release",
      {
        hold_id: holdReleaseId,
        idempotency_key: input.ids.releaseOpen,
      },
    );
    await step(
      "release-open-replay",
      "/v1/usage/release",
      {
        hold_id: holdReleaseId,
        idempotency_key: input.ids.releaseOpen,
      },
    );
    await step(
      "release-closed",
      "/v1/usage/release",
      {
        hold_id: holdReleaseId,
        idempotency_key: input.ids.releaseClosed,
      },
    );

    await step(
      "hold-expired-settle",
      "/v1/usage/hold",
      {
        access_secret: input.allowedSecret,
        operation: input.operation,
        units: 1,
        ttl_seconds: 1,
        idempotency_key: input.ids.holdExpireSettle,
      },
    );
    const holdExpireSettleId = holdIdFrom(steps.get("hold-expired-settle"));
    await sleep(1500);
    await step(
      "settle-expired",
      "/v1/usage/settle",
      {
        hold_id: holdExpireSettleId,
        actual_units: 1,
        idempotency_key: input.ids.settleExpired,
      },
    );

    await step(
      "hold-expired-release",
      "/v1/usage/hold",
      {
        access_secret: input.allowedSecret,
        operation: input.operation,
        units: 1,
        ttl_seconds: 1,
        idempotency_key: input.ids.holdExpireRelease,
      },
    );
    const holdExpireReleaseId = holdIdFrom(steps.get("hold-expired-release"));
    await sleep(1500);
    await step(
      "release-expired",
      "/v1/usage/release",
      {
        hold_id: holdExpireReleaseId,
        idempotency_key: input.ids.releaseExpired,
      },
    );

    return { steps, order };
  }

  function holdIdFrom(step: Step | undefined): string {
    if (step === undefined || typeof step.body !== "object" || step.body === null) {
      throw new Error("expected a hold response before continuing");
    }
    const record = step.body as Record<string, unknown>;
    if (record["decision"] !== "allowed" || typeof record["hold_id"] !== "string") {
      throw new Error(
        `expected an allowed hold before continuing; got status ${step.status}`,
      );
    }
    return record["hold_id"];
  }

  function recordOf(body: unknown): Record<string, unknown> {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return {};
    }
    return body as Record<string, unknown>;
  }

  function baselineRemaining(steps: Map<string, Step>): number {
    const body = recordOf(steps.get("hold-allowed")?.body);
    if (typeof body["remaining"] !== "number") {
      throw new Error("hold-allowed response did not include numeric remaining");
    }
    return body["remaining"];
  }

  function normalize(
    steps: Map<string, Step>,
    order: string[],
    baseline: number,
  ): Map<string, { status: number; body: unknown; hasRequestId: boolean }> {
    const holdTokens = new Map<string, string>();
    const normalized = new Map<
      string,
      { status: number; body: unknown; hasRequestId: boolean }
    >();
    for (const name of order) {
      const step = steps.get(name);
      if (step === undefined) continue;
      const source = recordOf(step.body);
      const out: Record<string, unknown> = {};
      let hasRequestId = false;
      for (const [key, value] of Object.entries(source)) {
        if (key === "request_id") {
          hasRequestId = typeof value === "string" && value.length > 0;
          continue;
        }
        if (key === "hold_id" && typeof value === "string") {
          let token = holdTokens.get(value);
          if (token === undefined) {
            token = `<hold:${holdTokens.size + 1}>`;
            holdTokens.set(value, token);
          }
          out[key] = token;
          continue;
        }
        if (key === "expires_at" && typeof value === "string") {
          out[key] = Number.isFinite(Date.parse(value))
            ? "<expires_at>"
            : "<invalid_expires_at>";
          continue;
        }
        if (key === "remaining" && typeof value === "number") {
          out[key] =
            source["decision"] === "denied"
              ? { deniedRemaining: value }
              : { remainingDelta: value - baseline };
          continue;
        }
        out[key] = value;
      }
      normalized.set(name, {
        status: step.status,
        body: Array.isArray(step.body) ? step.body : out,
        hasRequestId,
      });
    }
    return normalized;
  }

  function assertOutcomes(label: string, steps: Map<string, Step>): void {
    const status = (name: string): number => {
      const step = steps.get(name);
      if (step === undefined) throw new Error(`${label}: missing step ${name}`);
      return step.status;
    };
    const body = (name: string): Record<string, unknown> => {
      const step = steps.get(name);
      if (step === undefined) throw new Error(`${label}: missing step ${name}`);
      return recordOf(step.body);
    };
    const raw = (name: string): string => {
      const step = steps.get(name);
      if (step === undefined) throw new Error(`${label}: missing step ${name}`);
      return step.raw;
    };

    expect(status("hold-allowed"), `${label} hold allowed status`).toBe(200);
    expect(body("hold-allowed")["decision"], `${label} hold allowed decision`).toBe(
      "allowed",
    );
    expect(typeof body("hold-allowed")["hold_id"], `${label} hold id`).toBe("string");
    expect(body("hold-allowed")["units_held"], `${label} units held`).toBe(1);
    expect(typeof body("hold-allowed")["expires_at"], `${label} expires at`).toBe(
      "string",
    );
    expect(Number.isFinite(Date.parse(String(body("hold-allowed")["expires_at"])))).toBe(
      true,
    );

    expect(status("hold-allowed-replay"), `${label} replay status`).toBe(200);
    expect(raw("hold-allowed-replay"), `${label} hold replay is saved answer`).toBe(
      raw("hold-allowed"),
    );

    expect(status("hold-denied"), `${label} hold denied status`).toBe(200);
    expect(body("hold-denied")["decision"], `${label} hold denied decision`).toBe(
      "denied",
    );
    expect(body("hold-denied")["hold_id"], `${label} denied hold id`).toBeNull();
    expect(body("hold-denied")["units_held"], `${label} denied units held`).toBe(0);
    expect(body("hold-denied")["expires_at"], `${label} denied expires at`).toBeNull();
    expect(body("hold-denied")["remaining"], `${label} denied remaining`).toBe(0);

    expect(status("hold-invalid-secret"), `${label} invalid secret status`).toBe(403);
    expect(body("hold-invalid-secret")["code"], `${label} invalid secret code`).toBe(
      "forbidden",
    );
    expect(
      body("hold-invalid-secret")["message"],
      `${label} invalid secret message`,
    ).toBe("invalid access secret");

    expect(status("settle-open"), `${label} settle open status`).toBe(200);
    expect(body("settle-open")["settled"], `${label} settle open settled`).toBe(1);
    expect(body("settle-open")["units_returned"], `${label} settle open returned`).toBe(
      0,
    );
    expect(status("settle-open-replay"), `${label} settle replay status`).toBe(200);
    expect(raw("settle-open-replay"), `${label} settle replay is saved answer`).toBe(
      raw("settle-open"),
    );

    expect(status("settle-closed"), `${label} settle closed status`).toBe(409);
    expect(body("settle-closed")["code"], `${label} settle closed code`).toBe(
      "conflict",
    );
    expect(body("settle-closed")["message"], `${label} settle closed message`).toBe(
      "hold is not open",
    );

    expect(status("hold-open-release"), `${label} hold release status`).toBe(200);
    expect(body("hold-open-release")["decision"], `${label} hold release decision`).toBe(
      "allowed",
    );
    expect(status("release-open"), `${label} release open status`).toBe(200);
    expect(body("release-open")["released"], `${label} release open returned flag`).toBe(
      true,
    );
    expect(status("release-open-replay"), `${label} release replay status`).toBe(200);
    expect(raw("release-open-replay"), `${label} release replay is saved answer`).toBe(
      raw("release-open"),
    );
    expect(status("release-closed"), `${label} release closed status`).toBe(409);
    expect(body("release-closed")["code"], `${label} release closed code`).toBe(
      "conflict",
    );
    expect(body("release-closed")["message"], `${label} release closed message`).toBe(
      "hold is not open",
    );

    expect(status("hold-expired-settle"), `${label} hold expiry settle status`).toBe(
      200,
    );
    expect(status("settle-expired"), `${label} settle expired status`).toBe(409);
    expect(body("settle-expired")["code"], `${label} settle expired code`).toBe(
      "conflict",
    );
    expect(body("settle-expired")["message"], `${label} settle expired message`).toBe(
      "hold has expired",
    );
    expect(status("hold-expired-release"), `${label} hold expiry release status`).toBe(
      200,
    );
    expect(status("release-expired"), `${label} release expired status`).toBe(409);
    expect(body("release-expired")["code"], `${label} release expired code`).toBe(
      "conflict",
    );
    expect(body("release-expired")["message"], `${label} release expired message`).toBe(
      "hold has expired",
    );

    const settleRemaining = body("hold-allowed")["remaining"];
    expect(body("settle-open")["remaining"], `${label} settle remaining`).toBe(
      settleRemaining,
    );
    expect(body("hold-open-release")["remaining"], `${label} release hold remaining`).toBe(
      Number(settleRemaining) - 1,
    );
    expect(body("release-open")["remaining"], `${label} release returned remaining`).toBe(
      settleRemaining,
    );
    expect(body("hold-expired-settle")["remaining"], `${label} expiry hold remaining`).toBe(
      Number(settleRemaining) - 1,
    );
    expect(body("hold-expired-release")["remaining"], `${label} expiry release hold remaining`).toBe(
      Number(settleRemaining) - 1,
    );

    const ids = [
      body("hold-allowed")["hold_id"],
      body("hold-open-release")["hold_id"],
      body("hold-expired-settle")["hold_id"],
      body("hold-expired-release")["hold_id"],
    ];
    expect(new Set(ids).size, `${label} each new hold has a new id`).toBe(4);
  }

  describe("SD-HB-12 Hummingbird stand-in differential", () => {
    let realSteps: Map<string, Step> = new Map();
    let realOrder: string[] = [];
    let standinSteps: Map<string, Step> = new Map();
    let standinOrder: string[] = [];

    test("runs the same scenario against the real Usage API and the stand-in", async () => {
      standin = startUsageStandIn({
        apiToken,
        entitlements: [
          { accessSecret: allowedSecret, quota: 2, operation },
          { accessSecret: deniedSecret, quota: 0, operation },
        ],
      });
      standinTarget = {
        label: "stand-in",
        baseUrl: standin.url,
        apiToken,
      };
      try {
        const input: ScenarioInput = {
          operation,
          allowedSecret,
          deniedSecret,
          ids,
        };
        const realRun = await runAll(real, input);
        realSteps = realRun.steps;
        realOrder = realRun.order;
        const standinRun = await runAll(standinTarget, input);
        standinSteps = standinRun.steps;
        standinOrder = standinRun.order;
      } finally {
        await standin.stop();
      }

      assertOutcomes("real", realSteps);
      assertOutcomes("stand-in", standinSteps);

      expect(standinOrder).toEqual(realOrder);
      const realBaseline = baselineRemaining(realSteps);
      const standinBaseline = baselineRemaining(standinSteps);
      const realNormalized = normalize(realSteps, realOrder, realBaseline);
      const standinNormalized = normalize(standinSteps, standinOrder, standinBaseline);
      for (const name of realOrder) {
        expect(
          standinNormalized.get(name),
          `deterministic outcome for ${name}`,
        ).toEqual(realNormalized.get(name));
      }

      for (const [label, steps] of [
        ["real", realSteps],
        ["stand-in", standinSteps],
      ] as const) {
        for (const [name, step] of steps) {
          const record = recordOf(step.body);
          const expectsRequestId = step.status >= 400;
          if (expectsRequestId) {
            expect(
              typeof record["request_id"],
              `${label} ${name} has request_id`,
            ).toBe("string");
            expect(
              String(record["request_id"]).length,
              `${label} ${name} request_id non-empty`,
            ).toBeGreaterThan(0);
          } else {
            expect(
              "request_id" in record,
              `${label} ${name} has no request_id`,
            ).toBe(false);
          }
        }
      }
    }, 60_000);
  });
}
