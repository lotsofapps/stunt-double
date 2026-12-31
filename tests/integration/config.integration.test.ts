// SD-NG-04 integration: one built service, switched by configuration only.
import { beforeAll, describe, expect, test } from "bun:test";
import { statSync } from "node:fs";
import {
  ensureBuilt,
  loadBuiltConfig,
  runServiceToExit,
  SERVICE_ENTRY,
  startService,
  type ServiceEnv,
} from "./helpers.js";

const ALPHA = {
  baseUrl: "https://usage-alpha.example.test/api",
  key: "usage-key-alpha-7c1e",
  operation: "sd_alpha",
  offerUrl: "https://buyer-alpha.example.test/buy/alpha",
  secret: "service-secret-alpha-4d2b",
} as const;

const BETA = {
  baseUrl: "https://usage-beta.example.test/api",
  key: "usage-key-beta-93af",
  operation: "sd_beta",
  offerUrl: "https://buyer-beta.example.test/buy/beta",
  secret: "service-secret-beta-1e8c",
} as const;

function envFor(target: typeof ALPHA | typeof BETA): ServiceEnv {
  return {
    HUMMINGBIRD_USAGE_API_BASE_URL: target.baseUrl,
    HUMMINGBIRD_API_TOKEN: target.key,
    STUNT_DOUBLE_OPERATION: target.operation,
    HUMMINGBIRD_OFFER_PAGE_URL: target.offerUrl,
    HUMMINGBIRD_SERVICE_SECRET: target.secret,
  };
}

beforeAll(async () => {
  await ensureBuilt();
}, 240_000);

describe("configuration switches one deployment (SD-NG-04)", () => {
  test("the built config loader reads the Usage API base URL and server key from the environment", async () => {
    const alpha = await loadBuiltConfig(envFor(ALPHA));
    expect(alpha.usageApiBaseUrl).toBe(ALPHA.baseUrl);
    expect(alpha.usageApiKey).toBe(ALPHA.key);
    expect(alpha.operation).toBe(ALPHA.operation);
    expect(alpha.offerPageUrl).toBe(ALPHA.offerUrl);
    expect(alpha.serviceSecret).toBe(ALPHA.secret);

    const beta = await loadBuiltConfig(envFor(BETA));
    expect(beta.usageApiBaseUrl).toBe(BETA.baseUrl);
    expect(beta.usageApiKey).toBe(BETA.key);
    expect(beta.operation).toBe(BETA.operation);
    expect(beta.offerPageUrl).toBe(BETA.offerUrl);
    expect(beta.serviceSecret).toBe(BETA.secret);
  });

  test("the same built service accepts another Usage API base URL and server key without a rebuild", async () => {
    const mtimeBefore = statSync(SERVICE_ENTRY).mtimeMs;

    async function checkHealthAndAvailability(
      target: typeof ALPHA | typeof BETA,
      rejectedSecret: string,
      rejectedOperation: string,
    ): Promise<{ stdout: string; stderr: string }> {
      const service = await startService(envFor(target));
      try {
        const health = await fetch(`${service.url}/healthz`);
        expect(health.status).toBe(200);
        expect(await health.json()).toEqual({ status: "ok" });

        const post = (secret: string, operation: string) =>
          fetch(`${service.url}/v1/availability`, {
            method: "POST",
            headers: {
              authorization: `Bearer ${secret}`,
              "content-type": "application/json",
              "x-hummingbird-mode": "live",
              "x-hummingbird-params": JSON.stringify({ operation }),
            },
            body: JSON.stringify({ product_ref: "probe", mode: "live", params: { operation } }),
          });

        const allowed = await post(target.secret, target.operation);
        expect(allowed.status).toBe(200);
        expect(await allowed.json()).toEqual({ available: true });

        const otherOperation = await post(target.secret, rejectedOperation);
        expect(otherOperation.status).toBe(200);
        const otherOperationBody = (await otherOperation.json()) as {
          available: boolean;
          reason?: string;
        };
        expect(otherOperationBody.available).toBe(false);
        expect(otherOperationBody.reason).toContain(rejectedOperation);

        const otherSecret = await post(rejectedSecret, target.operation);
        expect(otherSecret.status).toBe(401);

        return { stdout: service.stdout(), stderr: service.stderr() };
      } finally {
        await service.stop();
      }
    }

    const alphaLogs = await checkHealthAndAvailability(ALPHA, BETA.secret, BETA.operation);
    const betaLogs = await checkHealthAndAvailability(BETA, ALPHA.secret, ALPHA.operation);

    expect(alphaLogs.stdout).toContain(ALPHA.baseUrl);
    expect(alphaLogs.stdout).toContain(ALPHA.operation);
    expect(alphaLogs.stdout).not.toContain(BETA.baseUrl);
    expect(betaLogs.stdout).toContain(BETA.baseUrl);
    expect(betaLogs.stdout).toContain(BETA.operation);
    expect(betaLogs.stdout).not.toContain(ALPHA.baseUrl);

    for (const logs of [alphaLogs, betaLogs]) {
      const all = `${logs.stdout}\n${logs.stderr}`;
      for (const secret of [ALPHA.key, ALPHA.secret, BETA.key, BETA.secret]) {
        expect(all).not.toContain(secret);
      }
    }

    expect(statSync(SERVICE_ENTRY).mtimeMs).toBe(mtimeBefore);
  }, 60_000);

  test("fails fast with a clear message when a required value is missing or invalid", async () => {
    const missing = await runServiceToExit({ ...envFor(ALPHA), HUMMINGBIRD_API_TOKEN: undefined });
    expect(missing.code).toBe(1);
    expect(missing.stdout).not.toContain("listening on");
    expect(missing.stderr).toContain("Missing required configuration: HUMMINGBIRD_API_TOKEN");
    expect(missing.stderr).not.toContain(ALPHA.secret);
    expect(missing.stderr).not.toContain(ALPHA.key);

    const invalid = await runServiceToExit({
      ...envFor(ALPHA),
      HUMMINGBIRD_USAGE_API_BASE_URL: "not-a-url",
    });
    expect(invalid.code).toBe(1);
    expect(invalid.stdout).not.toContain("listening on");
    expect(invalid.stderr).toContain("HUMMINGBIRD_USAGE_API_BASE_URL must be a valid http(s) URL");
  });
});
