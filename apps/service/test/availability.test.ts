import { describe, expect, test } from "bun:test";
import {
  LAYOUTS,
  RequestError,
  STYLES,
  bearerMatches,
  decideAvailability,
  parseAvailabilityRequest,
} from "../src/availability.js";

function parse(overrides: {
  modeHeader?: string | undefined;
  paramsHeader?: string | undefined;
  body?: unknown;
} = {}) {
  return parseAvailabilityRequest({
    modeHeader: overrides.modeHeader,
    paramsHeader: overrides.paramsHeader,
    body: "body" in overrides ? overrides.body : { product_ref: "probe" },
  });
}

function expectRequestError(fn: () => unknown, statusCode: number, message: string): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(RequestError);
  expect((caught as RequestError).statusCode).toBe(statusCode);
  expect((caught as RequestError).message).toBe(message);
}

describe("parseAvailabilityRequest", () => {
  test("reads mode and params from headers when the body only has product_ref", () => {
    expect(
      parse({
        modeHeader: "sandbox",
        paramsHeader: JSON.stringify({ layout: "High-Fashion Gloss" }),
        body: { product_ref: "  probe  " },
      }),
    ).toEqual({
      productRef: "probe",
      mode: "sandbox",
      params: { layout: "High-Fashion Gloss" },
    });
  });

  test("reads mode and params from the body when headers are absent", () => {
    expect(
      parse({
        body: { product_ref: "item-1", mode: "live", params: { operation: "sd_use" } },
      }),
    ).toEqual({ productRef: "item-1", mode: "live", params: { operation: "sd_use" } });
  });

  test("accepts matching header and body mode and params", () => {
    expect(
      parse({
        modeHeader: "live",
        paramsHeader: '{"a":"1","b":"2"}',
        body: { product_ref: "probe", mode: "live", params: { b: "2", a: "1" } },
      }),
    ).toEqual({ productRef: "probe", mode: "live", params: { a: "1", b: "2" } });
  });

  test("defaults params to an empty object", () => {
    expect(parse({ modeHeader: "live" })).toEqual({
      productRef: "probe",
      mode: "live",
      params: {},
    });
  });

  test("accepts a product_ref of exactly 255 characters", () => {
    const ref = "r".repeat(255);
    expect(parse({ modeHeader: "live", body: { product_ref: ref } }).productRef).toBe(ref);
  });

  test("rejects a missing, blank, non-string, or overlong product_ref", () => {
    const cases: unknown[] = [
      {},
      { product_ref: "" },
      { product_ref: "   " },
      { product_ref: 123 },
      { product_ref: "r".repeat(256) },
    ];
    for (const body of cases) {
      let caught: unknown;
      try {
        parse({ modeHeader: "live", body });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(RequestError);
      expect((caught as RequestError).statusCode).toBe(400);
    }
    expectRequestError(
      () => parse({ modeHeader: "live", body: {} }),
      400,
      "product_ref is required",
    );
    expectRequestError(
      () => parse({ modeHeader: "live", body: { product_ref: "r".repeat(256) } }),
      400,
      "product_ref must be at most 255 characters",
    );
  });

  test("rejects a non-object body", () => {
    for (const body of [null, "text", 42, []]) {
      expectRequestError(
        () => parse({ modeHeader: "live", body }),
        400,
        "Request body must be a JSON object",
      );
    }
  });

  test("rejects missing and invalid mode values", () => {
    expectRequestError(() => parse({}), 400, "mode is required");
    for (const mode of ["live ", "LIVE", "production", ""]) {
      expectRequestError(
        () => parse({ modeHeader: mode }),
        400,
        'X-Hummingbird-Mode must be "sandbox" or "live"',
      );
    }
    expectRequestError(
      () => parse({ body: { product_ref: "probe", mode: "prod" } }),
      400,
      'mode must be "sandbox" or "live"',
    );
  });

  test("rejects mismatched header and body mode", () => {
    expectRequestError(
      () => parse({ modeHeader: "live", body: { product_ref: "probe", mode: "sandbox" } }),
      400,
      "X-Hummingbird-Mode and mode must match",
    );
  });

  test("rejects malformed params headers and body params", () => {
    for (const raw of ["not json", "[]", '"text"', '{"a":1}', '{"a":"x","b":2}', "null"]) {
      expectRequestError(
        () => parse({ modeHeader: "live", paramsHeader: raw }),
        400,
        "X-Hummingbird-Params must be a JSON object of string values",
      );
    }
    for (const params of [null, "text", [], { a: 1 }, { a: "x", b: false }]) {
      expectRequestError(
        () => parse({ body: { product_ref: "probe", mode: "live", params } }),
        400,
        "params must be an object of string values",
      );
    }
  });

  test("rejects mismatched header and body params", () => {
    expectRequestError(
      () =>
        parse({
          modeHeader: "live",
          paramsHeader: '{"a":"1"}',
          body: { product_ref: "probe", params: { a: "2" } },
        }),
      400,
      "X-Hummingbird-Params and params must match",
    );
    expectRequestError(
      () =>
        parse({
          modeHeader: "live",
          paramsHeader: '{"a":"1"}',
          body: { product_ref: "probe", params: { a: "1", b: "2" } },
        }),
      400,
      "X-Hummingbird-Params and params must match",
    );
  });
});

describe("decideAvailability", () => {
  test("is available with no params or only unknown params", () => {
    expect(decideAvailability("sd_use", {})).toEqual({ available: true });
    expect(decideAvailability("sd_use", { layout: LAYOUTS[0], extra: "ignored" })).toEqual({
      available: true,
    });
  });

  test("accepts the configured operation and rejects another operation", () => {
    expect(decideAvailability("sd_use", { operation: "sd_use" })).toEqual({ available: true });
    expect(decideAvailability("sd_use", { operation: "sd_other" })).toEqual({
      available: false,
      reason: 'Operation "sd_other" is not offered.',
    });
  });

  test("accepts both locked layouts and rejects an unknown layout", () => {
    for (const layout of LAYOUTS) {
      expect(decideAvailability("sd_use", { layout })).toEqual({ available: true });
    }
    expect(decideAvailability("sd_use", { layout: "Brutalist Web" })).toEqual({
      available: false,
      reason: 'Unknown layout "Brutalist Web".',
    });
  });

  test("accepts all three locked styles and rejects an unknown style", () => {
    for (const style of STYLES) {
      expect(decideAvailability("sd_use", { style })).toEqual({ available: true });
    }
    expect(decideAvailability("sd_use", { style: "Gothic Court" })).toEqual({
      available: false,
      reason: 'Unknown style "Gothic Court".',
    });
  });

  test("limits the reason to 200 printable characters", () => {
    const result = decideAvailability("sd_use", { layout: `a${"\n".repeat(50)}${"b".repeat(400)}` });
    expect(result.available).toBe(false);
    if (result.available) return;
    expect(result.reason.length).toBe(200);
    expect(result.reason).not.toMatch(/[\u0000-\u001f]/);
  });
});

describe("bearerMatches", () => {
  const secret = "service-secret-456";

  test("matches an exact Bearer value and is case-insensitive on the scheme", () => {
    expect(bearerMatches(`Bearer ${secret}`, secret)).toBe(true);
    expect(bearerMatches(`bearer ${secret}`, secret)).toBe(true);
    expect(bearerMatches(`Bearer   ${secret}  `, secret)).toBe(true);
    expect(bearerMatches(`Bearer\t${secret}`, secret)).toBe(true);
  });

  test("rejects missing, malformed, or different values", () => {
    expect(bearerMatches(undefined, secret)).toBe(false);
    expect(bearerMatches("", secret)).toBe(false);
    expect(bearerMatches(secret, secret)).toBe(false);
    expect(bearerMatches(`Basic ${secret}`, secret)).toBe(false);
    expect(bearerMatches("Bearer ", secret)).toBe(false);
    expect(bearerMatches("Bearer service-secret-457", secret)).toBe(false);
    expect(bearerMatches("Bearer service-secret-45", secret)).toBe(false);
    expect(bearerMatches(`Bearer ${secret} extra`, secret)).toBe(false);
  });
});
