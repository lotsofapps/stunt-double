import { MAX_USE_CODE_LENGTH } from "./catalog.js";

export const SESSION_COOKIE = "sd_session";
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export type UseCodeResult =
  | { kind: "absent" }
  | { kind: "invalid"; reason: "empty" | "too_long" | "repeated" }
  | { kind: "valid"; code: string };

// Reads hb_use from the request URL once. Callers must not log the URL or
// keep the raw request after this.
export function readUseCode(rawUrl: string | undefined): UseCodeResult {
  if (rawUrl === undefined) return { kind: "absent" };
  let url: URL;
  try {
    url = new URL(rawUrl, "http://stunt-double.invalid");
  } catch {
    return { kind: "absent" };
  }
  const values = url.searchParams.getAll("hb_use");
  if (values.length === 0) return { kind: "absent" };
  if (values.length > 1) return { kind: "invalid", reason: "repeated" };
  const code = values[0] ?? "";
  if (code === "") return { kind: "invalid", reason: "empty" };
  if (code.length > MAX_USE_CODE_LENGTH) return { kind: "invalid", reason: "too_long" };
  return { kind: "valid", code };
}

export function readQueryToken(rawUrl: string | undefined, name: "pending" | "pending_token" | "job_token"): string | undefined {
  if (rawUrl === undefined) return undefined;
  let url: URL;
  try {
    url = new URL(rawUrl, "http://stunt-double.invalid");
  } catch {
    return undefined;
  }
  const values = url.searchParams.getAll(name);
  if (values.length !== 1) return undefined;
  const token = values[0];
  return token === undefined || token === "" ? undefined : token;
}

// The display address after a valid use link keeps only the pathname, so no
// query value from the original link survives.
export function pathOnly(rawUrl: string | undefined): string {
  if (rawUrl === undefined) return "/";
  try {
    return new URL(rawUrl, "http://stunt-double.invalid").pathname || "/";
  } catch {
    return "/";
  }
}

export function sessionTokenFromCookie(cookieHeader: string | undefined): string | undefined {
  if (cookieHeader === undefined) return undefined;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    if (trimmed.slice(0, eq) !== SESSION_COOKIE) continue;
    try {
      return decodeURIComponent(trimmed.slice(eq + 1));
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`;
}
