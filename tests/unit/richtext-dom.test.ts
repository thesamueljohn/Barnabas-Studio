// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { domToRuns, ensureSentinel, getSelectionOffsets, offsetOf, runsToDom, setSelectionOffsets } from "@/lib/text/dom";
import { fillTextElement } from "@/lib/bulk/variables";
import { describeOverflow, textOverflow } from "@/lib/text/overflow";
import { createTextElement } from "@/lib/document/elements";
import { createProject } from "@/lib/document/factories";
import { projectSchema, type TextElement } from "@/lib/document/schema";
import { insertElements } from "@/lib/editor/commands/elements";
import { textOfRuns, type TextRun } from "@/lib/text/runs";

let root: HTMLDivElement;
beforeEach(() => {
  document.body.innerHTML = "";
  root = document.createElement("div");
  root.contentEditable = "true";
  document.body.appendChild(root);
});
const css = () => "";

describe("runs ⇄ DOM", () => {
  it("round-trips styled runs, including line breaks", () => {
    const runs: TextRun[] = [{ text: "Grace " }, { text: "and", fontWeight: 700, color: "#ff0000", highlight: "#ffff00" }, { text: " peace\nsecond", italic: true, underline: true }];
    runsToDom(root, runs, css);
    const out = domToRuns(root);
    expect(out.text).toBe("Grace and peace\nsecond");
    expect(out.runs).toEqual(runs);
  });
  it("represents every run as a span and a newline as <br>", () => {
    runsToDom(root, [{ text: "a\nb", fontWeight: 700 }], css);
    expect(root.querySelectorAll("span")).toHaveLength(2);
    expect(root.querySelectorAll("br:not([data-sentinel])")).toHaveLength(1);
    expect(root.querySelector("span")!.getAttribute("data-w")).toBe("700");
  });
  it("keeps a trailing line break visible with an ignored sentinel", () => {
    runsToDom(root, [{ text: "a\n" }], css);
    expect(root.querySelectorAll("br[data-sentinel]")).toHaveLength(1);
    expect(domToRuns(root).text).toBe("a\n");
    ensureSentinel(root);
    expect(root.querySelectorAll("br[data-sentinel]")).toHaveLength(1); // idempotent
    runsToDom(root, [{ text: "a" }], css);
    expect(root.querySelectorAll("br[data-sentinel]")).toHaveLength(0);
  });
  it("tolerates what a browser may insert: nbsp, zero-width chars, divs for Enter, bare text", () => {
    root.innerHTML = "<span>a&nbsp;b\u200b</span><div>second</div><div><br></div>third";
    const { text } = domToRuns(root);
    expect(text).toBe("a b\nsecond\n\nthird".replace("\n\n", "\n\n"));
  });
  it("styles text typed into a styled span (nearest span wins) and bare text is plain", () => {
    root.innerHTML = '<span data-w="700">bo<span data-i="1">ld</span></span>plain';
    expect(domToRuns(root).runs).toEqual([{ text: "bo", fontWeight: 700 }, { text: "ld", fontWeight: 700, italic: true }, { text: "plain" }]);
  });
  it("ignores malformed style attributes", () => {
    root.innerHTML = '<span data-w="heavy" data-i="1">x</span>';
    expect(domToRuns(root).runs).toEqual([{ text: "x", italic: true }]);
  });
});

describe("selection offsets", () => {
  it("maps a selection to character offsets and back, across spans and line breaks", () => {
    runsToDom(root, [{ text: "ab" }, { text: "cd\nef", fontWeight: 700 }], css);
    setSelectionOffsets(root, 1, 6); // "b" … up to the "e" of "ef" (the break counts as one character)
    expect(getSelectionOffsets(root)).toEqual([1, 6]);
    setSelectionOffsets(root, 0, 0);
    expect(getSelectionOffsets(root)).toEqual([0, 0]);
    setSelectionOffsets(root, 0, 99); // clamped to the end
    expect(getSelectionOffsets(root)![1]).toBe(textOfRuns(domToRuns(root).runs).length);
  });
  it("returns null when the selection is elsewhere", () => {
    runsToDom(root, [{ text: "abc" }], css);
    const other = document.createElement("p");
    other.textContent = "elsewhere";
    document.body.appendChild(other);
    const r = document.createRange();
    r.selectNodeContents(other);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    expect(getSelectionOffsets(root)).toBeNull();
  });
  it("counts offsets inside element containers too", () => {
    runsToDom(root, [{ text: "ab" }, { text: "cd" }], css);
    expect(offsetOf(root, root, 1)).toBe(2); // before the second span
    expect(offsetOf(root, root, 2)).toBe(4);
  });
});

