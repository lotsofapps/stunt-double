import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import {
  bearerMatches,
  decideAvailability,
  parseAvailabilityRequest,
  RequestError,
} from "./availability.js";
import { catalogView } from "./catalog.js";
import type { ServiceConfig } from "./config.js";
import { UltraFaceDetector, type FaceDetector } from "./face.js";
import {
  pathOnly,
  readQueryToken,
  readUseCode,
  sessionCookie,
  sessionTokenFromCookie,
} from "./intake.js";
import {
  checkingPageState,
  jobPageState,
  renderAppPage,
  renderMissingLinkPage,
  renderNotFoundPage,
  uploadPageState,
  useUnavailablePageState,
} from "./page.js";
import {
  MemoryStore,
  newHoldIdempotencyKey,
  type Job,
  type PendingSubmission,
  type Store,
  type UseSession,
} from "./store.js";
import { UsageClient } from "./usage.js";
import {
  validateSubmission,
  type SubmissionInput,
  type UploadedPhoto,
} from "./validation.js";

export function defaultBuyerDistDir(): string {
  return fileURLToPath(new URL("../../buyer/dist/", import.meta.url));
}

export interface BuildAppOptions {
  buyerDistDir?: string;
  detector?: FaceDetector;
  store?: Store;
  usage?: UsageClient;
  now?: () => number;
}

