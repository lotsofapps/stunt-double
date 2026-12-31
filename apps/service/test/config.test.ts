import { describe, expect, test } from "bun:test";
import { ConfigError, loadConfig, type Env } from "../src/config.js";

function validEnv(overrides: Env = {}): Env {
  return {
    HUMMINGBIRD_USAGE_API_BASE_URL: "https://usage.example.test",
    HUMMINGBIRD_API_TOKEN: "usage-key-123",
    STUNT_DOUBLE_OPERATION: "sd_use",
    HUMMINGBIRD_OFFER_PAGE_URL: "https://buyer.example.test/buy/abc",
    HUMMINGBIRD_SERVICE_SECRET: "service-secret-456",
    ...overrides,
  };
}

const REQUIRED = [
  "HUMMINGBIRD_USAGE_API_BASE_URL",
  "HUMMINGBIRD_API_TOKEN",
  "STUNT_DOUBLE_OPERATION",
  "HUMMINGBIRD_OFFER_PAGE_URL",
  "HUMMINGBIRD_SERVICE_SECRET",
];

describe("loadConfig", () => {
  test("returns all configured values with host and port defaults", () => {
    const config = loadConfig(validEnv());
    expect(config).toEqual({
      usageApiBaseUrl: "https://usage.example.test",
      usageApiKey: "usage-key-123",
      operation: "sd_use",
      offerPageUrl: "https://buyer.example.test/buy/abc",
      serviceSecret: "service-secret-456",
      host: "0.0.0.0",
      port: 3000,
      holdTimeoutMs: 5000,
      holdRetryBaseMs: 250,
      holdRetryMaxMs: 2000,
    });
    expect(Object.isFrozen(config)).toBe(true);
  });

  test("trims values and accepts explicit host and port", () => {
    const config = loadConfig(
      validEnv({
        HUMMINGBIRD_USAGE_API_BASE_URL: "  https://usage.example.test  ",
        HUMMINGBIRD_API_TOKEN: "  usage-key-123  ",
        STUNT_DOUBLE_OPERATION: "  sd_use  ",
        HUMMINGBIRD_OFFER_PAGE_URL: "  http://localhost:4000/buy/x  ",
        HUMMINGBIRD_SERVICE_SECRET: "  service-secret-456  ",
        HOST: " 127.0.0.1 ",
        PORT: " 8080 ",
      }),
    );
    expect(config.usageApiBaseUrl).toBe("https://usage.example.test");
    expect(config.usageApiKey).toBe("usage-key-123");
    expect(config.operation).toBe("sd_use");
    expect(config.offerPageUrl).toBe("http://localhost:4000/buy/x");
    expect(config.serviceSecret).toBe("service-secret-456");
    expect(config.host).toBe("127.0.0.1");
    expect(config.port).toBe(8080);
  });

  test("reports every missing required value in one error", () => {
    let caught: unknown;
    try {
      loadConfig({});
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ConfigError);
    const message = (caught as Error).message;
    expect(message).toContain("Missing required configuration");
    for (const name of REQUIRED) expect(message).toContain(name);
  });

  test.each(REQUIRED)("names %s when it is missing or blank", (name) => {
    const env = validEnv();
    delete env[name];
    expect(() => loadConfig(env)).toThrow(`Missing required configuration: ${name}`);
    expect(() => loadConfig(validEnv({ [name]: "   " }))).toThrow(name);
  });

  test("rejects invalid usage API base URLs", () => {
    expect(() => loadConfig(validEnv({ HUMMINGBIRD_USAGE_API_BASE_URL: "" }))).toThrow(
      "Missing required configuration: HUMMINGBIRD_USAGE_API_BASE_URL",
    );
    for (const value of ["nope", "ftp://usage.example.test", "//usage.example.test"]) {
      expect(() => loadConfig(validEnv({ HUMMINGBIRD_USAGE_API_BASE_URL: value }))).toThrow(
        "HUMMINGBIRD_USAGE_API_BASE_URL must be a valid http(s) URL",
      );
    }
  });

  test("rejects invalid offer page URLs", () => {
    for (const value of ["nope", "javascript:alert(1)", "ftp://buyer.example.test/buy/x"]) {
      expect(() => loadConfig(validEnv({ HUMMINGBIRD_OFFER_PAGE_URL: value }))).toThrow(
        "HUMMINGBIRD_OFFER_PAGE_URL must be a valid http(s) URL",
      );
    }
  });

  test("accepts port 0 and rejects malformed or out-of-range ports", () => {
    expect(loadConfig(validEnv({ PORT: "0" })).port).toBe(0);
    expect(loadConfig(validEnv({ PORT: "65535" })).port).toBe(65535);
    for (const value of ["-1", "65536", "abc", "1.5", "3000abc", "99999999999999999999"]) {
      expect(() => loadConfig(validEnv({ PORT: value }))).toThrow(
        "PORT must be an integer between 0 and 65535",
      );
    }
  });

  test("accepts explicit hold timing and rejects invalid values", () => {
    const config = loadConfig(
      validEnv({
        STUNT_DOUBLE_HOLD_TIMEOUT_MS: "1200",
        STUNT_DOUBLE_HOLD_RETRY_MS: "100",
        STUNT_DOUBLE_HOLD_RETRY_MAX_MS: "900",
      }),
    );
    expect(config.holdTimeoutMs).toBe(1200);
    expect(config.holdRetryBaseMs).toBe(100);
    expect(config.holdRetryMaxMs).toBe(900);
    for (const [name, value] of [
      ["STUNT_DOUBLE_HOLD_TIMEOUT_MS", "0"],
      ["STUNT_DOUBLE_HOLD_RETRY_MS", "-5"],
      ["STUNT_DOUBLE_HOLD_RETRY_MAX_MS", "1.5"],
      ["STUNT_DOUBLE_HOLD_TIMEOUT_MS", "abc"],
    ] as const) {
      expect(() => loadConfig(validEnv({ [name]: value }))).toThrow(
        `${name} must be a positive integer number of milliseconds`,
      );
    }
  });

  test("keeps the usage API key and the service secret separate", () => {
    const config = loadConfig(validEnv());
    expect(config.usageApiKey).toBe("usage-key-123");
    expect(config.serviceSecret).toBe("service-secret-456");
    expect(config.usageApiKey).not.toBe(config.serviceSecret);
  });
});
