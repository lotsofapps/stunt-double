// Loads the built service modules so in-process tests exercise dist output,
// the same artifact the spawned-service tests run.
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ensureBuilt, ROOT } from "../integration/helpers.js";
import type { buildApp as BuildAppType } from "../../apps/service/src/app.js";
import type { MemoryStore as MemoryStoreType } from "../../apps/service/src/store.js";
import type { UsageClient as UsageClientType } from "../../apps/service/src/usage.js";
import type { ServiceConfig } from "../../apps/service/src/config.js";

export interface BuiltModules {
  buildApp: typeof BuildAppType;
  MemoryStore: typeof MemoryStoreType;
  UsageClient: typeof UsageClientType;
}

export async function loadBuiltModules(): Promise<BuiltModules> {
  await ensureBuilt();
  const dist = join(ROOT, "apps/service/dist");
  const load = (name: string): Promise<unknown> =>
    import(pathToFileURL(join(dist, name)).href);
  const [app, store, usage] = await Promise.all([
    load("app.js"),
    load("store.js"),
    load("usage.js"),
  ]);
  return {
    buildApp: (app as { buildApp: typeof BuildAppType }).buildApp,
    MemoryStore: (store as { MemoryStore: typeof MemoryStoreType }).MemoryStore,
    UsageClient: (usage as { UsageClient: typeof UsageClientType }).UsageClient,
  };
}

export function testConfig(overrides: Partial<ServiceConfig> = {}): ServiceConfig {
  return {
    usageApiBaseUrl: "http://127.0.0.1:1",
    usageApiKey: "test-usage-api-token",
    operation: "sd_use",
    offerPageUrl: "https://buyer.example.test/buy/example",
    serviceSecret: "test-service-secret",
    host: "127.0.0.1",
    port: 0,
    holdTimeoutMs: 5000,
    holdRetryBaseMs: 10,
    holdRetryMaxMs: 20,
    ...overrides,
  };
}

export const FAKE_DETECTOR = {
  detect: async (): Promise<number> => 1,
};

export async function waitFor<T>(
  check: () => T | undefined | false | Promise<T | undefined | false>,
  timeoutMs = 5000,
  label = "condition",
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value !== undefined && value !== false) return value;
    if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
