// Buyer page shell served by the same built service as the API.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ensureBuilt, startService, type RunningService } from "./helpers.js";
import { openUseLink } from "./intake-helpers.js";

let service: RunningService;

beforeAll(async () => {
  await ensureBuilt();
  service = await startService();
}, 240_000);

afterAll(async () => {
  if (service) await service.stop();
}, 10_000);

describe("buyer page shell", () => {
  test("GET / with a valid use link returns the built page and its assets", async () => {
    const opened = await openUseLink(service.url, "buyer-page-code-01");
    const page = opened.response;
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type") ?? "").toContain("text/html");
    const html = opened.html;
    expect(html).toContain('<div id="root"></div>');
    expect(html).toContain("<title>Stunt Double</title>");

    const scriptMatch = /<script[^>]*src="([^"]+\.js)"/.exec(html);
    const styleMatch = /<link[^>]*href="([^"]+\.css)"/.exec(html);
    expect(scriptMatch?.[1]).toBeDefined();
    expect(styleMatch?.[1]).toBeDefined();

    const script = await fetch(`${service.url}${scriptMatch?.[1] ?? ""}`);
    expect(script.status).toBe(200);
    const js = await script.text();
    for (const marker of ["Stunt", "Double", "wordmark", "topbar", "shell-main"]) {
      expect(js).toContain(marker);
    }
    expect(js).not.toContain("fraunces");
    expect(js).not.toContain("fonts.googleapis");

    const style = await fetch(`${service.url}${styleMatch?.[1] ?? ""}`);
    expect(style.status).toBe(200);
    const css = await style.text();
    expect(css).toMatch(/--ink:\s*#1d1d26/i);
    expect(css).toMatch(/--ink-muted:\s*#4c4f5c/i);
    expect(css).toMatch(/--accent:\s*#8a1c46/i);
    expect(css).toMatch(/--accent-text:\s*#7a1c40/i);
    expect(css).toMatch(/--ground-warm-top-left:\s*#e5dad0/i);
    expect(css).toMatch(/--ground-cool-top-right:\s*#c3cfe7/i);
    expect(css).toContain("Fraunces");
    expect(css).toContain("Outfit");
    expect(css).toMatch(/@media[^{]*(1024px|min-width)/);
    expect(css).toMatch(/@media[^{]*(761px|min-width)/);
    expect(css).toMatch(/prefers-reduced-motion/i);
    expect(css).not.toMatch(/@import\s+url\(/i);
  });
});
