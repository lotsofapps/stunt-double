import { timingSafeEqual } from "node:crypto";

export const LAYOUTS = ["High-Fashion Gloss", "Indie Film Zine"] as const;
export const STYLES = [
  "K-Pop Star for a Day",
  "90s Hong Kong Cinema",
  "Paris Fashion Week",
] as const;

export type AvailabilityBody =
  | { available: true }
  | { available: false; reason: string };

export interface AvailabilityRequest {
  productRef: string;
  mode: "sandbox" | "live";
  params: Record<string, string>;
}

export class RequestError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "RequestError";
  }
}

function isStringRecord(value: unknown): value is Record<string, string> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return Object.values(value).every((item) => typeof item === "string");
}

function sameParams(a: Record<string, string>, b: Record<string, string>): boolean {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key) => Object.prototype.hasOwnProperty.call(b, key) && a[key] === b[key]);
}

function parseParamsJson(raw: string): Record<string, string> {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new RequestError(400, "X-Hummingbird-Params must be a JSON object of string values");
  }
  if (!isStringRecord(value)) {
    throw new RequestError(400, "X-Hummingbird-Params must be a JSON object of string values");
  }
  return value;
}

function parseMode(value: unknown, label: string): "sandbox" | "live" {
  if (value === "sandbox" || value === "live") return value;
  throw new RequestError(400, `${label} must be "sandbox" or "live"`);
}

export function parseAvailabilityRequest(input: {
  modeHeader: string | undefined;
  paramsHeader: string | undefined;
  body: unknown;
}): AvailabilityRequest {
  const { body } = input;
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new RequestError(400, "Request body must be a JSON object");
  }
  const record = body as Record<string, unknown>;

  if (typeof record.product_ref !== "string" || record.product_ref.trim() === "") {
    throw new RequestError(400, "product_ref is required");
  }
  const productRef = record.product_ref.trim();
  if (productRef.length > 255) {
    throw new RequestError(400, "product_ref must be at most 255 characters");
  }

  const headerMode = input.modeHeader === undefined ? undefined : parseMode(input.modeHeader, "X-Hummingbird-Mode");
  const bodyMode = record.mode === undefined ? undefined : parseMode(record.mode, "mode");
  if (headerMode !== undefined && bodyMode !== undefined && headerMode !== bodyMode) {
    throw new RequestError(400, "X-Hummingbird-Mode and mode must match");
  }
  const mode = headerMode ?? bodyMode;
  if (mode === undefined) {
    throw new RequestError(400, "mode is required");
  }

  const headerParams = input.paramsHeader === undefined ? undefined : parseParamsJson(input.paramsHeader);
  let bodyParams: Record<string, string> | undefined;
  if (record.params !== undefined) {
    if (!isStringRecord(record.params)) {
      throw new RequestError(400, "params must be an object of string values");
    }
    bodyParams = record.params;
  }
  if (headerParams !== undefined && bodyParams !== undefined && !sameParams(headerParams, bodyParams)) {
    throw new RequestError(400, "X-Hummingbird-Params and params must match");
  }

  return { productRef, mode, params: headerParams ?? bodyParams ?? {} };
}

function clipReason(text: string): string {
  const cleaned = text.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return cleaned.length > 200 ? cleaned.slice(0, 200) : cleaned;
}

function unavailable(reason: string): AvailabilityBody {
  return { available: false, reason: clipReason(reason) };
}

export function decideAvailability(
  operation: string,
  params: Record<string, string>,
): AvailabilityBody {
  const offeredOperation = params["operation"];
  if (offeredOperation !== undefined && offeredOperation !== operation) {
    return unavailable(`Operation "${offeredOperation}" is not offered.`);
  }
  const layout = params["layout"];
  if (layout !== undefined && !(LAYOUTS as readonly string[]).includes(layout)) {
    return unavailable(`Unknown layout "${layout}".`);
  }
  const style = params["style"];
  if (style !== undefined && !(STYLES as readonly string[]).includes(style)) {
    return unavailable(`Unknown style "${style}".`);
  }
  return { available: true };
}

export function bearerMatches(header: string | undefined, secret: string): boolean {
  if (header === undefined) return false;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match || match[1] === undefined) return false;
  const supplied = Buffer.from(match[1], "utf8");
  const expected = Buffer.from(secret, "utf8");
  if (supplied.length !== expected.length) return false;
  return timingSafeEqual(supplied, expected);
}
