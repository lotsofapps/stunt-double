// Shared helpers for integration tests that run the built service artifact.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const SERVICE_ENTRY = join(ROOT, "apps/service/dist/server.js");
const SERVICE_DIST = join(ROOT, "apps/service/dist");
const BUYER_DIST = join(ROOT, "apps/buyer/dist");

const BUILD_SOURCES = [
  "package.json",
  "bun.lock",
  "tsconfig.base.json",
  "apps/service/package.json",
  "apps/service/tsconfig.json",
  "apps/service/src",
  "apps/service/models",
  "apps/buyer/package.json",
  "apps/buyer/tsconfig.json",
  "apps/buyer/vite.config.ts",
  "apps/buyer/index.html",
  "apps/buyer/src",
];

const BUILD_OUTPUTS = [
  join(SERVICE_DIST, "server.js"),
  join(BUYER_DIST, "index.html"),
];

function newestMtime(path: string): number {
  if (!existsSync(path)) return 0;
  const info = statSync(path);
  if (!info.isDirectory()) return info.mtimeMs;
  let newest = info.mtimeMs;
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const child = join(path, entry.name);
    newest = Math.max(newest, newestMtime(child));
  }
  return newest;
}

function depsInstalled(): boolean {
  return [
    "node_modules/typescript/package.json",
    "node_modules/playwright/package.json",
    "apps/service/node_modules/fastify/package.json",
    "apps/buyer/node_modules/vite/package.json",
  ].every((rel) => existsSync(join(ROOT, rel)));
}

export function isBuildFresh(): boolean {
  if (!depsInstalled()) return false;
  const newestSource = Math.max(...BUILD_SOURCES.map((source) => newestMtime(join(ROOT, source))));
  return BUILD_OUTPUTS.every((output) => existsSync(output) && statSync(output).mtimeMs >= newestSource);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Builds run in a shared worktree, so processes take turns through a mkdir lock.
async function withBuildLock<T>(fn: () => Promise<T>): Promise<T> {
  const key = createHash("sha1").update(ROOT).digest("hex").slice(0, 16);
  const lockDir = join(tmpdir(), `stunt-double-build-${key}.lock`);
  const started = Date.now();
  for (;;) {
    try {
      mkdirSync(lockDir);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        if (Date.now() - statSync(lockDir).mtimeMs > 300_000) {
          rmSync(lockDir, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() - started > 180_000) {
        throw new Error(`Timed out waiting for build lock ${lockDir}`);
      }
      await sleep(100);
    }
  }
  try {
    return await fn();
  } finally {
    rmSync(lockDir, { recursive: true, force: true });
  }
}

function buildEnv(): Record<string, string> {
  const bunDir = dirname(process.execPath);
  return { ...process.env, PATH: `${bunDir}:${process.env.PATH ?? ""}` } as Record<string, string>;
}

async function runBun(args: string[], label: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: ROOT,
      env: buildEnv(),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      output += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      output += chunk;
    });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`${label} timed out\n${output}`));
    }, 180_000);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`${label} failed (code=${code}, signal=${signal})\n${output}`));
    });
  });
}

let buildPromise: Promise<void> | undefined;

export function ensureBuilt(): Promise<void> {
  if (!buildPromise) {
    buildPromise = (async () => {
      if (isBuildFresh()) return;
      await withBuildLock(async () => {
        if (isBuildFresh()) return;
        if (!depsInstalled()) {
          await runBun(["install", "--frozen-lockfile"], "bun install --frozen-lockfile");
        }
        await runBun(["run", "build"], "bun run build");
      });
      if (!isBuildFresh()) {
        throw new Error("Build finished but expected output files are missing or stale");
      }
    })().catch((error) => {
      buildPromise = undefined;
      throw error;
    });
  }
  return buildPromise;
}

export interface ServiceEnv {
  HUMMINGBIRD_USAGE_API_BASE_URL?: string | undefined;
  HUMMINGBIRD_API_TOKEN?: string | undefined;
  STUNT_DOUBLE_OPERATION?: string | undefined;
  HUMMINGBIRD_OFFER_PAGE_URL?: string | undefined;
  HUMMINGBIRD_SERVICE_SECRET?: string | undefined;
  HOST?: string | undefined;
  PORT?: string | undefined;
  STUNT_DOUBLE_HOLD_TIMEOUT_MS?: string | undefined;
  STUNT_DOUBLE_HOLD_RETRY_MS?: string | undefined;
  STUNT_DOUBLE_HOLD_RETRY_MAX_MS?: string | undefined;
}

