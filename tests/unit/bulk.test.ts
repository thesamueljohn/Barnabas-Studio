import { beforeEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { describeIssue, fitIssues, isSerious } from "@/lib/bulk/fit";
import { generateVariation } from "@/lib/bulk/generate";
import {
  BulkJobError, clearOverrides, createBulkJob, parseBulkJob, removeRow, setData, setMapping, setOverride,
  setNameColumn, syncVariables, toggleSkipped, unmappedVariables, valuesForRow,
} from "@/lib/bulk/job";
import { variationBaseName, variationPaths } from "@/lib/bulk/names";
import { MAX_ROWS, ParseError, autoMap, cleanHeaders, csvTemplate, parseTable } from "@/lib/bulk/parse";
import { fillText, findVariables, variableToken } from "@/lib/bulk/variables";
import { createTextElement } from "@/lib/document/elements";
import { createProject } from "@/lib/document/factories";
import { insertElements } from "@/lib/editor/commands/elements";
import { StudioDB } from "@/lib/persistence/dexie/db";
import { DexieBulkJobRepository } from "@/lib/persistence/dexie/bulkJobRepo";

vi.mock("@/lib/export/renderPage", () => ({
  assertExportable: () => undefined,
  renderPageToBlob: vi.fn(async (project: { name: string }, i: number) => {
    if (project.name === "boom") throw new Error("Render failed for test");
    return new Blob([`img-${i}`], { type: "image/png" });
  }),
}));
const { exportBulk, ExportCancelled } = await import("@/lib/bulk/export");

function templateWith(texts: string[], pages = 1) {
  let p = createProject({ width: 1080, height: 1080, kind: pages > 1 ? "carousel" : "design", pageCount: pages });
  const els = texts.map((t, i) => ({ ...createTextElement("body", p), text: t, y: 100 + i * 300, x: 100, width: 800, height: 60 }));
  p = insertElements(p.pages[0]!.id, els)(p);
  return p;
}

describe("variables", () => {
  it("finds placeholders in order, counting layers, tolerating spaces", () => {
    const p = templateWith(["{{quote}} — {{ author }}", "{{quote}} again", "plain", "{{quote}}{{quote}}"]);
    expect(findVariables(p)).toEqual([{ name: "quote", layers: 3 }, { name: "author", layers: 1 }]);
  });
  it("ignores malformed tokens", () => {
    expect(findVariables(templateWith(["{{ }} {quote} {{1bad}} {{a b}}"]))).toEqual([]);
  });
  it("fills text; unknown variables become empty; $ is literal", () => {
    expect(fillText("{{a}}-{{b}}-{{c}}", { a: "1", b: "$&" })).toBe("1-$&-");
  });
  it("builds tokens only from valid names", () => {
    expect(variableToken(" verse_ref ")).toBe("{{verse_ref}}");
    expect(variableToken("1x")).toBeNull();
    expect(variableToken("a b")).toBeNull();
  });
});

describe("parseTable", () => {
  it("parses CSV with quotes, commas and newlines in cells", () => {
    const t = parseTable('quote,author\n"Hello, world",Ann\n"two\nlines",Bob\n');
    expect(t.columns).toEqual(["quote", "author"]);
    expect(t.rows).toEqual([{ quote: "Hello, world", author: "Ann" }, { quote: "two\nlines", author: "Bob" }]);
  });
  it("detects tab-separated data and strips a BOM", () => {
    const t = parseTable("\uFEFFquote\tauthor\nHi\tAnn");
    expect(t.columns).toEqual(["quote", "author"]);
    expect(t.rows[0]).toEqual({ quote: "Hi", author: "Ann" });
  });
  it("parses JSON arrays, stringifying values and unioning keys", () => {
    const t = parseTable('[{"quote":"A","n":1},{"quote":"B","extra":null}]');
    expect(t.columns).toEqual(["quote", "n", "extra"]);
    expect(t.rows[0]).toEqual({ quote: "A", n: "1", extra: "" });
    expect(t.rows[1]).toEqual({ quote: "B", n: "", extra: "" });
  });
  it("warns about non-object JSON items and ragged CSV rows", () => {
    expect(parseTable('[{"a":"1"}, 5, "x"]').warnings[0]).toMatch(/2 items/);
    const t = parseTable("a,b\n1\n1,2,3");
    expect(t.warnings[0]).toMatch(/2 rows/);
    expect(t.rows[0]).toEqual({ a: "1", b: "" });
  });
  it("rejects empty, header-only, and bad JSON input with clear errors", () => {
    expect(() => parseTable("   ")).toThrow(ParseError);
    expect(() => parseTable("quote,author")).toThrow(/No data rows/);
    expect(() => parseTable("[{bad")).toThrow(/valid JSON/);
    expect(() => parseTable('{"a":1}')).toThrow(/array/);
  });
  it("caps rows with a warning", () => {
    const csv = "a\n" + Array.from({ length: MAX_ROWS + 20 }, (_, i) => String(i)).join("\n");
    const t = parseTable(csv);
    expect(t.rows).toHaveLength(MAX_ROWS);
    expect(t.warnings.join(" ")).toMatch(/first 500/);
  });
  it("makes headers unique and non-empty", () => {
    expect(cleanHeaders(["a", "A", "", " b "])).toEqual(["a", "A 2", "Column 3", "b"]);
  });
  it("round-trips the CSV template", () => {
    expect(parseTable(csvTemplate(["quote", "author"]) + "x,y").columns).toEqual(["quote", "author"]);
  });
});

describe("autoMap", () => {
  it("matches ignoring case and punctuation, one column per variable", () => {
    expect(autoMap(["verse_ref", "quote", "missing"], ["Quote", "Verse Ref", "Other"])).toEqual({ verse_ref: "Verse Ref", quote: "Quote", missing: null });
  });
});

describe("fit rules", () => {
  const before = { x: 100, y: 100, width: 800, height: 100 };
  it("flags text running off the page", () => {
    const issues = fitIssues({ layer: "Q", page: 1, before, afterHeight: 1200, pageHeight: 1080, others: [] });
    expect(issues.some((i) => i.kind === "off-page")).toBe(true);
  });
  it("flags overlap with a layer that was below, but not one above or beside", () => {
    const below = { name: "Author", box: { x: 100, y: 220, width: 300, height: 40 } };
    const above = { name: "Label", box: { x: 100, y: 20, width: 300, height: 40 } };
    const beside = { name: "Side", box: { x: 950, y: 220, width: 100, height: 40 } };
    const issues = fitIssues({ layer: "Q", page: 1, before, afterHeight: 200, pageHeight: 1080, others: [above, beside, below] });
    expect(issues.filter((i) => i.kind === "overlap")).toEqual([{ kind: "overlap", layer: "Q", page: 1, with: "Author" }]);
  });
  it("treats growth as a hint, with tolerance, and shrinking as fine", () => {
    expect(fitIssues({ layer: "Q", page: 1, before, afterHeight: 110, pageHeight: 1080, others: [] })).toEqual([]);
    expect(fitIssues({ layer: "Q", page: 1, before, afterHeight: 20, pageHeight: 1080, others: [] })).toEqual([]);
    const [grew] = fitIssues({ layer: "Q", page: 1, before, afterHeight: 200, pageHeight: 1080, others: [] });
    expect(grew).toMatchObject({ kind: "grew", percent: 100 });
    expect(isSerious(grew!)).toBe(false);
  });
  it("describes issues, naming the page only for carousels", () => {
    const issue = { kind: "off-page", layer: "Q", page: 2, overBy: 40 } as const;
    expect(describeIssue(issue, false)).not.toMatch(/page 2/);
    expect(describeIssue(issue, true)).toMatch(/page 2/);
  });
});

describe("generateVariation", () => {
  // Fake metrics: 40px per line, ~20 chars per line.
  const measure = (el: { text: string }) => Math.max(1, Math.ceil(el.text.length / 20)) * 40;

  it("fills text on every page without touching the source, and sets measured heights", () => {
    const p = templateWith(["{{quote}}", "static"], 2);
    const snapshot = structuredClone(p);
    const { project } = generateVariation(p, { quote: "Hello" }, measure);
    expect(p).toEqual(snapshot);
    const texts = project.pages[0]!.elements.map((e) => (e.type === "text" ? e.text : ""));
    expect(texts).toEqual(["Hello", "static"]);
    expect(project.pages[0]!.elements[0]!.height).toBe(40);
    expect(project.pages[0]!.elements[1]).toBe(p.pages[0]!.elements[1]); // untouched layers are shared
  });
  it("reports overflow for long values and none for short ones", () => {
    const p = templateWith(["{{quote}}", "Author line"]);
    // Template text "{{quote}}" is 9 chars = 40px; long value is many lines and collides with the next layer.
    const long = generateVariation(p, { quote: "x".repeat(400) }, measure);
    expect(long.issues.some((i) => isSerious(i))).toBe(true);
    expect(generateVariation(p, { quote: "Hi" }, measure).issues).toEqual([]);
  });
  it("copes with empty values", () => {
    const p = templateWith(["{{quote}}"]);
    const { project, issues } = generateVariation(p, { quote: "" }, measure);
    expect(issues).toEqual([]);
    expect(project.pages[0]!.elements[0]).toMatchObject({ text: "" });
    expect(project.pages[0]!.elements[0]!.height).toBeGreaterThan(0);
  });
});

describe("bulk job commands", () => {
  const table = parseTable("quote,Author\nA,Ann\nB,Bob");
  const base = () => setData(table, ["quote", "author"])(createBulkJob({ name: "J", sourceProjectId: "p1" }));

  it("imports data with auto-mapping and stable row ids", () => {
    const j = base();
    expect(j.rows).toHaveLength(2);
    expect(j.mapping).toEqual({ quote: "quote", author: "Author" });
    expect(new Set(j.rows.map((r) => r.id)).size).toBe(2);
  });
  it("computes row values: edits win, unmapped are empty", () => {
    let j = base();
    j = setOverride(j.rows[0]!.id, "quote", "Edited")(j);
    expect(valuesForRow(j, j.rows[0]!, ["quote", "author"])).toEqual({ quote: "Edited", author: "Ann" });
    j = setMapping("author", null)(j);
    expect(valuesForRow(j, j.rows[1]!, ["quote", "author"])).toEqual({ quote: "B", author: "" });
    expect(unmappedVariables(j, ["quote", "author"])).toEqual(["author"]);
  });
  it("an edit to an empty string is respected (not replaced by the cell)", () => {
    let j = base();
    j = setOverride(j.rows[0]!.id, "quote", "")(j);
    expect(valuesForRow(j, j.rows[0]!, ["quote"]).quote).toBe("");
  });
  it("clears edits, toggles skip, removes rows (and their edits)", () => {
    let j = base();
    const [a, b] = j.rows.map((r) => r.id) as [string, string];
    j = setOverride(a, "quote", "X")(j);
    expect(clearOverrides(a)(j).overrides).toEqual({});
    expect(clearOverrides("nope")(j)).toBe(j);
    j = toggleSkipped(b)(j);
    expect(j.skipped).toEqual([b]);
    expect(toggleSkipped(b)(j).skipped).toEqual([]);
    const removed = removeRow(a)(j);
    expect(removed.rows.map((r) => r.id)).toEqual([b]);
    expect(removed.overrides).toEqual({});
    expect(setOverride("missing", "quote", "x")(j)).toBe(j);
  });
  it("re-importing resets edits and skips", () => {
    let j = base();
    j = toggleSkipped(j.rows[0]!.id)(setOverride(j.rows[0]!.id, "quote", "X")(j));
    j = setData(table, ["quote", "author"])(j);
    expect(j.overrides).toEqual({});
    expect(j.skipped).toEqual([]);
  });
  it("syncs mapping with changed variables, keeping choices", () => {
    let j = setMapping("author", null)(base());
    j = syncVariables(["quote", "author", "Author"])(j);
    expect(Object.keys(j.mapping).sort()).toEqual(["Author", "author", "quote"]);
    expect(j.mapping.author).toBeNull(); // user's choice kept
    j = syncVariables(["quote"])(j);
    expect(j.mapping).toEqual({ quote: "quote" });
    expect(syncVariables(["quote"])(j)).toBe(j);
    expect(setNameColumn("Author")(j).nameColumn).toBe("Author");
  });
  it("rejects corrupted stored jobs", () => {
    expect(() => parseBulkJob({ id: "x" })).toThrow(BulkJobError);
    expect(parseBulkJob(base()).rows).toHaveLength(2);
  });
});

describe("export names", () => {
  it("pads numbers, appends the label, and strips unsafe characters", () => {
    expect(variationBaseName(6, 120, "")).toBe("007");
    expect(variationBaseName(0, 1200, "")).toBe("0001");
    expect(variationBaseName(0, 5, 'Grace: "peace"/love')).toBe("001 Grace peacelove");
  });
  it("uses a file for single pages and a folder for carousels", () => {
    expect(variationPaths("001", 1, "png")).toEqual(["001.png"]);
    expect(variationPaths("001 x", 3, "jpeg")).toEqual(["001 x/page-01.jpg", "001 x/page-02.jpg", "001 x/page-03.jpg"]);
  });
});

describe("bulk job repository", () => {
  let repo: DexieBulkJobRepository;
  let db: StudioDB;
  beforeEach(() => {
    db = new StudioDB(`test-${Math.random()}`);
    repo = new DexieBulkJobRepository(db);
  });
  it("create → list → get → save → remove", async () => {
    const job = await repo.create(setData(parseTable("a\n1\n2"), ["a"])(createBulkJob({ name: "Batch", sourceProjectId: "p" })));
    expect(await repo.list()).toMatchObject([{ id: job.id, name: "Batch", rowCount: 2 }]);
    expect(await repo.get(job.id)).toEqual(job);
    await repo.save({ ...job, name: "Renamed" });
    expect((await repo.get(job.id))!.name).toBe("Renamed");
    await repo.remove(job.id);
    expect(await repo.get(job.id)).toBeNull();
  });
  it("throws on unreadable stored data", async () => {
    await db.bulkJobs.put({ id: "bad", name: "x", updatedAt: 1, createdAt: 1, sourceProjectId: "p", rowCount: 0, doc: { nope: 1 } });
    await expect(repo.get("bad")).rejects.toThrow(BulkJobError);
  });
});

describe("exportBulk", () => {
  const item = (row: number, pages = 1, name = "ok", label = "") => ({ row, label, project: { ...createProject({ width: 100, height: 100, pageCount: pages }), name } });
  const capture = () => {
    const out: { blob?: Blob; filename?: string } = {};
    return { out, download: (blob: Blob, filename: string) => void Object.assign(out, { blob, filename }) };
  };

  it("zips single-page designs as ordered files in a job folder", async () => {
    const { out, download } = capture();
    const r = await exportBulk("My Batch", [item(1, 1, "ok", "Grace"), item(2)], { format: "png", scale: 1 }, { download });
    expect(r).toMatchObject({ filename: "My Batch.zip", files: 2, variations: 2, failures: [] });
    const zip = await JSZip.loadAsync(await out.blob!.arrayBuffer());
    expect(Object.keys(zip.files).filter((f) => !f.endsWith("/")).sort()).toEqual(["My Batch/001 Grace.png", "My Batch/002.png"]);
  });
  it("puts each carousel variation in its own folder", async () => {
    const { out, download } = capture();
    await exportBulk("C", [item(1, 3)], { format: "jpeg", scale: 1 }, { download });
    const zip = await JSZip.loadAsync(await out.blob!.arrayBuffer());
    expect(Object.keys(zip.files).filter((f) => !f.endsWith("/")).sort()).toEqual(["C/001/page-01.jpg", "C/001/page-02.jpg", "C/001/page-03.jpg"]);
  });
  it("records failures and still exports the rest", async () => {
    const { out, download } = capture();
    const r = await exportBulk("J", [item(1), item(2, 1, "boom"), item(3)], { format: "png", scale: 1 }, { download });
    expect(r.variations).toBe(2);
    expect(r.failures).toEqual([{ row: 2, message: "Render failed for test" }]);
    const zip = await JSZip.loadAsync(await out.blob!.arrayBuffer());
    expect(Object.keys(zip.files).some((f) => f.includes("002"))).toBe(false);
  });
  it("fails clearly when everything fails or nothing was given", async () => {
    await expect(exportBulk("J", [item(1, 1, "boom")], { format: "png", scale: 1 }, { download: () => undefined })).rejects.toThrow("Render failed for test");
    await expect(exportBulk("J", [], { format: "png", scale: 1 })).rejects.toThrow(/no variations/);
  });
  it("reports progress and honours cancellation without downloading", async () => {
    const seen: number[] = [];
    const download = vi.fn();
    const controller = new AbortController();
    const p = exportBulk("J", [item(1), item(2), item(3)], { format: "png", scale: 1 }, {
      signal: controller.signal,
      download,
      onProgress: (pr) => {
        seen.push(pr.done);
        if (pr.done === 1) controller.abort();
      },
    });
    await expect(p).rejects.toBeInstanceOf(ExportCancelled);
    expect(download).not.toHaveBeenCalled();
    expect(seen).toContain(1);
  });
});
