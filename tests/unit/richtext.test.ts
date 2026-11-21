import { describe, expect, it } from "vitest";
import { layoutRuns, type Measure } from "@/lib/text/layout";
import { applyStyle, isPlain, normalizeRuns, replaceInRuns, resolveRun, runsOf, textOfRuns, valueOver, type BaseStyle, type TextRun } from "@/lib/text/runs";

const base: BaseStyle = { fontWeight: 400, italic: false, underline: false, color: "#111111" };
/** 10 px per character; bold characters are 12 px. Deterministic stand-in for canvas measuring. */
const measure: Measure = (text, s) => text.length * (s.fontWeight >= 600 ? 12 : 10);
const opts = (width: number, align: "left" | "center" | "right" = "left") => ({ width, fontSize: 20, lineHeight: 1.5, align, base });
const lineTexts = (l: ReturnType<typeof layoutRuns>) => l.lines.map((ln) => ln.fragments.map((f) => f.text).join(""));

describe("runs", () => {
  it("normalises: drops empties, merges equal neighbours, strips undefined", () => {
    const out = normalizeRuns([{ text: "a" }, { text: "" }, { text: "b", color: undefined }, { text: "c", fontWeight: 700 }, { text: "d", fontWeight: 700 }]);
    expect(out).toEqual([{ text: "ab" }, { text: "cd", fontWeight: 700 }]);
  });
  it("uses runs only when they spell the text exactly", () => {
    expect(runsOf({ text: "ab", runs: [{ text: "a" }, { text: "b", fontWeight: 700 }] })).toHaveLength(2);
    expect(runsOf({ text: "abc", runs: [{ text: "a" }, { text: "b" }] })).toBeNull(); // out of sync → plain
    expect(runsOf({ text: "ab", runs: [{ text: "ab" }, { text: "" }] })).toBeNull();
    expect(runsOf({ text: "ab" })).toBeNull();
    expect(runsOf({ text: "ab", runs: [] })).toBeNull();
  });
  it("styles a middle word, splitting runs at the edges", () => {
    const out = applyStyle([{ text: "Grace and peace" }], 6, 9, { fontWeight: 700 });
    expect(out).toEqual([{ text: "Grace " }, { text: "and", fontWeight: 700 }, { text: " peace" }]);
    expect(textOfRuns(out)).toBe("Grace and peace");
  });
  it("styles across run boundaries and merges identical results", () => {
    const start = [{ text: "ab", fontWeight: 700 }, { text: "cd" }];
    expect(applyStyle(start, 0, 4, { fontWeight: 700 })).toEqual([{ text: "abcd", fontWeight: 700 }]);
    expect(applyStyle(start, 1, 3, { italic: true })).toEqual([{ text: "a", fontWeight: 700 }, { text: "b", fontWeight: 700, italic: true }, { text: "c", italic: true }, { text: "d" }]);
  });
  it("null clears an override; unknown offsets are clamped; an empty range is a no-op", () => {
    const styled = applyStyle([{ text: "hello" }], 0, 5, { color: "#ff0000", highlight: "#ffff00" });
    expect(applyStyle(styled, 0, 5, { color: null })).toEqual([{ text: "hello", highlight: "#ffff00" }]);
    expect(applyStyle(styled, -10, 99, { highlight: null })).toEqual([{ text: "hello", color: "#ff0000" }]);
    expect(applyStyle([{ text: "hello" }], 2, 2, { fontWeight: 700 })).toEqual([{ text: "hello" }]);
    expect(applyStyle([{ text: "hello" }], 5, 2, { italic: true })).toEqual([{ text: "he" }, { text: "llo", italic: true }]); // reversed offsets
  });
  it("never mutates its input", () => {
    const input = [{ text: "abc" }];
    const snap = structuredClone(input);
    applyStyle(input, 0, 2, { fontWeight: 700 });
    expect(input).toEqual(snap);
  });
  it("detects plain runs", () => {
    expect(isPlain([{ text: "a" }, { text: "b" }])).toBe(true);
    expect(isPlain([{ text: "a", italic: true }])).toBe(false);
  });
  it("reports effective values over a selection, or 'mixed'", () => {
    const runs: TextRun[] = [{ text: "ab" }, { text: "cd", fontWeight: 700 }];
    expect(valueOver(runs, 0, 2, base, "fontWeight")).toBe(400);
    expect(valueOver(runs, 2, 4, base, "fontWeight")).toBe(700);
    expect(valueOver(runs, 1, 3, base, "fontWeight")).toBe("mixed");
    expect(valueOver(runs, 3, 3, base, "fontWeight")).toBe(700); // caret looks at the character before it
    expect(valueOver([], 0, 0, base, "color")).toBeUndefined();
  });
  it("resolves overrides against the element's own style", () => {
    expect(resolveRun({ text: "x", italic: true, highlight: "#ff0" }, base)).toEqual({ fontWeight: 400, italic: true, underline: false, color: "#111111", highlight: "#ff0" });
  });
  it("replaces placeholders, keeping the style where each match starts, even across runs", () => {
    const runs: TextRun[] = [{ text: "Say {{qu" }, { text: "ote}} now", fontWeight: 700 }];
    const out = replaceInRuns(runs, /\{\{(\w+)\}\}/g, (m) => (m[1] === "quote" ? "Hello" : ""));
    expect(textOfRuns(out)).toBe("Say Hello now");
    expect(out.find((r) => r.text.includes("Hello"))?.fontWeight).toBeUndefined(); // starts in the plain run
    expect(out[out.length - 1]!.fontWeight).toBe(700);
    const emptied = replaceInRuns([{ text: "a{{x}}b", color: "#f00" }], /\{\{x\}\}/, () => "");
    expect(emptied).toEqual([{ text: "ab", color: "#f00" }]);
  });
});

