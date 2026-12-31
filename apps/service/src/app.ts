import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import {
  bearerMatches,
  decideAvailability,
  parseAvailabilityRequest,
  RequestError,
} from "./availability.js";
import type { ServiceConfig } from "./config.js";

export function defaultBuyerDistDir(): string {
  return fileURLToPath(new URL("../../buyer/dist/", import.meta.url));
}

export interface BuildAppOptions {
  buyerDistDir?: string;
}

function header(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function buildApp(config: ServiceConfig, options: BuildAppOptions = {}): FastifyInstance {
  const buyerDistDir = options.buyerDistDir ?? defaultBuyerDistDir();
  if (!existsSync(join(buyerDistDir, "index.html"))) {
    throw new Error(`Buyer page build not found at ${buyerDistDir}. Run "bun run build" first.`);
  }

  const app = Fastify({ logger: false });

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

  app.register(fastifyStatic, {
    root: buyerDistDir,
    prefix: "/",
    index: "index.html",
  });

  return app;
}
