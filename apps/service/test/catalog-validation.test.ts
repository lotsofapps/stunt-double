import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { catalogView, isLayout, isStyle, LAYOUTS, STYLES } from "../src/catalog.js";
import { validateSubmission, type SubmissionInput } from "../src/validation.js";

const IMAGES = fileURLToPath(new URL("../../../tests/fixtures/images/", import.meta.url));
const SALLY = new Uint8Array(
  await Bun.file(join(IMAGES, "sally-ride.jpg")).arrayBuffer(),
);

const oneFaceDetector = { detect: async () => 1 };

function input(overrides: Partial<SubmissionInput> = {}): SubmissionInput {
  return {
    photos: [{ data: SALLY }],
    layout: "High-Fashion Gloss",
    style: "K-Pop Star for a Day",
    name: "",
    storyline: "",
    ...overrides,
  };
}

describe("v1 catalog", () => {
  test("has exactly two layouts and three style packs", () => {
    expect([...LAYOUTS]).toEqual(["High-Fashion Gloss", "Indie Film Zine"]);
    expect([...STYLES]).toEqual([
      "K-Pop Star for a Day",
      "90s Hong Kong Cinema",
      "Paris Fashion Week",
    ]);
    expect(catalogView()).toEqual({
      layouts: ["High-Fashion Gloss", "Indie Film Zine"],
      styles: ["K-Pop Star for a Day", "90s Hong Kong Cinema", "Paris Fashion Week"],
    });
  });

  test("membership checks accept only catalog names", () => {
    expect(isLayout("High-Fashion Gloss")).toBe(true);
    expect(isLayout("Indie Film Zine")).toBe(true);
    expect(isLayout("High-Fashion Gloss ")).toBe(false);
    expect(isLayout("Minimal")).toBe(false);
    expect(isStyle("K-Pop Star for a Day")).toBe(true);
    expect(isStyle("90s Hong Kong Cinema")).toBe(true);
    expect(isStyle("Paris Fashion Week")).toBe(true);
    expect(isStyle("Paris")).toBe(false);
  });
});

describe("SD-IN-03 catalog validation", () => {
  test("accepts a known layout and a known style pack", async () => {
    for (const layout of LAYOUTS) {
      for (const style of STYLES) {
        const result = await validateSubmission(
          input({ layout, style }),
          { detector: oneFaceDetector },
        );
        expect(result.ok).toBe(true);
      }
    }
  });

  test("refuses a missing layout", async () => {
    const result = await validateSubmission(
      input({ layout: undefined }),
      { detector: oneFaceDetector },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.banner).toEqual({
        title: "Pick a look and a layout.",
        body: "Choose one look and one layout to make your issue.",
      });
    }
  });

  test("refuses a missing style pack", async () => {
    const result = await validateSubmission(
      input({ style: undefined }),
      { detector: oneFaceDetector },
    );
    expect(result.ok).toBe(false);
  });

  test("refuses an unknown layout", async () => {
    const result = await validateSubmission(
      input({ layout: "Minimal" }),
      { detector: oneFaceDetector },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.banner).toEqual({
        title: "That layout isn't available.",
        body: "Choose one of the layouts on the page.",
      });
    }
  });

  test("refuses an unknown style pack", async () => {
    const result = await validateSubmission(
      input({ style: "Paris" }),
      { detector: oneFaceDetector },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.banner).toEqual({
        title: "That look isn't available.",
        body: "Choose one of the looks on the page.",
      });
    }
  });
});
