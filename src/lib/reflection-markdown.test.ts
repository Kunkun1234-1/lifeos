import assert from "node:assert/strict";
import test from "node:test";
import {
  appendImagesAsMarkdown,
  extractReflectionImages,
  normalizeReflectionMarkdown,
  renderTemplate,
  templateQuestions,
} from "./reflection-markdown";

test("legacy {width=N} converts to #w= percent of the old 720px column", () => {
  assert.equal(
    normalizeReflectionMarkdown("text ![pic](https://x/a.png){width=480} end"),
    "text ![pic](https://x/a.png#w=67) end",
  );
});

test("legacy width is clamped to 10–100 and 100 drops the fragment", () => {
  assert.equal(normalizeReflectionMarkdown("![a](u.png){width=20}"), "![a](u.png#w=10)");
  assert.equal(normalizeReflectionMarkdown("![a](u.png){width=720}"), "![a](u.png)");
  assert.equal(normalizeReflectionMarkdown("![a](u.png){width=9999}"), "![a](u.png)");
});

test("normalize is idempotent and leaves non-image text byte-identical", () => {
  const once = normalizeReflectionMarkdown("## H\n\n![a](u.png){width=360}\n\n![b](v.png#w=50)");
  const twice = normalizeReflectionMarkdown(once);
  assert.equal(once, "## H\n\n![a](u.png#w=50)\n\n![b](v.png#w=50)");
  assert.equal(twice, once);
});

test("extract returns images from both formats without the fragment", () => {
  const images = extractReflectionImages(
    "![one](https://x/1.png#w=40)\n\n![two](https://x/2.png){width=240}\n\n![t](u3.png)",
  );
  assert.deepEqual(
    images.map((i) => i.url),
    ["https://x/1.png", "https://x/2.png", "u3.png"],
  );
  assert.equal(images[0].name, "one");
  assert.equal(images[1].name, "two");
});

test("append emits #w= format and skips duplicates", () => {
  const body = appendImagesAsMarkdown("", [{ url: "u.png", name: "pic", width: 360 }]);
  assert.equal(body, "![pic](u.png#w=50)");
  assert.equal(appendImagesAsMarkdown("![pic](u.png#w=50)", [{ url: "u.png" }]), "![pic](u.png#w=50)");
  assert.equal(
    appendImagesAsMarkdown("t", [{ url: "v.png" }]),
    "t\n\n![插入图片](v.png)",
  );
});

test("renderTemplate fills date placeholders in local time", () => {
  // 2027-01-01 is a Friday; its ISO week is 2026-W53 (year boundary).
  const now = new Date(2027, 0, 1, 12, 0, 0);
  assert.equal(
    renderTemplate("{{date}} {{weekday}} {{week}} {{month}} {{quarter}}", now),
    "2027-01-01 星期五 2026-W53 2027-01 2027-Q1",
  );
});

test("renderTemplate leaves unknown tokens alone", () => {
  assert.equal(renderTemplate("{{foo}} {{date}}", new Date(2026, 11, 9)), "{{foo}} 2026-12-09");
});

test("templateQuestions prefers ### headings, falling back to ##", () => {
  assert.deepEqual(
    templateQuestions("# title\n\n## Name\n\ntext\n### B\n\n#### C\n### D  "),
    ["B", "D"],
  );
  assert.deepEqual(templateQuestions("## A\n\n## B"), ["A", "B"]);
  assert.deepEqual(templateQuestions(""), []);
});
