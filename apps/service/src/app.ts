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
  IntakeStore,
  pathOnly,
  readQueryToken,
  readUseCode,
  sessionCookie,
  sessionTokenFromCookie,
} from "./intake.js";
import {
  checkingPageState,
  renderAppPage,
  renderMissingLinkPage,
  renderNotFoundPage,
  uploadPageState,
} from "./page.js";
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
  store?: IntakeStore;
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
  const store = options.store ?? new IntakeStore();

  const app = Fastify({ logger: false, bodyLimit: 64 * 1024 * 1024 });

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

  function openUseLink(reply: FastifyReply, code: string, rawUrl: string | undefined) {
    const session = store.createSession(code);
    reply.header("set-cookie", sessionCookie(session.token));
    return reply
      .type("text/html; charset=utf-8")
      .send(renderAppPage(indexHtml, uploadPageState(catalog), pathOnly(rawUrl)));
  }

  function sessionFor(request: { headers: { cookie?: string | undefined } }) {
    return store.session(sessionTokenFromCookie(request.headers.cookie));
  }

  app.get("/", async (request, reply) => {
    noStore(reply);
    const rawUrl = request.raw.url;
    const pendingToken = readQueryToken(rawUrl, "pending");
    if (pendingToken !== undefined) {
      const pending = store.pendingByToken(pendingToken);
      if (pending !== undefined && pending.state === "checking") {
        return reply
          .type("text/html; charset=utf-8")
          .send(renderAppPage(indexHtml, checkingPageState(catalog, pending)));
      }
      const useCode = readUseCode(rawUrl);
      if (useCode.kind === "valid") return openUseLink(reply, useCode.code, rawUrl);
      if (useCode.kind === "invalid") return missingLink(reply);
      return reply.code(404).type("text/html; charset=utf-8").send(renderNotFoundPage(indexHtml));
    }

    const useCode = readUseCode(rawUrl);
    if (useCode.kind === "valid") return openUseLink(reply, useCode.code, rawUrl);
    if (useCode.kind === "invalid") return missingLink(reply);

    const session = sessionFor(request);
    if (session !== undefined) {
      const pending = store.pendingForSession(session);
      if (pending !== undefined && pending.state === "checking") {
        return reply
          .type("text/html; charset=utf-8")
          .send(renderAppPage(indexHtml, checkingPageState(catalog, pending)));
      }
      return reply
        .type("text/html; charset=utf-8")
        .send(renderAppPage(indexHtml, uploadPageState(catalog)));
    }
    return missingLink(reply);
  });

  app.post("/v1/submissions", async (request, reply) => {
    noStore(reply);
    const session = sessionFor(request);
    if (session === undefined) {
      return reply.code(401).send({ status: "refused", error: "no active use" });
    }
    const existing = store.pendingForSession(session);
    if (existing !== undefined) {
      return reply.code(200).send({
        status: "checking",
        pending_token: existing.token,
        preview: existing.preview,
      });
    }
    const input = parseSubmissionInput(request.body);
    const result = await validateSubmission(input, { detector });
    if (!result.ok) {
      return reply.code(400).send({ status: "rejected", banner: result.banner });
    }
    const pending = store.createPending(session, {
      name: result.value.name,
      storyline: result.value.storyline,
      style: result.value.style,
      layout: result.value.layout,
    });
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
    // Job tokens arrive with the job store in a later PR; until then they are
    // unknown and refused like any other token.
    return reply.code(404).send({ error: "not found" });
  });

  app.register(fastifyStatic, {
    root: buyerDistDir,
    prefix: "/",
    index: "index.html",
  });

  return app;
}
