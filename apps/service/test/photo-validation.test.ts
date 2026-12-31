import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_PHOTO_BYTES } from "../src/catalog.js";
import { decodeForFaceDetection, ImageDecodeError, UltraFaceDetector } from "../src/face.js";
import {
  sniffImageKind,
  validateSubmission,
  type SubmissionInput,
} from "../src/validation.js";

const IMAGES = fileURLToPath(new URL("../../../tests/fixtures/images/", import.meta.url));

async function fixture(name: string): Promise<Uint8Array> {
  return new Uint8Array(await Bun.file(join(IMAGES, name)).arrayBuffer());
}

function padTo(bytes: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  out.set(bytes.subarray(0, Math.min(bytes.length, size)));
  return out;
}

const SALLY = await fixture("sally-ride.jpg");
const MAE_PNG = await fixture("mae-jemison.png");
const SALLY_WEBP = await fixture("sally-ride.webp");
const TWO_FACES = await fixture("two-faces.jpg");
const NO_FACE = await fixture("no-face.jpg");
const CORRUPT = await fixture("corrupt.jpg");
const PDF = new TextEncoder().encode("%PDF-1.4\nnot an image\n");

const detector = new UltraFaceDetector();

function input(photos: Uint8Array[], extra: Partial<SubmissionInput> = {}): SubmissionInput {
  return {
    photos: photos.map((data) => ({ data })),
    layout: "High-Fashion Gloss",
    style: "K-Pop Star for a Day",
    name: "",
    storyline: "",
    ...extra,
  };
}

async function validate(photos: Uint8Array[], extra: Partial<SubmissionInput> = {}) {
  return validateSubmission(input(photos, extra), { detector });
}

function expectBanner(result: Awaited<ReturnType<typeof validate>>, title: string, body: string) {
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.banner).toEqual({ title, body });
  }
}

describe("face detector", () => {
  test("detects exactly one face in each clear single-face selfie", async () => {
    for (const name of ["sally-ride.jpg", "mae-jemison.jpg", "neil-armstrong.jpg"]) {
      const rgb = await decodeForFaceDetection(await fixture(name));
      expect(await detector.detect(rgb)).toBe(1);
    }
  });

  test("detects two faces in the composite and no face in the synthetic image", async () => {
    expect(await detector.detect(await decodeForFaceDetection(TWO_FACES))).toBe(2);
    expect(await detector.detect(await decodeForFaceDetection(NO_FACE))).toBe(0);
  });

  test("reports a corrupt image as a decode failure", async () => {
    let caught: unknown;
    try {
      await decodeForFaceDetection(CORRUPT);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ImageDecodeError);
  });

  test("accepts WebP and PNG inputs", async () => {
    expect(await detector.detect(await decodeForFaceDetection(SALLY_WEBP))).toBe(1);
    expect(await detector.detect(await decodeForFaceDetection(MAE_PNG))).toBe(1);
  });
});

describe("SD-IN-01 photo count, type, and size", () => {
  test("accepts one JPEG selfie", async () => {
    const result = await validate([SALLY]);
    expect(result.ok).toBe(true);
  });

  test("accepts two JPEG selfies", async () => {
    const result = await validate([SALLY, SALLY]);
    expect(result.ok).toBe(true);
  });

  test("accepts three PNG selfies", async () => {
    const result = await validate([MAE_PNG, MAE_PNG, MAE_PNG]);
    expect(result.ok).toBe(true);
  });

  test("accepts a PNG selfie and a WebP selfie", async () => {
    const result = await validate([MAE_PNG, SALLY_WEBP]);
    expect(result.ok).toBe(true);
  });

  test("accepts a file of exactly 10,485,760 bytes", async () => {
    expect(MAX_PHOTO_BYTES).toBe(10_485_760);
    const result = await validate([padTo(SALLY, 10_485_760)]);
    expect(result.ok).toBe(true);
  });

  test("rejects zero files with the zero-photo banner", async () => {
    expectBanner(
      await validate([]),
      "Add your cover photo first.",
      "Photo 1 goes on the cover. Tap the cover to add a selfie, then tap Make my issue.",
    );
  });

  test("rejects four files and names photo 4", async () => {
    const result = await validate([SALLY, SALLY, SALLY, SALLY]);
    expectBanner(
      result,
      "Photo 4 is one photo too many.",
      "An issue takes up to 3 selfies. Remove photo 4 to continue.",
    );
  });

  test("rejects a PDF and names photo 1", async () => {
    expectBanner(
      await validate([PDF]),
      "Photo 1 isn't an image.",
      "Use a JPEG, PNG or WebP selfie for photo 1.",
    );
  });

  test("rejects a 10,485,761-byte file and names the photo and problem", async () => {
    const tooBig = padTo(SALLY, 10_485_761);
    expectBanner(
      await validate([SALLY, tooBig]),
      "Photo 2 is too large.",
      "Each photo can be up to 10 MB. Choose a smaller file for photo 2.",
    );
  });

  test("a refusal banner always names the photo when a later photo is at fault", async () => {
    const result = await validate([SALLY, SALLY, PDF]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.banner.title).toContain("Photo 3");
      expect(result.banner.title).toContain("isn't an image");
    }
  });

  test("sniffs only JPEG, PNG, and WebP", () => {
    expect(sniffImageKind(SALLY)).toBe("jpeg");
    expect(sniffImageKind(MAE_PNG)).toBe("png");
    expect(sniffImageKind(SALLY_WEBP)).toBe("webp");
    expect(sniffImageKind(PDF)).toBeUndefined();
  });
});

describe("SD-IN-02 single-face and decode checks before any hold", () => {
  test("three clear single-face selfies pass", async () => {
    const result = await validate([
      SALLY,
      await fixture("mae-jemison.jpg"),
      await fixture("neil-armstrong.jpg"),
    ]);
    expect(result.ok).toBe(true);
  });

  test("a photo with no face is rejected and names the photo", async () => {
    expectBanner(
      await validate([NO_FACE]),
      "Photo 1 shows no face.",
      "Replace photo 1. Your use wasn't spent. Your look, layout and story are still here.",
    );
    expectBanner(
      await validate([SALLY, SALLY, NO_FACE]),
      "Photo 3 shows no face.",
      "Each photo needs exactly one face: yours. Replace photo 3, or remove it. Your use wasn't spent. Your other photos and choices are still here.",
    );
  });

  test("a photo with more than one face is rejected and names the photo", async () => {
    expectBanner(
      await validate([TWO_FACES, SALLY]),
      "Photo 1 shows more than one face.",
      "Replace photo 1. Your use wasn't spent. Your look, layout and story are still here.",
    );
    expectBanner(
      await validate([SALLY, TWO_FACES]),
      "Photo 2 shows more than one face.",
      "Each photo needs exactly one face: yours. Replace photo 2, or remove it. Your use wasn't spent. Your other photos and choices are still here.",
    );
  });

  test("a corrupt image is rejected as unreadable and names the photo", async () => {
    expectBanner(
      await validate([SALLY, CORRUPT]),
      "Photo 2 can't be opened.",
      "The file looks damaged. Choose another photo for photo 2.",
    );
  });

  test("a rejection returns one banner only", async () => {
    const result = await validate([TWO_FACES, NO_FACE, CORRUPT]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result).sort()).toEqual(["banner", "ok"]);
      expect(Object.keys(result.banner).sort()).toEqual(["body", "title"]);
      expect(result.banner.title).toBe("Photo 1 shows more than one face.");
    }
  });
});