describe("layoutRuns", () => {
  it("wraps at spaces and drops the space at a wrap", () => {
    const l = layoutRuns([{ text: "aaa bbb ccc" }], opts(70), measure);
    expect(lineTexts(l)).toEqual(["aaa bbb", "ccc"]);
    expect(l.height).toBe(2 * 30);
    expect(l.lines[1]!.y).toBe(30);
  });
  it("keeps a word together across runs (un<b>believ</b>able)", () => {
    const l = layoutRuns([{ text: "an un" }, { text: "believ", fontWeight: 700 }, { text: "able x" }], opts(150), measure);
    // "unbelievable" is 132 px and must stay whole: it wraps as a unit, and so does the trailing "x".
    expect(lineTexts(l)).toEqual(["an", "unbelievable", "x"]);
  });
  it("measures bold runs with the bold width", () => {
    const l = layoutRuns([{ text: "ab" }, { text: "cd", fontWeight: 700 }], opts(500), measure);
    expect(l.lines[0]!.width).toBe(2 * 10 + 2 * 12);
    expect(l.lines[0]!.fragments.map((f) => [f.text, f.x, f.width])).toEqual([["ab", 0, 20], ["cd", 20, 24]]);
  });
  it("honours hard newlines, including blank lines and a trailing one", () => {
    expect(lineTexts(layoutRuns([{ text: "a\n\nb" }], opts(500), measure))).toEqual(["a", "", "b"]);
    expect(layoutRuns([{ text: "a\n" }], opts(500), measure).lines).toHaveLength(2);
  });
  it("splits a word wider than the box by characters", () => {
    const l = layoutRuns([{ text: "abcdefghij" }], opts(40), measure);
    expect(lineTexts(l)).toEqual(["abcd", "efgh", "ij"]);
  });
  it("aligns each line", () => {
    const c = layoutRuns([{ text: "aaa bbbbbbbb" }], opts(100, "center"), measure);
    expect(c.lines[0]!.fragments[0]!.x).toBeCloseTo((100 - 30) / 2);
    const r = layoutRuns([{ text: "aaa" }], opts(100, "right"), measure);
    expect(r.lines[0]!.fragments[0]!.x).toBe(70);
  });
  it("treats empty text as one line and keeps style on fragments", () => {
    expect(layoutRuns([], opts(100), measure).height).toBe(30);
    const l = layoutRuns([{ text: "hi", highlight: "#ff0", underline: true }], opts(100), measure);
    expect(l.lines[0]!.fragments[0]!.style).toMatchObject({ highlight: "#ff0", underline: true });
  });
  it("does not count trailing spaces toward line width or alignment", () => {
    const l = layoutRuns([{ text: "ab   " }], opts(100, "right"), measure);
    expect(l.lines[0]!.width).toBe(20);
    expect(l.lines[0]!.fragments[0]!.x).toBe(80);
  });
});
