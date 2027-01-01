import { join } from "node:path";
import { ROOT } from "./helpers.js";

export interface UsageCall {
  method: string;
  url: string;
  body: string;
}

export interface UsageSpy {
  url: string;
  calls: UsageCall[];
  reset: () => void;
  waitForCalls: (expected: number, timeoutMs?: number) => Promise<UsageCall[]>;
  stop: () => Promise<void>;
}

// A Usage API stand-in that records every call and never answers. An accepted
// submission sends one hold; it stays on 02b-checking for the whole test.
export function startUsageSpy(): UsageSpy {
  const calls: UsageCall[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      calls.push({ method: request.method, url: request.url, body: await request.text() });
      return new Promise<Response>(() => {});
    },
  });
  return {
    url: `http://127.0.0.1:${server.port}`,
    calls,
    reset: () => {
      calls.length = 0;
    },
    waitForCalls: async (expected: number, timeoutMs = 5000) => {
      const deadline = Date.now() + timeoutMs;
      while (calls.length < expected && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      return calls;
    },
    stop: async () => {
      await server.stop(true);
    },
  };
}

const IMAGES = join(ROOT, "tests/fixtures/images");

export async function fixtureBytes(name: string): Promise<Uint8Array> {
  return new Uint8Array(await Bun.file(join(IMAGES, name)).arrayBuffer());
}

export function padTo(bytes: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  out.set(bytes.subarray(0, Math.min(bytes.length, size)));
  return out;
}

export function base64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

export interface OpenedUseLink {
  response: Response;
  html: string;
  cookie: string;
  setCookie: string;
}

export async function openUseLink(serviceUrl: string, code: string): Promise<OpenedUseLink> {
  const response = await fetch(`${serviceUrl}/?hb_use=${encodeURIComponent(code)}`, {
    redirect: "manual",
  });
  const html = await response.text();
  const setCookie = response.headers.get("set-cookie") ?? "";
  return {
    response,
    html,
    cookie: setCookie.split(";")[0] ?? "",
    setCookie,
  };
}

export interface SubmitFields {
  layout?: string | undefined;
  style?: string | undefined;
  name?: string | undefined;
  storyline?: string | undefined;
}

export function submissionBody(
  photos: Uint8Array[] | string[],
  fields: SubmitFields = {},
): Record<string, unknown> {
  const encoded = photos.map((photo) =>
    typeof photo === "string"
      ? { data_base64: photo }
      : { data_base64: base64(photo), type: "image/jpeg", name: "selfie.jpg" },
  );
  const body: Record<string, unknown> = { photos: encoded };
  if (fields.layout !== undefined) body["layout"] = fields.layout;
  if (fields.style !== undefined) body["style"] = fields.style;
  if (fields.name !== undefined) body["name"] = fields.name;
  if (fields.storyline !== undefined) body["storyline"] = fields.storyline;
  return body;
}

export async function submitRaw(
  serviceUrl: string,
  cookie: string | undefined,
  body: unknown,
): Promise<{ response: Response; body: any }> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (cookie !== undefined) headers["cookie"] = cookie;
  const response = await fetch(`${serviceUrl}/v1/submissions`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text;
  }
  return { response, body: parsed };
}

export interface PageBootstrap {
  screen: string;
  catalog?: { layouts: string[]; styles: string[] };
  limits?: {
    name: number;
    storyline: number;
    photos: { min: number; max: number; maxBytes: number };
  };
  pendingToken?: string;
  jobToken?: string;
  offerUrl?: string;
  preview?: { name: string; storyline: string; style: string; layout: string };
}

export function extractBootstrap(html: string): PageBootstrap {
  const match = /window\.__SD_STATE__=(.*?);<\/script>/s.exec(html);
  if (match?.[1] === undefined) {
    throw new Error("bootstrap state not found in page HTML");
  }
  return JSON.parse(match[1]) as PageBootstrap;
}
