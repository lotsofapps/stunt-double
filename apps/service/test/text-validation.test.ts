import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { escapeHtml, renderMissingLinkPage, serializeForScript } from "../src/page.js";
import { characterCount, validateSubmission, type SubmissionInput } from "../src/validation.js";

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

describe("SD-IN-04 optional text limits", () => {
  test("accepts an empty name and an empty storyline", async () => {
    const result = await validateSubmission(
      input({ name: undefined, storyline: undefined }),
      { detector: oneFaceDetector },
    );
    expect(result).toEqual({
      ok: true,
      value: {
        layout: "High-Fashion Gloss",
        style: "K-Pop Star for a Day",
        name: "",
        storyline: "",
      },
    });
  });

  test("accepts a 40-character name and a 300-character storyline as written", async () => {
    const name = "N".repeat(40);
    const storyline = "S".repeat(300);
    const result = await validateSubmission(
      input({ name, storyline }),
      { detector: oneFaceDetector },
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.name).toBe(name);
      expect(result.value.storyline).toBe(storyline);
    }
  });

  test("refuses a 41-character name before any hold", async () => {
    const result = await validateSubmission(
      input({ name: "N".repeat(41) }),
      { detector: oneFaceDetector },
    );
    expect(result).toEqual({
      ok: false,
      banner: {
        title: "Your name is too long.",
        body: "Keep the name to 40 characters or fewer.",
      },
    });
  });

  test("refuses a 301-character storyline before any hold", async () => {
    const result = await validateSubmission(
      input({ storyline: "S".repeat(301) }),
      { detector: oneFaceDetector },
    );
    expect(result).toEqual({
      ok: false,
      banner: {
        title: "Your storyline is too long.",
        body: "Keep the storyline to 300 characters or fewer.",
      },
    });
  });

  test("keeps markup-like and template-like text literal", async () => {
    const name = "<b>Bold</b>";
    const storyline = "{{x}} ${y} <% z %>";
    const result = await validateSubmission(
      input({ name, storyline }),
      { detector: oneFaceDetector },
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.name).toBe("<b>Bold</b>");
      expect(result.value.storyline).toBe("{{x}} ${y} <% z %>");
      expect(typeof result.value.name).toBe("string");
      expect(typeof result.value.storyline).toBe("string");
    }
  });

  test("counts characters, not UTF-16 code units", () => {
    expect(characterCount("abc")).toBe(3);
    expect(characterCount("😀".repeat(40))).toBe(40);
    expect(characterCount("😀".repeat(41))).toBe(41);
  });
});

describe("text escaping for server-rendered pages and bootstrap data", () => {
  test("escapes HTML special characters", () => {
    expect(escapeHtml(`<b>&"'</b>`)).toBe("&lt;b&gt;&amp;&quot;&#39;&lt;/b&gt;");
  });

  test("keeps buyer text from closing a script element", () => {
    const serialized = serializeForScript({
      name: "</script><script>alert(1)</script>",
      storyline: "{{x}} & <b>",
    });
    expect(serialized).not.toContain("</script>");
    expect(serialized).not.toContain("<");
    expect(serialized).not.toContain(">");
    expect(JSON.parse(serialized)).toEqual({
      name: "</script><script>alert(1)</script>",
      storyline: "{{x}} & <b>",
    });
  });

  test("missing-link page escapes the configured offer URL and opens in the same tab", () => {
    const html = renderMissingLinkPage(
      '<html><head><link rel="stylesheet" href="/assets/a.css"></head></html>',
      "https://buyer.example.test/buy/example?x=1&y=2",
    );
    expect(html).toContain("Link not recognised");
    expect(html).toContain("This link is <em>missing</em> its use code.");
    expect(html).toContain(
      '<a class="go" href="https://buyer.example.test/buy/example?x=1&amp;y=2">Back to your purchase</a>',
    );
    expect(html).not.toContain("target=");
    expect(html).not.toContain("_blank");
  });
});