export const BASE_SERVICE_ENV: Record<string, string> = {
  HUMMINGBIRD_USAGE_API_BASE_URL: "https://usage.example.test",
  HUMMINGBIRD_API_TOKEN: "usage-key-default",
  STUNT_DOUBLE_OPERATION: "sd_use",
  HUMMINGBIRD_OFFER_PAGE_URL: "https://buyer.example.test/buy/example",
  HUMMINGBIRD_SERVICE_SECRET: "service-secret-default",
  HOST: "127.0.0.1",
  PORT: "0",
  STUNT_DOUBLE_HOLD_TIMEOUT_MS: "600000",
  STUNT_DOUBLE_HOLD_RETRY_MS: "60000",
  STUNT_DOUBLE_HOLD_RETRY_MAX_MS: "60000",
};

export function serviceEnv(overrides: ServiceEnv = {}): Record<string, string> {
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? "",
    TMPDIR: process.env.TMPDIR ?? "/tmp",
  };
  const merged: Record<string, string | undefined> = { ...BASE_SERVICE_ENV, ...overrides };
  for (const [name, value] of Object.entries(merged)) {
    if (value !== undefined) env[name] = value;
  }
  return env;
}

export interface RunningService {
  url: string;
  stdout: () => string;
  stderr: () => string;
  logs: () => string;
  stop: () => Promise<void>;
}

export async function startService(overrides: ServiceEnv = {}): Promise<RunningService> {
  await ensureBuilt();
  const child = spawn(process.execPath, [SERVICE_ENTRY], {
    cwd: ROOT,
    env: serviceEnv(overrides),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk: string) => {
    stderr += chunk;
  });

  let exited = false;
  child.on("exit", () => {
    exited = true;
  });

  const url = await new Promise<string>((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      const match = /stunt-double: listening on (http:\/\/\S+)/.exec(stdout);
      if (match?.[1] !== undefined) {
        clearInterval(timer);
        resolve(match[1]);
        return;
      }
      if (exited) {
        clearInterval(timer);
        reject(new Error(`Service exited before listening.\nstdout:\n${stdout}\nstderr:\n${stderr}`));
        return;
      }
      if (Date.now() - started > 15_000) {
        clearInterval(timer);
        child.kill("SIGKILL");
        reject(new Error(`Service did not start in 15s.\nstdout:\n${stdout}\nstderr:\n${stderr}`));
      }
    }, 20);
  });

  let stopping: Promise<void> | undefined;
  function stop(): Promise<void> {
    if (stopping) return stopping;
    stopping = (async () => {
      if (exited) return;
      const done = new Promise<void>((resolve) => {
        child.once("exit", () => resolve());
      });
      child.kill("SIGTERM");
      await Promise.race([done, sleep(3000)]);
      if (!exited) {
        child.kill("SIGKILL");
        await Promise.race([done, sleep(2000)]);
      }
    })();
    return stopping;
  }

  return {
    url,
    stdout: () => stdout,
    stderr: () => stderr,
    logs: () => `stdout:\n${stdout}\nstderr:\n${stderr}`,
    stop,
  };
}

export async function runServiceToExit(
  overrides: ServiceEnv = {},
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  await ensureBuilt();
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVICE_ENTRY], {
      cwd: ROOT,
      env: serviceEnv(overrides),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`Service did not exit.\nstdout:\n${stdout}\nstderr:\n${stderr}`));
    }, 10_000);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

export type BuiltConfig = {
  usageApiBaseUrl: string;
  usageApiKey: string;
  operation: string;
  offerPageUrl: string;
  serviceSecret: string;
  host: string;
  port: number;
  holdTimeoutMs: number;
  holdRetryBaseMs: number;
  holdRetryMaxMs: number;
};

export async function loadBuiltConfig(env: ServiceEnv): Promise<BuiltConfig> {
  await ensureBuilt();
  const configUrl = pathToFileURL(join(SERVICE_DIST, "config.js")).href;
  const module = (await import(configUrl)) as {
    loadConfig: (source: Record<string, string | undefined>) => BuiltConfig;
  };
  return module.loadConfig({ ...env });
}
