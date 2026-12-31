// SD-IN-04 integration: optional name (40) and storyline (300) limits, and
// text kept as text through storage and the checking page.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ensureBuilt, startService, type RunningService } from "./helpers.js";
import {
  extractBootstrap,
  fixtureBytes,
  openUseLink,
  startUsageSpy,
  submissionBody,
  submitRaw,
  type UsageSpy,
} from "./intake-helpers.js";

const FIELDS = { layout: "High-Fashion Gloss", style: "K-Pop Star for a Day" };

let spy: UsageSpy;
let service: RunningService;
let sally: Uint8Array;

beforeAll(async () => {
  await ensureBuilt();
  sally = await fixtureBytes("sally-ride.jpg");
  spy = startUsageSpy();
  service = await startService({ HUMMINGBIRD_USAGE_API_BASE_URL: spy.url });
}, 240_000);

afterAll(async () => {
  if (service) await service.stop();
  if (spy) await spy.stop();
}, 10_000);

beforeEach(() => {
  spy.reset();
});

async function freshSession(): Promise<string> {
  const opened = await openUseLink(service.url, `text-code-${randomUUID()}`);
  expect(opened.response.status).toBe(200);
  return opened.cookie;
}

async function submit(cookie: string, name?: string, storyline?: string) {
  const fields: Record<string, string> = { ...FIELDS };
  if (name !== undefined) fields["name"] = name;
  if (storyline !== undefined) fields["storyline"] = storyline;
  return submitRaw(service.url, cookie, submissionBody([sally], fields));
}

describe("SD-IN-04 optional name and storyline", () => {
  test("accepts omitted or empty name and storyline", async () => {
    const omitted = await submit(await freshSession());
    expect(omitted.response.status).toBe(201);
    expect(omitted.body.preview).toEqual({ ...FIELDS, name: "", storyline: "" });

    const empty = await submit(await freshSession(), "", "");
    expect(empty.response.status).toBe(201);
    expect(empty.body.preview).toEqual({ ...FIELDS, name: "", storyline: "" });
    await spy.waitForCalls(2);
    expect(spy.calls).toHaveLength(2);
  });

  test("accepts 40 name characters and 300 storyline characters", async () => {
    const name = "N".repeat(40);
    const storyline = "S".repeat(300);
    const result = await submit(await freshSession(), name, storyline);
    expect(result.response.status).toBe(201);
    expect(result.body.preview).toEqual({ ...FIELDS, name, storyline });
    await spy.waitForCalls(1);
    expect(spy.calls).toHaveLength(1);
  });

  test("counts characters as code points for the limits", async () => {
    const emojiName = "😀".repeat(40);
    const accepted = await submit(await freshSession(), emojiName, "é".repeat(300));
    expect(accepted.response.status).toBe(201);
    expect(accepted.body.preview).toEqual({
      ...FIELDS,
      name: emojiName,
      storyline: "é".repeat(300),
    });

    const tooLongName = await submit(await freshSession(), "😀".repeat(41), "");
    expect(tooLongName.response.status).toBe(400);
    expect(tooLongName.body).toEqual({
      status: "rejected",
      banner: {
        title: "Your name is too long.",
        body: "Keep the name to 40 characters or fewer.",
      },
    });

    const tooLongStory = await submit(await freshSession(), "", "é".repeat(301));
    expect(tooLongStory.response.status).toBe(400);
    expect(tooLongStory.body).toEqual({
      status: "rejected",
      banner: {
        title: "Your storyline is too long.",
        body: "Keep the storyline to 300 characters or fewer.",
      },
    });
    await spy.waitForCalls(1);
    expect(spy.calls).toHaveLength(1);
  });

  test("rejects a 41-character name and a 301-character storyline", async () => {
    const name = await submit(await freshSession(), "N".repeat(41), "");
    expect(name.response.status).toBe(400);
    expect(name.body).toEqual({
      status: "rejected",
      banner: {
        title: "Your name is too long.",
        body: "Keep the name to 40 characters or fewer.",
      },
    });

    const storyline = await submit(await freshSession(), "", "S".repeat(301));
    expect(storyline.response.status).toBe(400);
    expect(storyline.body).toEqual({
      status: "rejected",
      banner: {
        title: "Your storyline is too long.",
        body: "Keep the storyline to 300 characters or fewer.",
      },
    });
    expect(spy.calls).toHaveLength(0);
  });

  test("keeps markup and template text literal on the checking page", async () => {
    const name = "<b>Bold</b>";
    const storyline = `<script>alert("x")</script> & {{cover}}`;
    const cookie = await freshSession();
    const result = await submit(cookie, name, storyline);
    expect(result.response.status).toBe(201);
    const token: string = result.body.pending_token;

    const page = await fetch(`${service.url}/?pending=${token}`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).not.toContain("<b>Bold</b>");
    expect(html).not.toContain(`<script>alert("x")</script>`);
    expect(html).not.toContain(`alert("x")</script>`);
    const bootstrap = extractBootstrap(html);
    expect(bootstrap.screen).toBe("checking");
    expect(bootstrap.preview).toEqual({ ...FIELDS, name, storyline });
    await spy.waitForCalls(1);
    expect(spy.calls).toHaveLength(1);
  });
});
