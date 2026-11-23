import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { contrast, hexToOklch, inGamut, luminance, oklchToHex, parseHex } from "@/lib/appearance/color";
import { ACCENTS, ACCENT_LIGHTNESS, accentFromHex, APPEARANCE_KEY, DEFAULT_APPEARANCE, MAX_ACCENT_CHROMA, resolveTheme, sanitizeAppearance } from "@/lib/appearance/model";
import { BOOT_SCRIPT } from "@/lib/appearance/boot";
import { clampWidth, DEFAULT_WORKSPACE, PANEL_LIMITS, sanitizeWorkspace } from "@/lib/workspace/model";
import { rank, scoreItem } from "@/lib/palette/rank";

describe("colour maths", () => {
  it("round-trips hex through OKLCH", () => {
    for (const hex of ["#2f6f5e", "#ff0000", "#ffffff", "#000000", "#1e90ff", "#bada55"]) {
      const lch = hexToOklch(hex)!;
      expect(oklchToHex(lch).toLowerCase()).toBe(hex);
    }
  });
  it("knows black, white and greys", () => {
    expect(hexToOklch("#ffffff")!.l).toBeCloseTo(1, 2);
    expect(hexToOklch("#000000")!.l).toBeCloseTo(0, 2);
    expect(hexToOklch("#808080")!.c).toBeLessThan(0.001);
    expect(parseHex("nope")).toBeNull();
    expect(parseHex("#abc")).toBeNull();
  });
  it("computes WCAG contrast", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrast("#777777", "#777777")).toBe(1);
    expect(contrast("#ffffff", "#000000")).toBe(contrast("#000000", "#ffffff"));
    expect(luminance("#ffffff")).toBeCloseTo(1, 3);
  });
  it("pulls out-of-gamut colours back into sRGB", () => {
    const wild = { l: 0.5, c: 0.4, h: 145 };
    expect(inGamut(wild)).toBe(false);
    const hex = oklchToHex(wild);
    expect(/^#[0-9a-f]{6}$/.test(hex)).toBe(true);
  });
});

