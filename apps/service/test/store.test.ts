import { describe, expect, test } from "bun:test";
import {
  ACTIVE_JOB_STATES,
  JOB_STATES,
  MemoryStore,
  canMoveJob,
  type JobState,
} from "../src/store.js";

const ALLOWED: Record<JobState, JobState[]> = {
  queued: ["generating", "failed"],
  generating: ["ready", "failed"],
  ready: ["expired"],
  expired: ["deleted"],
  failed: ["deleted"],
  deleted: [],
};

describe("SD-JOB-01 job state moves", () => {
  test("only the allowed moves pass", () => {
    for (const from of JOB_STATES) {
      for (const to of JOB_STATES) {
        expect(canMoveJob(from, to)).toBe(ALLOWED[from].includes(to));
      }
    }
    expect(ACTIVE_JOB_STATES).toEqual(["queued", "generating", "ready"]);
  });

  test("transitionJob applies allowed moves and refuses other moves", () => {
    let now = 1000;
    const store = new MemoryStore(() => now);
    const session = store.createSession("code-moves");
    const pending = store.createPending(
      session,
      { name: "", storyline: "", style: "K-Pop Star for a Day", layout: "High-Fashion Gloss" },
      "idem-moves",
    );
    const job = store.createJobFromPending(pending, "hold-moves");
    expect(job).toBeDefined();
    if (job === undefined) return;
    const token = job.token;

    expect(store.transitionJob(token, "ready")).toBeUndefined();
    expect(job.state).toBe("queued");
    expect(store.transitionJob(token, "failed")?.state).toBe("failed");
    expect(store.activeJobForCode("code-moves")).toBeUndefined();
    expect(store.transitionJob(token, "queued")).toBeUndefined();
    expect(store.transitionJob(token, "generating")).toBeUndefined();
    expect(store.transitionJob(token, "deleted")?.state).toBe("deleted");
    expect(job.state).toBe("deleted");
    expect(store.transitionJob(token, "deleted")).toBeUndefined();
    now += 1;
  });

  test("a pending token stops being valid once the job queues", () => {
    const store = new MemoryStore(() => 5000);
    const session = store.createSession("code-pending");
    const pending = store.createPending(
      session,
      { name: "", storyline: "", style: "K-Pop Star for a Day", layout: "High-Fashion Gloss" },
      "idem-pending",
    );
    expect(store.pendingByToken(pending.token)).toBe(pending);
    const job = store.createJobFromPending(pending, "hold-pending");
    expect(job).toBeDefined();
    expect(store.pendingByToken(pending.token)).toBeUndefined();
    expect(store.activeJobForCode("code-pending")?.holdId).toBe("hold-pending");
    // A second job for the same active use code is refused.
    const another = store.createPending(
      session,
      { name: "", storyline: "", style: "K-Pop Star for a Day", layout: "High-Fashion Gloss" },
      "idem-pending-2",
    );
    expect(store.createJobFromPending(another, "hold-second")).toBeUndefined();
  });

  test("a refused pending keeps the use code refused until the session expires", () => {
    let now = 1000;
    const store = new MemoryStore(() => now);
    const session = store.createSession("code-refused");
    const pending = store.createPending(
      session,
      { name: "", storyline: "", style: "K-Pop Star for a Day", layout: "High-Fashion Gloss" },
      "idem-refused",
    );
    store.markPendingRefused(pending.token);
    expect(store.pendingForSession(session)?.state).toBe("refused");
    expect(store.createJobFromPending(pending, "hold-refused")).toBeUndefined();
    now += 24 * 60 * 60 * 1000 + 1;
    expect(store.pendingByToken(pending.token)).toBeUndefined();
  });
});
