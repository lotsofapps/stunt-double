// SD-IN-03 integration: the page offers only the v1 layout and style catalog,
// and the service accepts only catalog members before any hold.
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

const LAYOUTS = ["High-Fashion Gloss", "Indie Film Zine"] as const;
const STYLES = ["K-Pop Star for a Day", "90s Hong Kong Cinema", "Paris Fashion Week"] as const;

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
  const opened = await openUseLink(service.url, `catalog-code-${randomUUID()}`);
  expect(opened.response.status).toBe(200);
  return opened.cookie;
}

async function submit(
  cookie: string,
  fields: { layout?: string | undefined; style?: string | undefined },
) {
  return submitRaw(service.url, cookie, submissionBody([sally], fields));
}

describe("SD-IN-03 layout and style catalog", () => {
  test("the upload page bootstrap lists exactly the v1 catalog", async () => {
    const opened = await openUseLink(service.url, `catalog-view-${randomUUID()}`);
    expect(opened.response.status).toBe(200);
    const bootstrap = extractBootstrap(opened.html);
    expect(bootstrap.screen).toBe("upload");
    expect(bootstrap.catalog).toEqual({ layouts: [...LAYOUTS], styles: [...STYLES] });
    expect(bootstrap.limits).toEqual({
      name: 40,
      storyline: 300,
      photos: { min: 1, max: 3, maxBytes: 10_485_760 },
    });
    expect(spy.calls).toHaveLength(0);
  });

  test("accepts every catalog layout and style combination", async () => {
    for (const layout of LAYOUTS) {
      for (const style of STYLES) {
        const result = await submit(await freshSession(), { layout, style });
        expect(result.response.status).toBe(201);
        expect(result.body.status).toBe("checking");
        expect(result.body.preview).toEqual({ name: "", storyline: "", style, layout });
      }
    }
    await spy.waitForCalls(6);
    expect(spy.calls).toHaveLength(6);
  });

  test("rejects a missing layout or style", async () => {
    const expected = {
      title: "Pick a look and a layout.",
      body: "Choose one look and one layout to make your issue.",
    };
    const noLayout = await submit(await freshSession(), { style: STYLES[0] });
    expect(noLayout.response.status).toBe(400);
    expect(noLayout.body).toEqual({ status: "rejected", banner: expected });

    const noStyle = await submit(await freshSession(), { layout: LAYOUTS[0] });
    expect(noStyle.response.status).toBe(400);
    expect(noStyle.body).toEqual({ status: "rejected", banner: expected });

    const neither = await submit(await freshSession(), {});
    expect(neither.response.status).toBe(400);
    expect(neither.body).toEqual({ status: "rejected", banner: expected });
    expect(spy.calls).toHaveLength(0);
  });

  test("rejects an unknown layout or style and leaves the session usable", async () => {
    const cookie = await freshSession();

    const badLayout = await submit(cookie, { layout: "Comic Book", style: STYLES[0] });
    expect(badLayout.response.status).toBe(400);
    expect(badLayout.body).toEqual({
      status: "rejected",
      banner: {
        title: "That layout isn't available.",
        body: "Choose one of the layouts on the page.",
      },
    });

    const badStyle = await submit(cookie, { layout: LAYOUTS[0], style: "Manga Ink" });
    expect(badStyle.response.status).toBe(400);
    expect(badStyle.body).toEqual({
      status: "rejected",
      banner: {
        title: "That look isn't available.",
        body: "Choose one of the looks on the page.",
      },
    });

    const good = await submit(cookie, { layout: LAYOUTS[1], style: STYLES[2] });
    expect(good.response.status).toBe(201);
    expect(good.body.preview).toEqual({
      name: "",
      storyline: "",
      layout: LAYOUTS[1],
      style: STYLES[2],
    });
    await spy.waitForCalls(1);
    expect(spy.calls).toHaveLength(1);
  });
});