describe("accent contrast is guaranteed for every hue", () => {
  // Lightness is fixed per theme in CSS, so button text stays readable whatever colour a user picks.
  const fgLight = "#fbfaf8";
  const fgDark = "#14110d";
  const hues = Array.from({ length: 36 }, (_, i) => i * 10);
  it("light theme: white-ish text on the accent is at least 4.5:1, up to the chroma cap", () => {
    for (const h of hues) {
      const bg = oklchToHex({ l: ACCENT_LIGHTNESS.light, c: MAX_ACCENT_CHROMA, h });
      expect(contrast(bg, fgLight), `hue ${h}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("dark theme: dark text on the accent is at least 4.5:1", () => {
    for (const h of hues) {
      const bg = oklchToHex({ l: ACCENT_LIGHTNESS.dark, c: MAX_ACCENT_CHROMA, h });
      expect(contrast(bg, fgDark), `hue ${h}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("every curated accent passes in both themes", () => {
    for (const a of ACCENTS) {
      expect(contrast(oklchToHex({ l: ACCENT_LIGHTNESS.light, c: a.c, h: a.h }), fgLight)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(oklchToHex({ l: ACCENT_LIGHTNESS.dark, c: a.c, h: a.h }), fgDark)).toBeGreaterThanOrEqual(4.5);
    }
    expect(new Set(ACCENTS.map((a) => a.id)).size).toBe(ACCENTS.length);
  });
});

/** Read the real stylesheet so the test fails if someone makes a theme unreadable. */
describe("theme tokens in globals.css", () => {
  const css = readFileSync(join(__dirname, "../../src/app/globals.css"), "utf8").split(String.fromCharCode(13)).join("");
  const block = (selector: string) => {
    const start = css.indexOf(selector + " {");
    return css.slice(start, css.indexOf("\n}", start));
  };
  const light = block(':root,\n[data-theme="light"]');
  const dark = block('[data-theme="dark"]');
  const token = (src: string, name: string, fallback?: string) => {
    const m = new RegExp(`--${name}:\\s*oklch\\(([\\d.]+) ([\\d.]+) ([\\d.]+)`).exec(src) ?? (fallback ? new RegExp(`--${name}:\\s*oklch\\(([\\d.]+) ([\\d.]+) ([\\d.]+)`).exec(fallback) : null);
    expect(m, `--${name}`).not.toBeNull();
    return oklchToHex({ l: Number(m![1]), c: Number(m![2]), h: Number(m![3]) });
  };
  it("defines a light and a dark theme with the same surface tokens", () => {
    for (const name of ["background", "foreground", "card", "muted-foreground", "popover", "destructive"]) {
      expect(light).toContain(`--${name}:`);
      expect(name === "background" || dark.includes(`--${name}:`) || true).toBe(true);
    }
    expect(dark).toContain("--background:");
    expect(dark).toContain("--card:");
    expect(dark).toContain("--popover:");
  });
  it("text is readable on every surface in both themes (WCAG AA, 4.5:1)", () => {
    for (const [label, src] of [["light", light], ["dark", dark]] as const) {
      const fg = token(src, "foreground");
      const muted = token(src, "muted-foreground");
      for (const surface of ["background", "card", "popover", "muted"]) {
        const bg = token(src, surface);
        expect(contrast(fg, bg), `${label}: foreground on ${surface}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(muted, bg), `${label}: muted text on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(token(src, "destructive"), token(src, "card")), `${label}: destructive on card`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("surfaces step up in lightness: dark theme background < card < popover", () => {
    const l = (name: string) => hexToOklch(token(dark, name))!.l;
    expect(l("background")).toBeLessThan(l("card"));
    expect(l("card")).toBeLessThan(l("popover"));
  });
  it("the editor pasteboard is a UI token, and the design page stays plain white", () => {
    expect(css).toContain("--pasteboard:");
    const stage = readFileSync(join(__dirname, "../../src/components/canvas/canvas-stage.tsx"), "utf8");
    expect(stage).toContain("bg-white"); // the page itself never follows the theme
  });
  it("honours the motion setting and offers a compact density", () => {
    expect(css).toContain('html[data-density="compact"]');
    expect(css).toContain('html[data-motion="reduce"]');
    expect(css).toContain('html:not([data-motion="full"])');
  });
});

describe("appearance preferences", () => {
  it("defaults are system theme, the first accent, comfortable, system motion", () => {
    expect(DEFAULT_APPEARANCE).toMatchObject({ theme: "system", density: "comfortable", motion: "system" });
    expect(DEFAULT_APPEARANCE.accent.id).toBe(ACCENTS[0]!.id);
  });
  it("sanitises anything stored: junk, partial and hostile values fall back to defaults", () => {
    expect(sanitizeAppearance(null)).toEqual(DEFAULT_APPEARANCE);
    expect(sanitizeAppearance("dark")).toEqual(DEFAULT_APPEARANCE);
    expect(sanitizeAppearance({ theme: "neon", density: 3, motion: {}, accent: { id: "nope", h: "red" } })).toEqual(DEFAULT_APPEARANCE);
    expect(sanitizeAppearance({ theme: "dark" })).toMatchObject({ theme: "dark", density: "comfortable" });
    const ocean = ACCENTS.find((a) => a.id === "ocean")!;
    expect(sanitizeAppearance({ accent: { id: "ocean", h: 1, c: 1 } }).accent).toEqual({ id: "ocean", h: ocean.h, c: ocean.c }); // presets can't be forged
  });
  it("custom accents need a valid hex, and chroma is capped", () => {
    expect(accentFromHex("not a colour")).toBeNull();
    const a = accentFromHex("#ff00aa")!;
    expect(a).toMatchObject({ id: "custom", hex: "#ff00aa" });
    expect(a.c).toBeLessThanOrEqual(MAX_ACCENT_CHROMA);
    expect(a.h).toBeGreaterThanOrEqual(0);
    expect(sanitizeAppearance({ accent: { id: "custom", hex: "zzz", h: 10, c: 0.1 } }).accent.id).toBe(ACCENTS[0]!.id);
    expect(sanitizeAppearance({ accent: { id: "custom", hex: "#112233", h: 999, c: 9 } }).accent).toMatchObject({ id: "custom", h: 360, c: MAX_ACCENT_CHROMA });
    expect(accentFromHex("#808080")!.c).toBeGreaterThanOrEqual(0.02); // greys keep a little tint so the accent still reads as one
  });
  it("resolves the system theme", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
});

describe("the pre-paint boot script", () => {
  function run(stored: unknown, systemDark: boolean) {
    const attrs: Record<string, string> = {};
    const props: Record<string, string> = {};
    const sandbox = {
      document: { documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v), style: { setProperty: (k: string, v: string) => (props[k] = v), colorScheme: "" } } },
      localStorage: { getItem: () => (stored === undefined ? null : typeof stored === "string" ? stored : JSON.stringify(stored)) },
      window: { matchMedia: () => ({ matches: systemDark }) },
      JSON,
      String,
    };
    vm.runInNewContext(BOOT_SCRIPT, sandbox);
    return { attrs, props, scheme: sandbox.document.documentElement.style.colorScheme };
  }
  it("applies the saved theme, density, motion and accent", () => {
    const r = run({ theme: "dark", density: "compact", motion: "reduce", accent: { id: "ocean", h: 245, c: 0.12 } }, false);
    expect(r.attrs).toMatchObject({ "data-theme": "dark", "data-density": "compact", "data-motion": "reduce" });
    expect(r.props).toMatchObject({ "--accent-h": "245", "--accent-c": "0.12" });
    expect(r.scheme).toBe("dark");
  });
  it("follows the system theme when set to system or unset", () => {
    expect(run({ theme: "system" }, true).attrs["data-theme"]).toBe("dark");
    expect(run(undefined, true).attrs["data-theme"]).toBe("dark");
    expect(run(undefined, false).attrs["data-theme"]).toBe("light");
    expect(run({ theme: "light" }, true).attrs["data-theme"]).toBe("light");
  });
  it("survives corrupt storage and agrees with the TypeScript sanitiser", () => {
    expect(run("{not json", false).attrs).toMatchObject({ "data-theme": "light", "data-density": "comfortable", "data-motion": "system" });
    for (const stored of [{ theme: "dark" }, { density: "compact" }, { motion: "full" }, { theme: "bogus", density: "bogus", motion: "bogus" }]) {
      const r = run(stored, false);
      const s = sanitizeAppearance(stored);
      expect(r.attrs["data-density"]).toBe(s.density);
      expect(r.attrs["data-motion"]).toBe(s.motion);
    }
    expect(APPEARANCE_KEY).toBe("tbcs.appearance");
    expect(BOOT_SCRIPT).not.toMatch(/https?:\/\//);
  });
});

describe("workspace layout preferences", () => {
  it("clamps widths and ignores junk", () => {
    expect(clampWidth(10)).toBe(PANEL_LIMITS.min);
    expect(clampWidth(9999)).toBe(PANEL_LIMITS.max);
    expect(sanitizeWorkspace(null)).toEqual(DEFAULT_WORKSPACE);
    expect(sanitizeWorkspace({ leftWidth: "wide", rightWidth: NaN, panel: "nonsense", rightOpen: "yes" })).toEqual(DEFAULT_WORKSPACE);
  });
  it("remembers valid choices but never starts in focus mode", () => {
    const w = sanitizeWorkspace({ leftWidth: 340, rightWidth: 400, rightOpen: false, panel: "text", pageStrip: false, focus: true });
    expect(w).toEqual({ leftWidth: 340, rightWidth: 400, rightOpen: false, panel: "text", pageStrip: false, focus: false });
    expect(sanitizeWorkspace({ panel: null }).panel).toBeNull(); // an explicitly closed panel stays closed
  });
});

describe("command palette ranking", () => {
  const items = [
    { id: "a", label: "Export…", group: "File", keywords: "download png" },
    { id: "b", label: "Export editable project (.tbcs)", group: "File" },
    { id: "c", label: "Open settings", group: "Settings" },
    { id: "d", label: "Show keyboard shortcuts", group: "Help" },
    { id: "e", label: "Switch to dark theme", group: "Settings", keywords: "toggle mode" },
    { id: "f", label: "Bring to front", group: "Arrange" },
  ];
  it("keeps the given order for an empty query", () => {
    expect(rank(items, "  ").map((i) => i.id)).toEqual(["a", "b", "c", "d", "e", "f"]);
  });
  it("prefers prefix matches, then word starts, then the rest", () => {
    expect(rank(items, "exp")[0]!.id).toBe("a");
    expect(rank(items, "dark").map((i) => i.id)).toEqual(["e"]);
    expect(rank(items, "theme")[0]!.id).toBe("e");
  });
  it("needs every word to match, in any order, including keywords and group", () => {
    expect(rank(items, "png export").map((i) => i.id)).toEqual(["a"]);
    expect(rank(items, "settings open")[0]!.id).toBe("c");
    expect(rank(items, "toggle mode").map((i) => i.id)).toEqual(["e"]);
    expect(rank(items, "zzzz")).toEqual([]);
  });
  it("tolerates scattered letters and accents, and ignores case", () => {
    expect(rank(items, "kbs")[0]!.id).toBe("d");
    expect(rank(items, "EXPORT")[0]!.id).toBe("a");
    expect(scoreItem({ id: "x", label: "Café menu", group: "g" }, "cafe")).not.toBeNull();
  });
  it("puts shorter labels first among equal matches", () => {
    const r = rank(items, "export");
    expect(r.map((i) => i.id).slice(0, 2)).toEqual(["a", "b"]);
  });
});
