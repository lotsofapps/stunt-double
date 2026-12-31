// Local stand-in for the Hummingbird Usage API: hold, settle, release, and
// balance, with the v1 status codes, bodies, idempotency rules, hold expiry,
// and validation-before-auth order. SD-HB-12 checks it against the real API.
import { createHash, randomUUID } from "node:crypto";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface StandInEntitlementInput {
  id?: string;
  accessSecret: string;
  quota: number;
  operation?: string;
  operations?: string[];
  expiresAtMs?: number;
  configured?: boolean;
}

interface Entitlement {
  id: string;
  accessSecret: string;
  accessSecretHash: string;
  quota: number;
  operations: string[];
  expiresAtMs: number;
  configured: boolean;
}

interface Hold {
  id: string;
  entitlementId: string;
  units: number;
  state: "open" | "settled" | "released";
  createdAtMs: number;
  expiresAtMs: number;
  settledUnits: number;
}

interface Saved {
  payloadHash: string;
  status: number;
  body: unknown;
}

export type StandInFault =
  | { kind: "status"; status: number; body?: unknown }
  | { kind: "hang" }
  | { kind: "commit-then-status"; status: number; body?: unknown }
  | { kind: "commit-then-hang" };

export interface UsageCall {
  method: string;
  path: string;
  body: string;
  authorization: string | null;
}

export interface StandInOptions {
  apiToken: string;
  entitlements: StandInEntitlementInput[];
  now?: () => number;
}

export interface StandIn {
  url: string;
  calls: UsageCall[];
  resetCalls: () => void;
  pushFault: (fault: StandInFault) => void;
  stop: () => Promise<void>;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

interface Reply {
  status: number;
  body: unknown;
}

interface Outcome {
  status: number;
  body: unknown;
}

class Ledger {
  readonly entitlements = new Map<string, Entitlement>();
  readonly byId = new Map<string, Entitlement>();
  readonly holds = new Map<string, Hold>();
  readonly idempotency = new Map<string, Saved>();
  readonly creatorId = "standin-creator";

  constructor(
    inputs: StandInEntitlementInput[],
    private readonly now: () => number,
  ) {
    for (const input of inputs) {
      const id = input.id ?? randomUUID();
      const operations = input.operations ?? (input.operation === undefined ? [] : [input.operation]);
      const entitlement: Entitlement = {
        id,
        accessSecret: input.accessSecret,
        accessSecretHash: sha256(input.accessSecret),
        quota: input.quota,
        operations,
        expiresAtMs: input.expiresAtMs ?? this.now() + 24 * 60 * 60 * 1000,
        configured: input.configured ?? true,
      };
      this.byId.set(id, entitlement);
      this.entitlements.set(entitlement.accessSecretHash, entitlement);
    }
  }

  private entitlementBySecret(secret: string): Entitlement | undefined {
    return this.entitlements.get(sha256(secret));
  }

  private remaining(entitlement: Entitlement): number {
    let used = 0;
    for (const hold of this.holds.values()) {
      if (hold.entitlementId !== entitlement.id) continue;
      if (hold.state === "settled") used += hold.settledUnits;
      if (hold.state === "open") used += hold.units;
    }
    return entitlement.quota - used;
  }

  private expireDue(entitlement: Entitlement): Set<string> {
    const now = this.now();
    const expired = new Set<string>();
    for (const hold of this.holds.values()) {
      if (hold.entitlementId !== entitlement.id) continue;
      if (hold.state === "open" && hold.expiresAtMs <= now) {
        hold.state = "released";
        expired.add(hold.id);
      }
    }
    return expired;
  }

  private replay(
    entitlement: Entitlement,
    action: string,
    keyHash: string,
    payloadHash: string,
  ): Reply | undefined {
    const saved = this.idempotency.get(
      `${this.creatorId}:${entitlement.id}:${action}:${keyHash}`,
    );
    if (saved === undefined) return undefined;
    if (saved.payloadHash !== payloadHash) {
      return { status: 409, body: { code: "conflict", message: "idempotency key reused with different input" } };
    }
    return { status: saved.status, body: saved.body };
  }

  private save(
    entitlement: Entitlement,
    action: string,
    keyHash: string,
    payloadHash: string,
    status: number,
    body: unknown,
  ): void {
    this.idempotency.set(`${this.creatorId}:${entitlement.id}:${action}:${keyHash}`, {
      payloadHash,
      status,
      body,
    });
  }

