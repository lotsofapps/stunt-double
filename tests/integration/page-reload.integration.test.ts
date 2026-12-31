// SD-HB-02 integration: loading and reloading the upload page never calls the
// Hummingbird Usage API.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ensureBuilt, startService, type RunningService } from "./helpers.js";
import { extractBootstrap, openUseLink, startUsageSpy, type UsageSpy } from "./intake-helpers.js";

let spy: UsageSpy;
let service: RunningService;

beforeAll(async () => {
  await ensureBuilt();
  spy = startUsageSpy();
  service = await startService({ HUMMINGBIRD_USAGE_API_BASE_URL: spy.url });
}, 240_000);

afterAll(async () => {
  if (service) await service.stop();
  if (spy) await spy.stop();
}, 10_000);

describe("SD-HB-02 upload page load and reload", () => {
  test("opening the use link and reloading it four times makes no Usage API call", async () => {
    const opened = await openUseLink(service.url, "reload-use-code-5a1d");
    expect(opened.response.status).toBe(200);
    expect(extractBootstrap(opened.html).screen).toBe("upload");
    expect(spy.calls).toHaveLength(0);

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const reloaded = await fetch(`${service.url}/`, {
        headers: { cookie: opened.cookie },
      });
      expect(reloaded.status).toBe(200);
      const html = await reloaded.text();
      expect(extractBootstrap(html).screen).toBe("upload");
      expect(html).not.toContain("hb_use");
      expect(spy.calls).toHaveLength(0);
    }
  });

  test("a bare reload without the cookie is refused and makes no Usage API call", async () => {
    const response = await fetch(`${service.url}/`, { redirect: "manual" });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain("Link not recognised");
    expect(spy.calls).toHaveLength(0);
  });

  test("the service logs no hb_use query or code", () => {
    const logs = service.logs();
    expect(logs).not.toContain("hb_use");
    expect(logs).not.toContain("reload-use-code-5a1d");
  });
});
