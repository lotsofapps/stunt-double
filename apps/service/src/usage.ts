// Hummingbird Usage API client. Hold is retried with the same idempotency key
// and byte-identical body until Hummingbird gives a definite answer.
export const HOLD_TTL_SECONDS = 1800;

export interface HoldInput {
  baseUrl: string;
  apiToken: string;
  accessSecret: string;
  operation: string;
  units: number;
  idempotencyKey: string;
}

export interface HoldRequestBody {
  access_secret: string;
  operation: string;
  units: number;
  ttl_seconds: number;
  idempotency_key: string;
}

export type HoldAnswer =
  | {
      kind: "allowed";
      holdId: string;
      unitsHeld: number;
      remaining: number;
      expiresAt: string;
    }
  | {
      kind: "refused";
      reason: "denied" | "http";
      status: number;
      code?: string;
      message?: string;
    };

export type AttemptResult =
  | { kind: "definite"; answer: HoldAnswer }
  | { kind: "unknown"; reason: "timeout" | "transport" | "server" | "malformed"; status?: number };

export interface UsageClientOptions {
  fetch?: typeof fetch;
  timeoutMs?: number;
  retryBaseMs?: number;
  retryMaxMs?: number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
  log?: (line: string) => void;
}

export function holdBody(input: HoldInput): HoldRequestBody {
  return {
    access_secret: input.accessSecret,
    operation: input.operation,
    units: input.units,
    ttl_seconds: HOLD_TTL_SECONDS,
    idempotency_key: input.idempotencyKey,
  };
}

function endpoint(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

export function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort(): void {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError");
}

export class UsageClient {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly retryBaseMs: number;
  private readonly retryMaxMs: number;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly random: () => number;
  private readonly log: (line: string) => void;

  constructor(options: UsageClientOptions = {}) {
    this.fetchImpl = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.retryBaseMs = options.retryBaseMs ?? 250;
    this.retryMaxMs = options.retryMaxMs ?? 2000;
    this.sleep = options.sleep ?? defaultSleep;
    this.random = options.random ?? Math.random;
    this.log = options.log ?? (() => {});
  }

  private retryDelay(attempt: number): number {
    const base = Math.min(this.retryMaxMs, this.retryBaseMs * 2 ** Math.max(0, attempt - 1));
    const jitter = Math.floor(this.random() * Math.min(250, base * 0.25));
    return base + jitter;
  }

  private async post(
    input: { baseUrl: string; apiToken: string },
    path: string,
    bodyText: string,
    signal?: AbortSignal,
  ): Promise<{ status: number; body: unknown } | { kind: "unknown"; reason: "timeout" | "transport" }> {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const response = await this.fetchImpl(endpoint(input.baseUrl, path), {
        method: "POST",
        headers: {
          authorization: `Bearer ${input.apiToken}`,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: bodyText,
        signal: controller.signal,
      });
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        body = undefined;
      }
      return { status: response.status, body };
    } catch (error) {
      if (signal?.aborted) throw error;
      if (timedOut || isAbort(error)) {
        return { kind: "unknown", reason: "timeout" };
      }
      return { kind: "unknown", reason: "transport" };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  async attemptHold(input: HoldInput, signal?: AbortSignal): Promise<AttemptResult> {
    const bodyText = JSON.stringify(holdBody(input));
    const result = await this.post(input, "/v1/usage/hold", bodyText, signal);
    if ("kind" in result) return { kind: "unknown", reason: result.reason };
    const { status, body } = result;
    if (status >= 400 && status < 500) {
      const record = isRecord(body) ? body : {};
      return {
        kind: "definite",
        answer: {
          kind: "refused",
          reason: "http",
          status,
          ...(typeof record["code"] === "string" ? { code: record["code"] } : {}),
          ...(typeof record["message"] === "string" ? { message: record["message"] } : {}),
        },
      };
    }
    if (status >= 500 || status < 200 || status >= 400) {
      return { kind: "unknown", reason: "server", status };
    }
    if (!isRecord(body)) return { kind: "unknown", reason: "malformed", status };
    if (body["decision"] === "allowed") {
      if (typeof body["hold_id"] !== "string" || body["hold_id"] === "") {
        return { kind: "unknown", reason: "malformed", status };
      }
      return {
        kind: "definite",
        answer: {
          kind: "allowed",
          holdId: body["hold_id"],
          unitsHeld: typeof body["units_held"] === "number" ? body["units_held"] : input.units,
          remaining: typeof body["remaining"] === "number" ? body["remaining"] : 0,
          expiresAt: typeof body["expires_at"] === "string" ? body["expires_at"] : "",
        },
      };
    }
    if (body["decision"] === "denied") {
      return {
        kind: "definite",
        answer: {
          kind: "refused",
          reason: "denied",
          status,
          ...(typeof body["code"] === "string" ? { code: body["code"] } : {}),
          ...(typeof body["message"] === "string" ? { message: body["message"] } : {}),
        },
      };
    }
    return { kind: "unknown", reason: "malformed", status };
  }

  // Keeps retrying the same idempotency key and body until a definite answer.
  async holdToDefinite(input: HoldInput, signal?: AbortSignal): Promise<HoldAnswer> {
    for (let attempt = 1; ; attempt += 1) {
      const result = await this.attemptHold(input, signal);
      if (result.kind === "definite") return result.answer;
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const delay = this.retryDelay(attempt);
      const status = result.status === undefined ? "" : ` status=${result.status}`;
      this.log(`usage hold attempt ${attempt} unknown (${result.reason}${status}); retrying in ${delay}ms`);
      await this.sleep(delay, signal);
    }
  }

  // Single-attempt shapes for settle and release; deadline and retry handling
  // for these calls arrive with output checks and expiry in later PRs.
  async settle(
    input: {
      baseUrl: string;
      apiToken: string;
      holdId: string;
      actualUnits: number;
      idempotencyKey: string;
    },
    signal?: AbortSignal,
  ): Promise<{ status: number; body: unknown } | { kind: "unknown"; reason: string }> {
    const bodyText = JSON.stringify({
      hold_id: input.holdId,
      actual_units: input.actualUnits,
      idempotency_key: input.idempotencyKey,
    });
    const result = await this.post(
      { baseUrl: input.baseUrl, apiToken: input.apiToken },
      "/v1/usage/settle",
      bodyText,
      signal,
    );
    if ("kind" in result) return result;
    if (result.status >= 500 || result.status === 408) return { kind: "unknown", reason: "server" };
    return result;
  }

  async release(
    input: { baseUrl: string; apiToken: string; holdId: string; idempotencyKey: string },
    signal?: AbortSignal,
  ): Promise<{ status: number; body: unknown } | { kind: "unknown"; reason: string }> {
    const bodyText = JSON.stringify({
      hold_id: input.holdId,
      idempotency_key: input.idempotencyKey,
    });
    const result = await this.post(
      { baseUrl: input.baseUrl, apiToken: input.apiToken },
      "/v1/usage/release",
      bodyText,
      signal,
    );
    if ("kind" in result) return result;
    if (result.status >= 500 || result.status === 408) return { kind: "unknown", reason: "server" };
    return result;
  }
}
