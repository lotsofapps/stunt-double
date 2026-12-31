// Upload page behaviour in a real browser: controls, slot rules, client
// prechecks, the server rejection banner, and the 02b-checking screen.
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import { ensureBuilt, ROOT, startService, type RunningService } from "../integration/helpers.js";
import { startUsageSpy, type UsageSpy } from "../integration/intake-helpers.js";
import { launchBrowser } from "./browser.js";

const IMAGES = join(ROOT, "tests/fixtures/images");
const SALLY = join(IMAGES, "sally-ride.jpg");
const MAE = join(IMAGES, "mae-jemison.jpg");
const NEIL = join(IMAGES, "neil-armstrong.jpg");
const TWO_FACES = join(IMAGES, "two-faces.jpg");
const CORRUPT = join(IMAGES, "corrupt.jpg");

let browser: Browser;
let spy: UsageSpy;
let service: RunningService;
let page: Page | undefined;

beforeAll(async () => {
  await ensureBuilt();
  spy = startUsageSpy();
  service = await startService({ HUMMINGBIRD_USAGE_API_BASE_URL: spy.url });
  browser = await launchBrowser();
}, 240_000);

afterEach(async () => {
  if (page !== undefined) {
    await page.close();
    page = undefined;
  }
});

afterAll(async () => {
  if (browser) await browser.close();
  if (service) await service.stop();
  if (spy) await spy.stop();
}, 20_000);

async function openUpload(): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const newPage = await context.newPage();
  const response = await newPage.goto(
    `${service.url}/?hb_use=upload-ui-${randomUUID()}`,
    { waitUntil: "networkidle" },
  );
  expect(response?.status()).toBe(200);
  await newPage.locator(".upload-screen").waitFor();
  page = newPage;
  return newPage;
}

