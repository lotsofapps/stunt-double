import { randomBytes, randomUUID } from "node:crypto";
import { SESSION_TTL_MS } from "./intake.js";

export const JOB_DEADLINE_MS = 20 * 60 * 1000;

export const JOB_STATES = [
  "queued",
  "generating",
  "ready",
  "failed",
  "expired",
  "deleted",
] as const;

export type JobState = (typeof JOB_STATES)[number];

const JOB_MOVES: Record<JobState, readonly JobState[]> = {
  queued: ["generating", "failed"],
  generating: ["ready", "failed"],
  ready: ["expired"],
  failed: ["deleted"],
  expired: ["deleted"],
  deleted: [],
};

export const ACTIVE_JOB_STATES: readonly JobState[] = ["queued", "generating", "ready"];

export function canMoveJob(from: JobState, to: JobState): boolean {
  return JOB_MOVES[from].includes(to);
}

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
}

export interface PendingSubmission {
  readonly token: string;
  readonly code: string;
  readonly sessionToken: string;
  readonly preview: SubmissionPreview;
  readonly createdAt: number;
  readonly holdIdempotencyKey: string;
  state: "checking" | "refused";
}

export interface Job {
  readonly token: string;
  readonly code: string;
  readonly sessionToken: string;
  readonly preview: SubmissionPreview;
  readonly holdId: string;
  readonly holdIdempotencyKey: string;
  readonly createdAt: number;
  readonly queuedAt: number;
  readonly deadlineAt: number;
  state: JobState;
}

// Storage boundary for sessions, pending submissions, and jobs. The in-memory
// implementation is the PR3 adapter; persistent storage swaps in here later.
export interface Store {
  createSession(code: string): UseSession;
  session(token: string | undefined): UseSession | undefined;
  pendingForSession(session: UseSession): PendingSubmission | undefined;
  pendingByToken(token: string | undefined): PendingSubmission | undefined;
  createPending(
    session: UseSession,
    preview: SubmissionPreview,
    holdIdempotencyKey: string,
  ): PendingSubmission;
  markPendingRefused(token: string): void;
  activeJobForCode(code: string): Job | undefined;
  jobByToken(token: string | undefined): Job | undefined;
  jobForSession(session: UseSession): Job | undefined;
  createJobFromPending(pending: PendingSubmission, holdId: string): Job | undefined;
  transitionJob(token: string, to: JobState): Job | undefined;
  jobsForCode(code: string): Job[];
}

export class MemoryStore implements Store {
  private readonly sessions = new Map<string, UseSession>();
  private readonly pending = new Map<string, PendingSubmission>();
  private readonly pendingByCode = new Map<string, string>();
  private readonly jobs = new Map<string, Job>();
  private readonly jobsByCode = new Map<string, string[]>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  private prune(): void {
    const cutoff = this.now() - SESSION_TTL_MS;
    for (const [token, session] of this.sessions) {
      if (session.createdAt < cutoff) this.sessions.delete(token);
    }
    for (const [token, submission] of this.pending) {
      if (submission.createdAt < cutoff) {
        this.pending.delete(token);
        if (this.pendingByCode.get(submission.code) === token) {
          this.pendingByCode.delete(submission.code);
        }
      }
    }
  }

  createSession(code: string): UseSession {
    this.prune();
    const session: UseSession = {
      token: randomBytes(32).toString("base64url"),
      code,
      createdAt: this.now(),
    };
    this.sessions.set(session.token, session);
    return session;
  }

  session(token: string | undefined): UseSession | undefined {
    if (token === undefined || token === "") return undefined;
    this.prune();
    return this.sessions.get(token);
  }

  private pendingForCode(code: string): PendingSubmission | undefined {
    const token = this.pendingByCode.get(code);
    return token === undefined ? undefined : this.pending.get(token);
  }

  pendingForSession(session: UseSession): PendingSubmission | undefined {
    this.prune();
    return this.pendingForCode(session.code);
  }

  pendingByToken(token: string | undefined): PendingSubmission | undefined {
    if (token === undefined || token === "") return undefined;
    this.prune();
    return this.pending.get(token);
  }

  createPending(
    session: UseSession,
    preview: SubmissionPreview,
    holdIdempotencyKey: string,
  ): PendingSubmission {
    this.prune();
    const submission: PendingSubmission = {
      token: randomBytes(32).toString("base64url"),
      code: session.code,
      sessionToken: session.token,
      preview,
      createdAt: this.now(),
      holdIdempotencyKey,
      state: "checking",
    };
    this.pending.set(submission.token, submission);
    this.pendingByCode.set(submission.code, submission.token);
    return submission;
  }

  markPendingRefused(token: string): void {
    const submission = this.pending.get(token);
    if (submission !== undefined && submission.state === "checking") {
      submission.state = "refused";
    }
  }

  activeJobForCode(code: string): Job | undefined {
    for (const token of this.jobsByCode.get(code) ?? []) {
      const job = this.jobs.get(token);
      if (job !== undefined && ACTIVE_JOB_STATES.includes(job.state)) return job;
    }
    return undefined;
  }

  jobByToken(token: string | undefined): Job | undefined {
    if (token === undefined || token === "") return undefined;
    return this.jobs.get(token);
  }

  jobForSession(session: UseSession): Job | undefined {
    return this.activeJobForCode(session.code);
  }

  jobsForCode(code: string): Job[] {
    const result: Job[] = [];
    for (const token of this.jobsByCode.get(code) ?? []) {
      const job = this.jobs.get(token);
      if (job !== undefined) result.push(job);
    }
    return result;
  }

  createJobFromPending(pending: PendingSubmission, holdId: string): Job | undefined {
    const stored = this.pending.get(pending.token);
    if (stored === undefined || stored.state !== "checking") return undefined;
    if (this.activeJobForCode(stored.code) !== undefined) return undefined;
    const queuedAt = this.now();
    const job: Job = {
      token: randomBytes(32).toString("base64url"),
      code: stored.code,
      sessionToken: stored.sessionToken,
      preview: stored.preview,
      holdId,
      holdIdempotencyKey: stored.holdIdempotencyKey,
      createdAt: queuedAt,
      queuedAt,
      deadlineAt: queuedAt + JOB_DEADLINE_MS,
      state: "queued",
    };
    this.jobs.set(job.token, job);
    const list = this.jobsByCode.get(job.code) ?? [];
    list.push(job.token);
    this.jobsByCode.set(job.code, list);
    this.pending.delete(stored.token);
    if (this.pendingByCode.get(stored.code) === stored.token) {
      this.pendingByCode.delete(stored.code);
    }
    return job;
  }

  transitionJob(token: string, to: JobState): Job | undefined {
    const job = this.jobs.get(token);
    if (job === undefined || !canMoveJob(job.state, to)) return undefined;
    job.state = to;
    return job;
  }
}

export function newHoldIdempotencyKey(): string {
  return randomUUID();
}
