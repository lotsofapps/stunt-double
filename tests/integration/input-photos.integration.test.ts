// SD-IN-01 and SD-IN-02 integration: photo count, format, size, decode, and
// single-face checks run before any hold, with one banner at a time and no
// Usage API call for rejected input.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ensureBuilt, startService, type RunningService } from "./helpers.js";
import {
  fixtureBytes,
  openUseLink,
  padTo,
  startUsageSpy,
  submissionBody,
  submitRaw,
  type UsageSpy,
} from "./intake-helpers.js";

const MAX_PHOTO_BYTES = 10_485_760;
const FIELDS = { layout: "High-Fashion Gloss", style: "K-Pop Star for a Day" };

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

let expectedHolds = 0;

beforeEach(() => {
  spy.reset();
  expectedHolds = 0;
});

async function freshSession(): Promise<string> {
  const opened = await openUseLink(service.url, `photo-code-${randomUUID()}`);
  expect(opened.response.status).toBe(200);
  expect(opened.cookie).toContain("sd_session=");
  return opened.cookie;
}

async function submit(cookie: string, photos: Uint8Array[], fields = FIELDS) {
  return submitRaw(service.url, cookie, submissionBody(photos, fields));
}

async function expectAccepted(result: Awaited<ReturnType<typeof submit>>): Promise<string> {
  expect(result.response.status).toBe(201);
  expect(result.body.status).toBe("checking");
  expect(typeof result.body.pending_token).toBe("string");
  expect(result.body.pending_token.length).toBeGreaterThanOrEqual(32);
  expect(Object.keys(result.body).sort()).toEqual(["pending_token", "preview", "status"]);
  expectedHolds += 1;
  await spy.waitForCalls(expectedHolds);
  expect(spy.calls).toHaveLength(expectedHolds);
  return result.body.pending_token;
}

function expectRejected(
  result: Awaited<ReturnType<typeof submit>>,
  banner: { title: string; body: string },
): void {
  expect(result.response.status).toBe(400);
  expect(result.body).toEqual({ status: "rejected", banner });
  expect(Object.keys(result.body).sort()).toEqual(["banner", "status"]);
  expect(Object.keys(result.body.banner).sort()).toEqual(["body", "title"]);
  expect(spy.calls).toHaveLength(0);
}

const PHOTO_ONE_FACE_BODY =
  "Replace photo 1. Your use wasn't spent. Your look, layout and story are still here.";

function otherPhotoFaceBody(photo: number): string {
  return `Each photo needs exactly one face: yours. Replace photo ${photo}, or remove it. Your use wasn't spent. Your other photos and choices are still here.`;
}