function header(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decodeBase64(value: string): Uint8Array {
  return Uint8Array.from(Buffer.from(value, "base64"));
}

function parsePhotos(value: unknown): UploadedPhoto[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => {
    if (typeof entry === "string") {
      return { data: decodeBase64(entry) };
    }
    if (isRecord(entry) && typeof entry["data_base64"] === "string") {
      return { data: decodeBase64(entry["data_base64"]) };
    }
    return { data: new Uint8Array(0) };
  });
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function parseSubmissionInput(body: unknown): SubmissionInput {
  const record = isRecord(body) ? body : {};
  return {
    photos: parsePhotos(record["photos"]),
    layout: optionalString(record["layout"]),
    style: optionalString(record["style"]),
    name: optionalString(record["name"]),
    storyline: optionalString(record["storyline"]),
  };
}

function noStore(reply: FastifyReply): void {
  reply
    .header("cache-control", "no-store")
    .header("referrer-policy", "no-referrer")
    .header("x-content-type-options", "nosniff");
}

export function buildApp(config: ServiceConfig, options: BuildAppOptions = {}): FastifyInstance {
  const buyerDistDir = options.buyerDistDir ?? defaultBuyerDistDir();
  if (!existsSync(join(buyerDistDir, "index.html"))) {
    throw new Error(`Buyer page build not found at ${buyerDistDir}. Run "bun run build" first.`);
  }
  const indexHtml = readFileSync(join(buyerDistDir, "index.html"), "utf8");
  const catalog = catalogView();
  const detector = options.detector ?? new UltraFaceDetector();
  const store = options.store ?? new MemoryStore(options.now);
  const usage =
    options.usage ??
    new UsageClient({
      timeoutMs: config.holdTimeoutMs,
      retryBaseMs: config.holdRetryBaseMs,
      retryMaxMs: config.holdRetryMaxMs,
      log: (line) => console.error(`stunt-double: ${line}`),
    });

  const holdControllers = new Map<string, AbortController>();

  function startHold(pending: PendingSubmission): void {
    const controller = new AbortController();
    holdControllers.set(pending.token, controller);
    void (async () => {
      try {
        const answer = await usage.holdToDefinite(
          {
            baseUrl: config.usageApiBaseUrl,
            apiToken: config.usageApiKey,
            accessSecret: pending.code,
            operation: config.operation,
            units: 1,
            idempotencyKey: pending.holdIdempotencyKey,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        if (answer.kind === "allowed") {
          store.createJobFromPending(pending, answer.holdId);
          console.log("stunt-double: hold allowed; job queued");
        } else {
          store.markPendingRefused(pending.token);
          console.log(`stunt-double: hold refused (status ${answer.status})`);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        const name = error instanceof Error ? error.name : "unknown";
        console.error(`stunt-double: hold worker stopped unexpectedly (${name})`);
      } finally {
        holdControllers.delete(pending.token);
      }
    })();
  }

  const app = Fastify({ logger: false, bodyLimit: 64 * 1024 * 1024 });

  app.addHook("onClose", async () => {
    for (const controller of holdControllers.values()) controller.abort();
    holdControllers.clear();
  });

  app.get("/healthz", async () => ({ status: "ok" }));

  app.post("/v1/availability", async (request, reply) => {
    if (!bearerMatches(header(request.headers.authorization), config.serviceSecret)) {
      return reply.code(401).header("www-authenticate", "Bearer").send({ error: "unauthorized" });
    }
    try {
      const parsed = parseAvailabilityRequest({
        modeHeader: header(request.headers["x-hummingbird-mode"]),
        paramsHeader: header(request.headers["x-hummingbird-params"]),
        body: request.body,
      });
      return reply.code(200).type("application/json; charset=utf-8").send(
        decideAvailability(config.operation, parsed.params),
      );
    } catch (error) {
      if (error instanceof RequestError) {
        return reply.code(error.statusCode).type("application/json; charset=utf-8").send({ error: error.message });
      }
      throw error;
    }
  });

  function missingLink(reply: FastifyReply) {
    return reply
      .code(400)
      .type("text/html; charset=utf-8")
      .send(renderMissingLinkPage(indexHtml, config.offerPageUrl));
  }

  function notFound(reply: FastifyReply) {
    return reply.code(404).type("text/html; charset=utf-8").send(renderNotFoundPage(indexHtml));
  }

  function sessionFor(request: { headers: { cookie?: string | undefined } }) {
    return store.session(sessionTokenFromCookie(request.headers.cookie));
  }

  function renderUpload(reply: FastifyReply, rawUrl?: string) {
    return reply
      .type("text/html; charset=utf-8")
      .send(
        renderAppPage(
          indexHtml,
          uploadPageState(catalog, config.offerPageUrl),
          rawUrl === undefined ? undefined : pathOnly(rawUrl),
        ),
      );
  }

  function renderChecking(reply: FastifyReply, pending: PendingSubmission, cleanPath?: string) {
    return reply
      .type("text/html; charset=utf-8")
      .send(
        renderAppPage(
          indexHtml,
          checkingPageState(catalog, pending, config.offerPageUrl),
          cleanPath,
        ),
      );
  }

  function renderUseUnavailable(reply: FastifyReply, cleanPath?: string) {
    return reply
      .type("text/html; charset=utf-8")
      .send(
        renderAppPage(
          indexHtml,
          useUnavailablePageState(config.offerPageUrl),
          cleanPath,
        ),
      );
  }

  function renderJob(
    reply: FastifyReply,
    job: Job,
    screen: "queued" | "generating" | "repeat",
    cleanPath?: string,
  ) {
    return reply
      .type("text/html; charset=utf-8")
      .send(renderAppPage(indexHtml, jobPageState(catalog, job, screen), cleanPath));
  }

  function renderCurrentJob(reply: FastifyReply, job: Job, cleanPath?: string) {
    if (job.state === "queued") return renderJob(reply, job, "queued", cleanPath);
    if (job.state === "generating") return renderJob(reply, job, "generating", cleanPath);
    // ready, failed, expired and deleted screens arrive with later PRs.
    return notFound(reply);
  }

  function renderSession(reply: FastifyReply, session: UseSession) {
    const job = store.activeJobForCode(session.code);
    if (job !== undefined) {
      return renderCurrentJob(reply, job, `/?job_token=${encodeURIComponent(job.token)}`);
    }
    const pending = store.pendingForSession(session);
    if (pending !== undefined && pending.state === "checking") {
      return renderChecking(reply, pending);
    }
    if (pending !== undefined && pending.state === "refused") {
      return renderUseUnavailable(reply, "/");
    }
    return renderUpload(reply);
  }

  function openUseLink(
    request: { headers: { cookie?: string | undefined } },
    reply: FastifyReply,
    code: string,
    rawUrl: string,
  ) {
    const existing = sessionFor(request);
    let session: UseSession;
    if (existing !== undefined && existing.code === code) {
      session = existing;
    } else {
      session = store.createSession(code);
      reply.header("set-cookie", sessionCookie(session.token));
    }
    const cleanPath = pathOnly(rawUrl);
    const job = store.activeJobForCode(code);
    if (job !== undefined) {
      return renderJob(reply, job, "repeat", cleanPath);
    }
    const pending = store.pendingForSession(session);
    if (pending !== undefined && pending.state === "checking") {
      return renderChecking(reply, pending, cleanPath);
    }
    if (pending !== undefined && pending.state === "refused") {
      return renderUseUnavailable(reply, cleanPath);
    }
    return renderUpload(reply, rawUrl);
  }

  app.get("/", async (request, reply) => {
    noStore(reply);
    const rawUrl = request.raw.url ?? "";
    const pendingToken = readQueryToken(rawUrl, "pending") ?? readQueryToken(rawUrl, "pending_token");
    if (pendingToken !== undefined) {
      const pending = store.pendingByToken(pendingToken);
      if (pending !== undefined && pending.state === "checking") {
        return renderChecking(reply, pending);
      }
      const useCode = readUseCode(rawUrl);
      if (useCode.kind === "valid") return openUseLink(request, reply, useCode.code, rawUrl);
      if (useCode.kind === "invalid") return missingLink(reply);
      const session = sessionFor(request);
      if (session !== undefined) return renderSession(reply, session);
      return notFound(reply);
    }

    const jobToken = readQueryToken(rawUrl, "job_token");
    if (jobToken !== undefined) {
      const job = store.jobByToken(jobToken);
      if (job !== undefined) return renderCurrentJob(reply, job);
      return notFound(reply);
    }

    const useCode = readUseCode(rawUrl);
    if (useCode.kind === "valid") return openUseLink(request, reply, useCode.code, rawUrl);
    if (useCode.kind === "invalid") return missingLink(reply);

    const session = sessionFor(request);
    if (session !== undefined) return renderSession(reply, session);
    return missingLink(reply);
  });

  app.post("/v1/submissions", async (request, reply) => {
    noStore(reply);
    const session = sessionFor(request);
    if (session === undefined) {
      return reply.code(401).send({ status: "refused", error: "no active use" });
    }
    const job = store.activeJobForCode(session.code);
    if (job !== undefined) {
      return reply.code(200).send({
        status: "repeat",
        job_token: job.token,
        preview: job.preview,
      });
    }
    const existing = store.pendingForSession(session);
    if (existing !== undefined && existing.state === "checking") {
      return reply.code(200).send({
        status: "checking",
        pending_token: existing.token,
        preview: existing.preview,
      });
    }
    if (existing !== undefined && existing.state === "refused") {
      return reply.code(200).send({
        status: "use_unavailable",
        offer_url: config.offerPageUrl,
      });
    }
    const input = parseSubmissionInput(request.body);
    const result = await validateSubmission(input, { detector });
    if (!result.ok) {
      return reply.code(400).send({ status: "rejected", banner: result.banner });
    }
    const pending = store.createPending(
      session,
      {
        name: result.value.name,
        storyline: result.value.storyline,
        style: result.value.style,
        layout: result.value.layout,
      },
      newHoldIdempotencyKey(),
    );
    startHold(pending);
    return reply.code(201).send({
      status: "checking",
      pending_token: pending.token,
      preview: pending.preview,
    });
  });

  app.get("/v1/status", async (request, reply) => {
    noStore(reply);
    const rawUrl = request.raw.url;
    const pendingToken = readQueryToken(rawUrl, "pending_token");
    if (pendingToken !== undefined) {
      const pending = store.pendingByToken(pendingToken);
      if (pending !== undefined && pending.state === "checking") {
        return reply.code(200).send({ state: pending.state });
      }
    }
    const jobToken = readQueryToken(rawUrl, "job_token");
    if (jobToken !== undefined) {
      const job = store.jobByToken(jobToken);
      if (job !== undefined) {
        return reply.code(200).send({ state: job.state });
      }
    }
    return reply.code(404).send({ error: "not found" });
  });

  app.register(fastifyStatic, {
    root: buyerDistDir,
    prefix: "/",
    index: "index.html",
  });

  return app;
}