  private denied(remaining: number): Outcome {
    return {
      status: 200,
      body: {
        decision: "denied",
        hold_id: null,
        units_held: 0,
        remaining,
        expires_at: null,
      },
    };
  }

  hold(input: {
    entitlementId?: string;
    accessSecret: string;
    operation: string;
    units: number;
    ttlSeconds: number;
    idempotencyKey: string;
  }): Outcome {
    let entitlement: Entitlement | undefined;
    if (input.entitlementId !== undefined) {
      entitlement = this.byId.get(input.entitlementId);
      if (entitlement === undefined) {
        return { status: 404, body: { code: "not_found", message: "entitlement not found" } };
      }
      if (sha256(input.accessSecret) !== entitlement.accessSecretHash) {
        return { status: 403, body: { code: "forbidden", message: "invalid access secret" } };
      }
    } else {
      entitlement = this.entitlementBySecret(input.accessSecret);
      if (entitlement === undefined) {
        return { status: 403, body: { code: "forbidden", message: "invalid access secret" } };
      }
    }

    const keyHash = sha256(input.idempotencyKey);
    const payloadHash = sha256(
      JSON.stringify({
        entitlementId: entitlement.id,
        operation: input.operation,
        accessSecretHash: entitlement.accessSecretHash,
        units: input.units,
        ttlSeconds: input.ttlSeconds,
      }),
    );
    const previous = this.replay(entitlement, "authorize", keyHash, payloadHash);
    if (previous !== undefined) return previous;

    this.expireDue(entitlement);
    const remaining = this.remaining(entitlement);

    if (this.now() >= entitlement.expiresAtMs) {
      const outcome = this.denied(remaining);
      this.save(entitlement, "authorize", keyHash, payloadHash, outcome.status, outcome.body);
      return outcome;
    }
    if (!entitlement.configured) {
      return {
        status: 500,
        body: { code: "misconfigured", message: "entitlement is not configured for usage" },
      };
    }
    if (!entitlement.operations.includes(input.operation)) {
      return { status: 403, body: { code: "forbidden", message: "unknown operation" } };
    }
    if (input.units > remaining) {
      const outcome = this.denied(remaining);
      this.save(entitlement, "authorize", keyHash, payloadHash, outcome.status, outcome.body);
      return outcome;
    }

    const createdAtMs = this.now();
    const hold: Hold = {
      id: randomUUID(),
      entitlementId: entitlement.id,
      units: input.units,
      state: "open",
      createdAtMs,
      expiresAtMs: createdAtMs + input.ttlSeconds * 1000,
      settledUnits: 0,
    };
    this.holds.set(hold.id, hold);
    const outcome: Outcome = {
      status: 200,
      body: {
        decision: "allowed",
        hold_id: hold.id,
        units_held: input.units,
        remaining: remaining - input.units,
        expires_at: new Date(hold.expiresAtMs).toISOString(),
      },
    };
    this.save(entitlement, "authorize", keyHash, payloadHash, outcome.status, outcome.body);
    return outcome;
  }

  private entitlementForHold(holdId: string): Entitlement | undefined {
    const hold = this.holds.get(holdId);
    if (hold === undefined) return undefined;
    return this.byId.get(hold.entitlementId);
  }

  settle(input: { holdId: string; actualUnits: number; idempotencyKey: string }): Outcome {
    const entitlement = this.entitlementForHold(input.holdId);
    const hold = this.holds.get(input.holdId);
    if (entitlement === undefined || hold === undefined) {
      return { status: 404, body: { code: "not_found", message: "hold not found" } };
    }
    const keyHash = sha256(input.idempotencyKey);
    const payloadHash = sha256(
      JSON.stringify({ holdId: input.holdId, actualUnits: input.actualUnits }),
    );
    const previous = this.replay(entitlement, "settle", keyHash, payloadHash);
    if (previous !== undefined) return previous;

    const expired = this.expireDue(entitlement);
    if (expired.has(hold.id)) {
      return { status: 409, body: { code: "conflict", message: "hold has expired" } };
    }
    if (hold.state !== "open") {
      return { status: 409, body: { code: "conflict", message: "hold is not open" } };
    }
    if (!Number.isSafeInteger(input.actualUnits) || input.actualUnits <= 0 || input.actualUnits > hold.units) {
      return {
        status: 409,
        body: { code: "conflict", message: "actual_units exceeds held units or is invalid" },
      };
    }
    hold.state = "settled";
    hold.settledUnits = input.actualUnits;
    const outcome: Outcome = {
      status: 200,
      body: {
        settled: input.actualUnits,
        units_returned: hold.units - input.actualUnits,
        remaining: this.remaining(entitlement),
      },
    };
    this.save(entitlement, "settle", keyHash, payloadHash, outcome.status, outcome.body);
    return outcome;
  }

