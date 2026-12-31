export type Env = Record<string, string | undefined>;

export interface ServiceConfig {
  readonly usageApiBaseUrl: string;
  readonly usageApiKey: string;
  readonly operation: string;
  readonly offerPageUrl: string;
  readonly serviceSecret: string;
  readonly host: string;
  readonly port: number;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const REQUIRED_ENV = [
  "HUMMINGBIRD_USAGE_API_BASE_URL",
  "HUMMINGBIRD_API_TOKEN",
  "STUNT_DOUBLE_OPERATION",
  "HUMMINGBIRD_OFFER_PAGE_URL",
  "HUMMINGBIRD_SERVICE_SECRET",
] as const;

function read(env: Env, name: string): string {
  return (env[name] ?? "").trim();
}

function httpUrl(env: Env, name: string): string {
  const value = read(env, name);
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new ConfigError(`${name} must be a valid http(s) URL`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ConfigError(`${name} must be a valid http(s) URL`);
  }
  return value;
}

function port(env: Env): number {
  const raw = read(env, "PORT");
  if (raw === "") return 3000;
  if (!/^\d+$/.test(raw)) throw new ConfigError("PORT must be an integer between 0 and 65535");
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new ConfigError("PORT must be an integer between 0 and 65535");
  }
  return parsed;
}

export function loadConfig(env: Env = process.env): ServiceConfig {
  const missing = REQUIRED_ENV.filter((name) => read(env, name) === "");
  if (missing.length > 0) {
    throw new ConfigError(`Missing required configuration: ${missing.join(", ")}`);
  }
  return Object.freeze({
    usageApiBaseUrl: httpUrl(env, "HUMMINGBIRD_USAGE_API_BASE_URL"),
    usageApiKey: read(env, "HUMMINGBIRD_API_TOKEN"),
    operation: read(env, "STUNT_DOUBLE_OPERATION"),
    offerPageUrl: httpUrl(env, "HUMMINGBIRD_OFFER_PAGE_URL"),
    serviceSecret: read(env, "HUMMINGBIRD_SERVICE_SECRET"),
    host: read(env, "HOST") || "0.0.0.0",
    port: port(env),
  });
}
