// SD-HB-10 integration: run the built service over HTTP the way Hummingbird's
// platform caller sends POST /v1/availability, and check its answers.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  ensureBuilt,
  startService,
  type RunningService,
  type ServiceEnv,
} from "./helpers.js";

const SECRET = "sd-int-service-secret-9f3a";
const OPERATION = "sd_render";
const SERVICE_ENV: ServiceEnv = {
  HUMMINGBIRD_SERVICE_SECRET: SECRET,
  STUNT_DOUBLE_OPERATION: OPERATION,
};

interface AvailabilityCall {
  mode?: string | undefined;
  params?: Record<string, unknown> | undefined;
  productRef?: string | undefined;
  authorization?: string | null;
  extraHeaders?: Record<string, string>;
  body?: unknown;
}

interface AvailabilityView {
  available: boolean;
  reason?: string;
}

let service: RunningService;

beforeAll(async () => {
  await ensureBuilt();
  service = await startService(SERVICE_ENV);
}, 240_000);

afterAll(async () => {
  if (service) await service.stop();
}, 10_000);

async function callAvailability(call: AvailabilityCall = {}): Promise<Response> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json",
    "x-run-id": "run-sd-hb-10-test",
    ...call.extraHeaders,
  };
  if (call.authorization !== null) {
    headers.authorization = call.authorization ?? `Bearer ${SECRET}`;
  }
  if (call.mode !== undefined) headers["x-hummingbird-mode"] = call.mode;
  if (call.params !== undefined) headers["x-hummingbird-params"] = JSON.stringify(call.params);
  const payload =
    "body" in call
      ? call.body
      : {
          product_ref: call.productRef ?? "probe",
          mode: call.mode,
          params: call.params ?? {},
        };
  return fetch(`${service.url}/v1/availability`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
}

function checkAvailabilityBody(value: unknown): AvailabilityView {
  expect(typeof value).toBe("object");
  expect(value).not.toBeNull();
  expect(Array.isArray(value)).toBe(false);
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    expect(["available", "reason"]).toContain(key);
  }
  expect(typeof record.available).toBe("boolean");
  if ("reason" in record) {
    expect(typeof record.reason).toBe("string");
    expect((record.reason as string).length).toBeLessThanOrEqual(200);
  }
  return record as unknown as AvailabilityView;
}

async function expectValidAvailability(response: Response): Promise<AvailabilityView> {
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type") ?? "").toContain("application/json");
  const text = await response.text();
  expect(Buffer.byteLength(text, "utf8")).toBeLessThanOrEqual(16 * 1024);
  return checkAvailabilityBody(JSON.parse(text));
}

async function expectError(response: Response, status: number, fragment: string): Promise<void> {
  expect(response.status).toBe(status);
  expect(response.headers.get("content-type") ?? "").toContain("application/json");
  const body = (await response.json()) as { error?: unknown };
  expect(typeof body.error).toBe("string");
  expect(body.error as string).toContain(fragment);
}

describe("POST /v1/availability (SD-HB-10)", () => {
  test("answers the caller's reachability probe with 200 and a valid availability body", async () => {
    const response = await callAvailability({ mode: "live", params: {}, productRef: "probe" });
    const body = await expectValidAvailability(response);
    expect(body.available).toBe(true);
    expect(body).not.toHaveProperty("reason");
  });

  test("answers two distinct mode/params pairs with valid, distinct bodies that match them", async () => {
    const sandboxResponse = await callAvailability({
      mode: "sandbox",
      params: {
        operation: OPERATION,
        layout: "High-Fashion Gloss",
        style: "K-Pop Star for a Day",
      },
    });
    const sandboxBody = await expectValidAvailability(sandboxResponse);
    expect(sandboxBody).toEqual({ available: true });

    const liveResponse = await callAvailability({
      mode: "live",
      params: { operation: OPERATION, layout: "Brutalist Web" },
    });
    const liveBody = await expectValidAvailability(liveResponse);
    expect(liveBody.available).toBe(false);
    expect(liveBody.reason).toContain("layout");
    expect(liveBody.reason).toContain("Brutalist Web");

    expect(JSON.stringify(sandboxBody)).not.toBe(JSON.stringify(liveBody));
  });

  test("accepts a non-probe product_ref on the sandbox mode", async () => {
    const response = await callAvailability({
      mode: "sandbox",
      params: {},
      productRef: "productref-sd-42",
    });
    const body = await expectValidAvailability(response);
    expect(body).toEqual({ available: true });
  });

  test("returns 200 available false for an unsupported operation, layout, or style", async () => {
    const cases: Array<{ params: Record<string, string>; fragment: string }> = [
      { params: { operation: "not_our_operation" }, fragment: "not_our_operation" },
      { params: { layout: "Brutalist Web" }, fragment: "Brutalist Web" },
      { params: { style: "Gothic Court" }, fragment: "Gothic Court" },
    ];
    for (const item of cases) {
      const response = await callAvailability({ mode: "live", params: item.params });
      const body = await expectValidAvailability(response);
      expect(body.available).toBe(false);
      expect(body.reason).toContain(item.fragment);
    }
  });

  test("requires the configured service secret on every request", async () => {
    const missing = await callAvailability({ mode: "live", params: {}, authorization: null });
    await expectError(missing, 401, "unauthorized");
    expect(missing.headers.get("www-authenticate")).toBe("Bearer");

    const wrong = await callAvailability({
      mode: "live",
      params: {},
      authorization: "Bearer not-the-secret",
    });
    await expectError(wrong, 401, "unauthorized");

    const wrongScheme = await callAvailability({
      mode: "live",
      params: {},
      authorization: `Basic ${SECRET}`,
    });
    await expectError(wrongScheme, 401, "unauthorized");
  });

  test("returns 400 for missing or invalid product_ref, mode, and params", async () => {
    const missingProductRef = await callAvailability({
      mode: "live",
      params: {},
      body: { mode: "live", params: {} },
    });
    await expectError(missingProductRef, 400, "product_ref");

    const blankProductRef = await callAvailability({
      mode: "live",
      params: {},
      productRef: "   ",
    });
    await expectError(blankProductRef, 400, "product_ref");

    const overlongProductRef = await callAvailability({
      mode: "live",
      params: {},
      productRef: "r".repeat(256),
    });
    await expectError(overlongProductRef, 400, "product_ref");

    const badMode = await callAvailability({ mode: "production", params: {} });
    await expectError(badMode, 400, "sandbox");

    const missingMode = await callAvailability({ params: {}, body: { product_ref: "probe" } });
    await expectError(missingMode, 400, "mode");

    const mismatchedMode = await callAvailability({
      mode: "live",
      params: {},
      body: { product_ref: "probe", mode: "sandbox", params: {} },
    });
    await expectError(mismatchedMode, 400, "must match");

    const badParamsJson = await callAvailability({
      mode: "live",
      extraHeaders: { "x-hummingbird-params": "not json" },
    });
    await expectError(badParamsJson, 400, "X-Hummingbird-Params");

    const nonStringParams = await callAvailability({
      mode: "live",
      extraHeaders: { "x-hummingbird-params": '{"layout":7}' },
    });
    await expectError(nonStringParams, 400, "string values");

    const mismatchedParams = await callAvailability({
      mode: "live",
      params: { layout: "High-Fashion Gloss" },
      body: {
        product_ref: "probe",
        mode: "live",
        params: { layout: "Indie Film Zine" },
      },
    });
    await expectError(mismatchedParams, 400, "must match");

    const arrayBody = await callAvailability({ mode: "live", params: {}, body: [] });
    await expectError(arrayBody, 400, "JSON object");
  });
});