async function pickFile(target: Page, slot: number, files: string | { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
  await target.locator(`input[data-slot="${slot}"]`).setInputFiles(files);
}

async function bannerTexts(target: Page): Promise<{ title: string; body: string }> {
  const banner = target.locator(".banner");
  await banner.waitFor();
  return {
    title: await banner.locator(".t").innerText(),
    body: await banner.locator(".b").innerText(),
  };
}

describe("upload page controls and catalog", () => {
  test("shows the named controls, catalog radio groups, and defaults", async () => {
    const target = await openUpload();
    expect(await target.locator(".topbar .now").innerText()).toBe("Your cover");
    expect(await target.locator("h1").innerText()).toBe("Put yourself on the cover.");
    expect(await target.locator(".lede").innerText()).toBe(
      "Add 1–3 selfies. The look and layout you pick show up on this cover.",
    );

    const lookRadios = target.locator('#look-picker [role="radio"]');
    expect(await lookRadios.count()).toBe(3);
    expect(await lookRadios.locator(".card-name").allInnerTexts()).toEqual([
      "K-Pop Star for a Day",
      "90s Hong Kong Cinema",
      "Paris Fashion Week",
    ]);
    expect(await lookRadios.nth(0).getAttribute("aria-checked")).toBe("true");

    const layoutRadios = target.locator('#layout-picker [role="radio"]');
    expect(await layoutRadios.count()).toBe(2);
    expect(await layoutRadios.locator(".card-name").allInnerTexts()).toEqual([
      "High-Fashion Gloss",
      "Indie Film Zine",
    ]);
    expect(await layoutRadios.nth(0).getAttribute("aria-checked")).toBe("true");
    expect(await layoutRadios.locator(".card-sub").allInnerTexts()).toEqual([
      "Full-bleed cover",
      "Wide stills and captions",
    ]);

    const coverClass = await target.locator(".stage .cover").getAttribute("class");
    expect(coverClass).toContain("gloss");
    expect(coverClass).toContain("style-kpop");
    expect(await target.locator(".cover-hit").innerText()).toContain("Add your photo");
    expect(await target.locator("#look-picker .check").count()).toBe(1);
    expect(await target.locator("#layout-picker .check").count()).toBe(1);

    expect(await target.getByRole("button", { name: "Add photo 2" }).isVisible()).toBe(true);
    expect(await target.getByRole("button", { name: "Add photo 3" }).isVisible()).toBe(true);
    expect(await target.getByRole("button", { name: "Make my issue" }).isEnabled()).toBe(true);

    expect(await target.locator("#name-on-cover").getAttribute("placeholder")).toBe("Add a name");
    expect(await target.locator("#name-on-cover").getAttribute("maxlength")).toBeNull();
    expect(await target.locator("#storyline").getAttribute("placeholder")).toBe(
      "An occasion or a short story, if you like",
    );
    expect(await target.locator("#storyline").getAttribute("maxlength")).toBeNull();
    expect(await target.locator(".storybox .counter").allInnerTexts()).toEqual([
      "0 of 40",
      "0 of 300",
    ]);
    expect(await target.locator(".hint").innerText()).toBe(
      "One face per photo, just you. JPEG, PNG or WebP, up to 10 MB each.",
    );
    expect(await target.locator(".fine").innerText()).toBe(
      "We check your photos first. Your use is only held once they pass.",
    );
  });

  test("radio groups change the preview with click and arrow keys", async () => {
    const target = await openUpload();
    const lookRadios = target.locator('#look-picker [role="radio"]');
    await lookRadios.nth(0).focus();
    await target.keyboard.press("ArrowRight");
    expect(await lookRadios.nth(0).getAttribute("aria-checked")).toBe("false");
    expect(await lookRadios.nth(1).getAttribute("aria-checked")).toBe("true");
    expect(await target.locator(".stage .cover").getAttribute("class")).toContain("style-hk");

    await target.locator('#layout-picker [role="radio"]').nth(1).click();
    expect(
      await target.locator('#layout-picker [role="radio"]').nth(1).getAttribute("aria-checked"),
    ).toBe("true");
    const coverClass = await target.locator(".stage .cover").getAttribute("class");
    expect(coverClass).toContain("zine");
    expect(coverClass).toContain("style-hk");
  });

  test("counters count code points as the buyer types", async () => {
    const target = await openUpload();
    await target.locator("#name-on-cover").fill("😀");
    const story = "<script>window.__pwned=1</script>{{say}}";
    await target.locator("#storyline").fill(story);
    expect(await target.locator(".storybox .counter").allInnerTexts()).toEqual([
      "1 of 40",
      `${Array.from(story).length} of 300`,
    ]);
    expect(await target.locator(".stage .starline").innerText()).toContain("Starring 😀");
  });
});

describe("photo slots", () => {
  test("the cover is replace-only; extra photos replace and remove in order", async () => {
    const target = await openUpload();

    await pickFile(target, 1, SALLY);
    await target.locator(".replacepill").waitFor();
    expect(await target.locator(".replacepill").innerText()).toBe("Replace cover photo");
    expect(await target.locator(".cover-hit").count()).toBe(0);
    expect(await target.locator(".stage .cover img").count()).toBe(1);
    expect(await target.locator(".stage button", { hasText: "Remove" }).count()).toBe(0);
    expect(await target.locator(".stage [aria-label^='Remove']").count()).toBe(0);

    // Replacing the cover keeps one photo and the same single Replace pill.
    await pickFile(target, 1, MAE);
    expect(await target.locator(".stage .cover img").count()).toBe(1);
    expect(await target.locator(".replacepill").count()).toBe(1);
    expect(await target.locator(".slotacts").count()).toBe(0);

    await pickFile(target, 2, MAE);
    await target.locator('[aria-label="Replace photo 2"]').waitFor();
    expect(await target.locator('[aria-label="Remove photo 2"]').isVisible()).toBe(true);
    expect(await target.getByRole("button", { name: "Add photo 3" }).isVisible()).toBe(true);

    await pickFile(target, 3, NEIL);
    await target.locator('[aria-label="Replace photo 3"]').waitFor();
    expect(await target.locator('[aria-label="Remove photo 3"]').isVisible()).toBe(true);
    expect(await target.locator(".tuck-add").count()).toBe(0);
    expect(await target.locator(".tuck img").count()).toBe(2);

    // Replace photo 2: still two extra photos, no third slot appears.
    await pickFile(target, 2, SALLY);
    expect(await target.locator(".tuck img").count()).toBe(2);
    expect(await target.locator('[aria-label="Replace photo 3"]').count()).toBe(1);

    // Remove photo 2: photo 3 moves into slot 2, and Add photo 3 returns.
    await target.locator('[aria-label="Remove photo 2"]').click();
    await target.getByRole("button", { name: "Add photo 3" }).waitFor();
    expect(await target.locator(".tuck img").count()).toBe(1);
    expect(await target.locator('[aria-label="Replace photo 2"]').count()).toBe(1);
    expect(await target.locator('[aria-label="Remove photo 2"]').count()).toBe(1);
    expect(await target.locator('[aria-label="Replace photo 3"]').count()).toBe(0);
    expect(await target.locator('[aria-label="Remove photo 3"]').count()).toBe(0);

    // Remove the remaining extra: both add buttons are back and the cover stays.
    await target.locator('[aria-label="Remove photo 2"]').click();
    await target.getByRole("button", { name: "Add photo 2" }).waitFor();
    expect(await target.getByRole("button", { name: "Add photo 3" }).isVisible()).toBe(true);
    expect(await target.locator(".tuck img").count()).toBe(0);
    expect(await target.locator(".replacepill").count()).toBe(1);
  });
});

describe("banners and rejection", () => {
  test("zero photos shows one banner and keeps the cover fillable", async () => {
    const target = await openUpload();
    await target.getByRole("button", { name: "Make my issue" }).click();
    expect(await target.locator(".banner").count()).toBe(1);
    expect(await bannerTexts(target)).toEqual({
      title: "Add your cover photo first.",
      body: "Photo 1 goes on the cover. Tap the cover to add a selfie, then tap Make my issue.",
    });
    expect(await target.locator(".cover-hit").isVisible()).toBe(true);
    expect(spy.calls).toHaveLength(0);
  });

  test("client prechecks show one banner, leave the slot unchanged, and clear on a good file", async () => {
    const target = await openUpload();

    await pickFile(target, 1, {
      name: "doc.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\nnot an image\n"),
    });
    expect(await bannerTexts(target)).toEqual({
      title: "Photo 1 isn't an image.",
      body: "Use a JPEG, PNG or WebP selfie for photo 1.",
    });
    expect(await target.locator(".banner").count()).toBe(1);
    expect(await target.locator(".cover-hit").isVisible()).toBe(true);
    expect(await target.locator(".replacepill").count()).toBe(0);

    const corrupt = await Bun.file(CORRUPT).arrayBuffer();
    await pickFile(target, 1, {
      name: "corrupt.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from(corrupt),
    });
    expect(await bannerTexts(target)).toEqual({
      title: "Photo 1 can't be opened.",
      body: "The file looks damaged. Choose another photo for photo 1.",
    });
    expect(await target.locator(".banner").count()).toBe(1);
    expect(await target.locator(".replacepill").count()).toBe(0);

    const tooBig = Buffer.alloc(10_485_761);
    tooBig.set([0xff, 0xd8, 0xff], 0);
    await pickFile(target, 1, { name: "big.jpg", mimeType: "image/jpeg", buffer: tooBig });
    expect(await bannerTexts(target)).toEqual({
      title: "Photo 1 is too large.",
      body: "Each photo can be up to 10 MB. Choose a smaller file for photo 1.",
    });
    expect(await target.locator(".banner").count()).toBe(1);
    expect(await target.locator(".cover-hit").isVisible()).toBe(true);

    await pickFile(target, 2, {
      name: "doc2.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n"),
    });
    expect(await bannerTexts(target)).toEqual({
      title: "Photo 2 isn't an image.",
      body: "Use a JPEG, PNG or WebP selfie for photo 2.",
    });
    expect(await target.locator(".banner").count()).toBe(1);
    expect(await target.getByRole("button", { name: "Add photo 2" }).isVisible()).toBe(true);

    await pickFile(target, 1, SALLY);
    await target.locator(".replacepill").waitFor();
    expect(await target.locator(".banner").count()).toBe(0);
    expect(spy.calls).toHaveLength(0);
  });

  test("a server rejection shows its banner, offers Check again, and a good retry opens 02b-checking", async () => {
    const target = await openUpload();
    const story = "<script>window.__pwned=1</script>{{say}}";
    await target.locator("#name-on-cover").fill("<b>Bold</b>");
    await target.locator("#storyline").fill(story);

    await pickFile(target, 1, TWO_FACES);
    await target.locator(".replacepill").waitFor();
    await target.getByRole("button", { name: "Make my issue" }).click();
    expect(await bannerTexts(target)).toEqual({
      title: "Photo 1 shows more than one face.",
      body: "Replace photo 1. Your use wasn't spent. Your look, layout and story are still here.",
    });
    expect(await target.locator(".banner").count()).toBe(1);
    expect(await target.locator(".topbar .now").innerText()).toBe("Your cover");
    expect(await target.getByRole("button", { name: "Check again" }).isVisible()).toBe(true);
    expect(await target.locator(".replacepill").count()).toBe(1);
    expect(await target.locator("#name-on-cover").inputValue()).toBe("<b>Bold</b>");
    expect(spy.calls).toHaveLength(0);

    await pickFile(target, 1, SALLY);
    await target.locator(".banner").waitFor({ state: "detached" });
    await target.getByRole("button", { name: "Check again" }).click();
    await target.locator(".checking-screen").waitFor();

    expect(new URL(target.url()).searchParams.get("hb_use")).toBeNull();
    expect(new URL(target.url()).searchParams.get("pending")).toBeTruthy();
    expect(await target.locator(".topbar .now").innerText()).toBe("Checking");
    expect(await target.locator("h1").innerText()).toBe("Checking your photos.");
    expect(await target.locator(".lede").innerText()).toBe(
      "We’re looking at each photo before your use is held. This only takes a moment.",
    );
    expect(await target.locator(".steps li").count()).toBe(4);
    expect(await target.locator(".steps li.now .stxt").innerText()).toContain(
      "Checking your photos",
    );
    expect(await target.locator(".steps li.now .stxt").innerText()).toContain("Now");
    expect(await target.locator(".steps li:not(.now) .stxt").allInnerTexts()).toEqual([
      "In line",
      "Making your issue",
      "Ready",
    ]);
    expect(await target.locator(".checking-cover .photocap").innerText()).toBe(
      "The cover you put together",
    );
    expect(await target.locator(".checking-copy .fine").innerText()).toContain(
      "Your use is held only after every photo passes.",
    );

    // Immutable text stays text: no injected elements or script effects.
    expect(await target.locator(".checking-cover .starline").innerText()).toContain("Starring <b>Bold</b>");
    expect(await target.locator(".checking-cover .starline b").count()).toBe(0);
    expect(await target.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
    await spy.waitForCalls(1);
    expect(spy.calls).toHaveLength(1);

    // A reload stays on checking, with no use code and no extra Usage API call.
    const token = new URL(target.url()).searchParams.get("pending");
    const reloaded = await target.reload({ waitUntil: "networkidle" });
    expect(reloaded?.status()).toBe(200);
    await target.locator(".checking-screen").waitFor();
    expect(await target.locator(".topbar .now").innerText()).toBe("Checking");
    expect(new URL(target.url()).searchParams.get("pending")).toBe(token);
    expect(await target.content()).not.toContain("hb_use");
    expect(await target.locator(".checking-cover .starline").innerText()).toContain(
      "Starring <b>Bold</b>",
    );
    expect(await target.locator(".checking-cover .starline b").count()).toBe(0);
    expect(
      await target.evaluate(
        () => (window as unknown as { __SD_STATE__?: { preview?: { storyline?: string } } }).__SD_STATE__?.preview?.storyline,
      ),
    ).toBe(story);
    expect(spy.calls).toHaveLength(1);
  });
});