  release(input: { holdId: string; idempotencyKey: string }): Outcome {
    const entitlement = this.entitlementForHold(input.holdId);
    const hold = this.holds.get(input.holdId);
    if (entitlement === undefined || hold === undefined) {
      return { status: 404, body: { code: "not_found", message: "hold not found" } };
    }
    const keyHash = sha256(input.idempotencyKey);
    const payloadHash = sha256(JSON.stringify({ holdId: input.holdId }));
    const previous = this.replay(entitlement, "release", keyHash, payloadHash);
    if (previous !== undefined) return previous;

    const expired = this.expireDue(entitlement);
    if (expired.has(hold.id)) {
      return { status: 409, body: { code: "conflict", message: "hold has expired" } };
    }
    if (hold.state !== "open") {
      return { status: 409, body: { code: "conflict", message: "hold is not open" } };
    }
    hold.state = "released";
    const outcome: Outcome = {
      status: 200,
      body: { released: true, remaining: this.remaining(entitlement) },
    };
    this.save(entitlement, "release", keyHash, payloadHash, outcome.status, outcome.body);
    return outcome;
  }

  balance(entitlementId: string): Outcome {
    const entitlement = this.byId.get(entitlementId);
    if (entitlement === undefined) {
      return { status: 404, body: { code: "not_found", message: "entitlement not found" } };
    }
    this.expireDue(entitlement);
    const remaining = this.remaining(entitlement);
    let held = 0;
    for (const hold of this.holds.values()) {
      if (hold.entitlementId === entitlement.id && hold.state === "open") held += hold.units;
    }
    const state =
      this.now() >= entitlement.expiresAtMs
        ? "expired"
        : remaining <= 0
          ? "exhausted"
          : "active";
    return { status: 200, body: { remaining, held, state } };
  }
}

function validateHold(body: unknown): {
  entitlementId?: string;
  accessSecret: string;
  operation: string;
  units: number;
  ttlSeconds: number;
  idempotencyKey: string;
} | undefined {
  if (!isRecord(body)) return undefined;
  const entitlementId = body["entitlement_id"];
  if (entitlementId !== undefined && (typeof entitlementId !== "string" || !UUID_RE.test(entitlementId))) {
    return undefined;
  }
  const accessSecret = body["access_secret"];
  const operation = body["operation"];
  const units = body["units"];
  const ttl = body["ttl_seconds"] === undefined ? 300 : body["ttl_seconds"];
  const idempotencyKey = body["idempotency_key"];
  if (!isNonEmptyString(accessSecret) || accessSecret.length > 256) return undefined;
  if (!isNonEmptyString(operation) || operation.length > 128) return undefined;
  if (!isPositiveInt(units)) return undefined;
  if (typeof ttl !== "number" || !Number.isSafeInteger(ttl) || ttl < 1 || ttl > 3600) return undefined;
  if (!isNonEmptyString(idempotencyKey) || idempotencyKey.length > 255) return undefined;
  return {
    ...(typeof entitlementId === "string" ? { entitlementId } : {}),
    accessSecret,
    operation,
    units,
    ttlSeconds: ttl,
    idempotencyKey,
  };
}

function validateSettle(body: unknown): {
  holdId: string;
  actualUnits: number;
  idempotencyKey: string;
} | undefined {
  if (!isRecord(body)) return undefined;
  const holdId = body["hold_id"];
  const actualUnits = body["actual_units"];
  const idempotencyKey = body["idempotency_key"];
  if (typeof holdId !== "string" || !UUID_RE.test(holdId)) return undefined;
  if (!isPositiveInt(actualUnits)) return undefined;
  if (!isNonEmptyString(idempotencyKey) || idempotencyKey.length > 255) return undefined;
  return { holdId, actualUnits, idempotencyKey };
}

function validateRelease(body: unknown): { holdId: string; idempotencyKey: string } | undefined {
  if (!isRecord(body)) return undefined;
  const holdId = body["hold_id"];
  const idempotencyKey = body["idempotency_key"];
  if (typeof holdId !== "string" || !UUID_RE.test(holdId)) return undefined;
  if (!isNonEmptyString(idempotencyKey) || idempotencyKey.length > 255) return undefined;
  return { holdId, idempotencyKey };
}

function bearerToken(header: string | null): string | undefined {
  const match = /^Bearer\s+(.+)$/i.exec(header ?? "");
  return match?.[1];
}

export function startUsageStandIn(options: StandInOptions): StandIn {
  const now = options.now ?? (() => Date.now());
  const ledger = new Ledger(options.entitlements, now);
  const calls: UsageCall[] = [];
  const faults: StandInFault[] = [];

  function finish(status: number, body: unknown): Response {
    const headers = { "content-type": "application/json", "cache-control": "no-store" };
    if (status >= 400 && isRecord(body) && !("request_id" in body)) {
      return new Response(JSON.stringify({ ...body, request_id: randomUUID() }), { status, headers });
    }
    return new Response(JSON.stringify(body), { status, headers });
  }

  function route(
    method: string,
    path: string,
    body: unknown,
    authorization: string | null,
  ): Reply {
    const authed = bearerToken(authorization) === options.apiToken;

    if (method === "POST" && path === "/v1/usage/hold") {
      const input = validateHold(body);
      if (input === undefined) return { status: 400, body: { code: "invalid_request", message: "Invalid request" } };
      if (!authed) return { status: 401, body: { code: "unauthorized", message: "Unauthorized" } };
      return ledger.hold(input);
    }
    if (method === "POST" && path === "/v1/usage/settle") {
      const input = validateSettle(body);
      if (input === undefined) return { status: 400, body: { code: "invalid_request", message: "Invalid request" } };
      if (!authed) return { status: 401, body: { code: "unauthorized", message: "Unauthorized" } };
      return ledger.settle(input);
    }
    if (method === "POST" && path === "/v1/usage/release") {
      const input = validateRelease(body);
      if (input === undefined) return { status: 400, body: { code: "invalid_request", message: "Invalid request" } };
      if (!authed) return { status: 401, body: { code: "unauthorized", message: "Unauthorized" } };
      return ledger.release(input);
    }
    if (method === "GET" && path.startsWith("/v1/entitlements/") && path.endsWith("/balance")) {
      const parts = path.split("/");
      const id = parts[3] ?? "";
      if (!UUID_RE.test(id)) return { status: 404, body: { code: "not_found", message: "entitlement not found" } };
      if (!authed) return { status: 401, body: { code: "unauthorized", message: "Unauthorized" } };
      return ledger.balance(id);
    }
    return { status: 404, body: { code: "not_found", message: "Not found" } };
  }

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      const text = request.method === "GET" ? "" : await request.text();
      calls.push({
        method: request.method,
        path: url.pathname,
        body: text,
        authorization: request.headers.get("authorization"),
      });
      if (url.pathname.startsWith("/v1/")) {
        const fault = faults.shift();
        if (fault?.kind === "status") {
          return finish(
            fault.status,
            fault.body ?? { code: "unavailable", message: "Service unavailable" },
          );
        }
        if (fault?.kind === "hang") {
          return new Promise<Response>(() => {});
        }
        let body: unknown;
        try {
          body = text === "" ? undefined : JSON.parse(text);
        } catch {
          body = undefined;
        }
        const reply = route(
          request.method,
          url.pathname,
          body,
          request.headers.get("authorization"),
        );
        if (fault?.kind === "commit-then-status") {
          return finish(
            fault.status,
            fault.body ?? { code: "unavailable", message: "Service unavailable" },
          );
        }
        if (fault?.kind === "commit-then-hang") {
          return new Promise<Response>(() => {});
        }
        return finish(reply.status, reply.body);
      }
      return finish(404, { code: "not_found", message: "Not found" });
    },
  });

  return {
    url: `http://127.0.0.1:${server.port}`,
    calls,
    resetCalls: () => {
      calls.length = 0;
    },
    pushFault: (fault) => {
      faults.push(fault);
    },
    stop: async () => {
      await server.stop(true);
    },
  };
}
