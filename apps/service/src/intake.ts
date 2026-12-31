import { randomBytes } from "node:crypto";
import { MAX_USE_CODE_LENGTH } from "./catalog.js";

export const SESSION_COOKIE = "sd_session";
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export interface SubmissionPreview {
  name: string;
  storyline: string;
  style: string;
  layout: string;
}

export interface UseSession {
  readonly token: string;
  readonly code: string;
  readonly createdAt: number;
  pendingToken: string | undefined;
}

export interface PendingSubmission {
  readonly token: string;
  readonly sessionToken: string;
  readonly state: "checking";
  readonly preview: SubmissionPreview;
  readonly createdAt: number;
}

export class IntakeStore {
  private readonly sessions = new Map<string, UseSession>();
  private readonly pending = new Map<string, PendingSubmission>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  private prune(): void {
    const cutoff = this.now() - SESSION_TTL_MS;
    for (const [token, session] of this.sessions) {
      if (session.createdAt < cutoff) this.sessions.delete(token);
    }
    for (const [token, submission] of this.pending) {
      if (submission.createdAt < cutoff) this.pending.delete(token);
    }
  }

  createSession(code: string): UseSession {
    this.prune();
    const session: UseSession = {
      token: randomBytes(32).toString("base64url"),
      code,
      createdAt: this.now(),
      pendingToken: undefined,
    };
    this.sessions.set(session.token, session);
    return session;
  }

  session(token: string | undefined): UseSession | undefined {
    if (token === undefined || token === "") return undefined;
    this.prune();
    return this.sessions.get(token);
  }

  createPending(session: UseSession, preview: SubmissionPreview): PendingSubmission {
    this.prune();
    const submission: PendingSubmission = {
      token: randomBytes(32).toString("base64url"),
      sessionToken: session.token,
      state: "checking",
      preview,
      createdAt: this.now(),
    };
    this.pending.set(submission.token, submission);
    session.pendingToken = submission.token;
    return submission;
  }

  pendingByToken(token: string | undefined): PendingSubmission | undefined {
    if (token === undefined || token === "") return undefined;
    this.prune();
    return this.pending.get(token);
  }

  pendingForSession(session: UseSession): PendingSubmission | undefined {
    if (session.pendingToken === undefined) return undefined;
    return this.pending.get(session.pendingToken);
  }
}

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