describe("placeholders in styled text", () => {
  const el = (over: Partial<TextElement>) => ({ ...createTextElement("body", { width: 1000, height: 1000 }), ...over }) as TextElement;
  it("fills a plain element and clears stale runs", () => {
    const out = fillTextElement(el({ text: "Hi {{name}}" }), { name: "Ann" });
    expect(out.text).toBe("Hi Ann");
    expect(out.runs).toBeUndefined();
  });
  it("keeps the emphasis of the placeholder in a styled element", () => {
    const e = el({ text: "Verse: {{quote}}", runs: [{ text: "Verse: " }, { text: "{{quote}}", fontWeight: 700, color: "#aa0000" }] });
    const out = fillTextElement(e, { quote: "Grace" });
    expect(out.text).toBe("Verse: Grace");
    expect(out.runs).toEqual([{ text: "Verse: " }, { text: "Grace", fontWeight: 700, color: "#aa0000" }]);
  });
  it("drops runs that become plain or empty, and survives out-of-sync runs", () => {
    expect(fillTextElement(el({ text: "{{a}}", runs: [{ text: "{{a}}" }] }), { a: "x" }).runs).toBeUndefined();
    expect(fillTextElement(el({ text: "{{a}}", runs: [{ text: "{{a}}", italic: true }] }), { a: "" })).toMatchObject({ text: "", runs: undefined });
    expect(fillTextElement(el({ text: "hello {{a}}", runs: [{ text: "stale" }] }), { a: "z" })).toMatchObject({ text: "hello z" });
  });
});

describe("overflow", () => {
  const page = { width: 1000, height: 1000 };
  const box = (x: number, y: number, width: number, height: number, rotation = 0) => ({ x, y, width, height, rotation });
  it("is null when the box fits (touching the edge is fine)", () => {
    expect(textOverflow(box(0, 0, 1000, 1000), page)).toBeNull();
    expect(textOverflow(box(100, 100, 300, 50), page)).toBeNull();
  });
  it("reports how far it runs past each edge", () => {
    expect(textOverflow(box(100, 950, 300, 120), page)).toEqual({ left: 0, right: 0, top: 0, bottom: 70 });
    expect(textOverflow(box(-20, -5, 1100, 50), page)).toEqual({ left: 20, right: 80, top: 5, bottom: 0 });
  });
  it("uses rotated bounds", () => {
    expect(textOverflow(box(990, 0, 100, 20, 90), page)).toBeNull(); // rotated about its top-left: spans x 970..990
    expect(textOverflow(box(10, 0, 100, 20, 90), page)!.left).toBe(10); // swings 10px past the left edge
    expect(textOverflow(box(10, 0, 100, 20, -90), page)).not.toBeNull(); // swings up above the page
  });
  it("describes it in plain words", () => {
    expect(describeOverflow({ left: 0, right: 0, top: 0, bottom: 70 })).toBe("This text runs 70px past the bottom of the page, so part of it will be cut off in exports.");
    expect(describeOverflow({ left: 5, right: 0, top: 0, bottom: 70 })).toContain("and 5px past the left edge");
  });
});

describe("compatibility", () => {
  it("old text elements without runs still validate, and runs round-trip through the schema", () => {
    let p = createProject({ width: 100, height: 100 });
    const plain = createTextElement("body", p);
    const rich = { ...createTextElement("body", p), text: "ab", runs: [{ text: "a" }, { text: "b", fontWeight: 700, highlight: "#ffff00" }] };
    p = insertElements(p.pages[0]!.id, [plain, rich])(p);
    expect(projectSchema.safeParse(p).success).toBe(true);
    expect(projectSchema.parse(p).pages[0]!.elements[1]).toMatchObject({ runs: [{ text: "a" }, { text: "b", fontWeight: 700 }] });
    const bad = { ...p, pages: [{ ...p.pages[0]!, elements: [{ ...rich, runs: [{ text: "a", color: "red" }] }] }] };
    expect(projectSchema.safeParse(bad).success).toBe(false); // invalid colour is rejected, not guessed
  });
});