describe("SD-IN-01 photo count, format, and size", () => {
  test("accepts 1, 2, and 3 clear single-face selfies", async () => {
    const sally = await fixtureBytes("sally-ride.jpg");
    const mae = await fixtureBytes("mae-jemison.jpg");
    const neil = await fixtureBytes("neil-armstrong.jpg");

    const one = await submit(await freshSession(), [sally]);
    await expectAccepted(one);

    const two = await submit(await freshSession(), [sally, mae]);
    await expectAccepted(two);

    const three = await submit(await freshSession(), [sally, mae, neil]);
    await expectAccepted(three);
  });

  test("accepts PNG and WebP photos", async () => {
    const png = await fixtureBytes("mae-jemison.png");
    const webp = await fixtureBytes("sally-ride.webp");
    await expectAccepted(await submit(await freshSession(), [png]));
    await expectAccepted(await submit(await freshSession(), [webp]));
    await expectAccepted(await submit(await freshSession(), [png, webp]));
  });

  test("accepts a photo of exactly 10,485,760 bytes", async () => {
    const sally = await fixtureBytes("sally-ride.jpg");
    const exact = padTo(sally, MAX_PHOTO_BYTES);
    expect(exact.length).toBe(10_485_760);
    await expectAccepted(await submit(await freshSession(), [exact]));
  });

  test("rejects zero photos with the cover photo banner", async () => {
    const cookie = await freshSession();
    const result = await submit(cookie, []);
    expectRejected(result, {
      title: "Add your cover photo first.",
      body: "Photo 1 goes on the cover. Tap the cover to add a selfie, then tap Make my issue.",
    });
    // The rejected submission did not consume the session or store a pending.
    const sally = await fixtureBytes("sally-ride.jpg");
    await expectAccepted(await submit(cookie, [sally]));
  });

  test("rejects a fourth photo", async () => {
    const sally = await fixtureBytes("sally-ride.jpg");
    const mae = await fixtureBytes("mae-jemison.jpg");
    const neil = await fixtureBytes("neil-armstrong.jpg");
    const result = await submit(await freshSession(), [sally, mae, neil, sally]);
    expectRejected(result, {
      title: "Photo 4 is one photo too many.",
      body: "An issue takes up to 3 selfies. Remove photo 4 to continue.",
    });
  });

  test("rejects non-image files, naming the photo", async () => {
    const sally = await fixtureBytes("sally-ride.jpg");
    const pdf = new TextEncoder().encode("%PDF-1.4\nnot an image\n");
    expectRejected(await submit(await freshSession(), [pdf]), {
      title: "Photo 1 isn't an image.",
      body: "Use a JPEG, PNG or WebP selfie for photo 1.",
    });
    expectRejected(await submit(await freshSession(), [sally, pdf]), {
      title: "Photo 2 isn't an image.",
      body: "Use a JPEG, PNG or WebP selfie for photo 2.",
    });
  });

  test("rejects a photo one byte over the size limit, naming the photo", async () => {
    const sally = await fixtureBytes("sally-ride.jpg");
    const over = padTo(sally, MAX_PHOTO_BYTES + 1);
    expect(over.length).toBe(10_485_761);
    expectRejected(await submit(await freshSession(), [over]), {
      title: "Photo 1 is too large.",
      body: "Each photo can be up to 10 MB. Choose a smaller file for photo 1.",
    });
    expectRejected(await submit(await freshSession(), [sally, padTo(sally, MAX_PHOTO_BYTES + 1)]), {
      title: "Photo 2 is too large.",
      body: "Each photo can be up to 10 MB. Choose a smaller file for photo 2.",
    });
  });

  test("rejects a corrupt image, naming the photo", async () => {
    const corrupt = await fixtureBytes("corrupt.jpg");
    expectRejected(await submit(await freshSession(), [corrupt]), {
      title: "Photo 1 can't be opened.",
      body: "The file looks damaged. Choose another photo for photo 1.",
    });
  });
});

describe("SD-IN-02 single-face check and one banner at a time", () => {
  test("rejects a photo with no face at photo 1 and photo 2", async () => {
    const sally = await fixtureBytes("sally-ride.jpg");
    const noFace = await fixtureBytes("no-face.jpg");
    expectRejected(await submit(await freshSession(), [noFace]), {
      title: "Photo 1 shows no face.",
      body: PHOTO_ONE_FACE_BODY,
    });
    expectRejected(await submit(await freshSession(), [sally, noFace]), {
      title: "Photo 2 shows no face.",
      body: otherPhotoFaceBody(2),
    });
  });

  test("rejects a photo with more than one face at photo 1 and photo 2", async () => {
    const sally = await fixtureBytes("sally-ride.jpg");
    const twoFaces = await fixtureBytes("two-faces.jpg");
    expectRejected(await submit(await freshSession(), [twoFaces]), {
      title: "Photo 1 shows more than one face.",
      body: PHOTO_ONE_FACE_BODY,
    });
    expectRejected(await submit(await freshSession(), [sally, twoFaces]), {
      title: "Photo 2 shows more than one face.",
      body: otherPhotoFaceBody(2),
    });
  });

  test("shows one banner per rejection and lets the session submit again", async () => {
    const cookie = await freshSession();
    const sally = await fixtureBytes("sally-ride.jpg");
    const twoFaces = await fixtureBytes("two-faces.jpg");
    const noFace = await fixtureBytes("no-face.jpg");

    expectRejected(await submit(cookie, [sally, noFace, twoFaces]), {
      title: "Photo 2 shows no face.",
      body: otherPhotoFaceBody(2),
    });
    expectRejected(await submit(cookie, [twoFaces]), {
      title: "Photo 1 shows more than one face.",
      body: PHOTO_ONE_FACE_BODY,
    });
    await expectAccepted(await submit(cookie, [sally]));
  });
});
