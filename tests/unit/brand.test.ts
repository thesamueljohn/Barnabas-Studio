import { beforeEach, describe, expect, it } from "vitest";
import {
  addColor,
  addLogo,
  addTextStyle,
  removeColor,
  removeLogo,
  removeTextStyle,
  renameKit,
  setFonts,
  updateColor,
  updateTextStyle,
} from "@/lib/brand/commands";
import { BrandKitError, createDefaultBrandKit, parseBrandKit } from "@/lib/brand/schema";
import { createProject } from "@/lib/document/factories";
import { createTextElement } from "@/lib/document/elements";
import { applyBrandColor, applyBrandTextStyle } from "@/lib/editor/brand";
import { insertElements } from "@/lib/editor/commands/elements";
import { createFromDescriptor, textStylePatch } from "@/lib/editor/insert";
import { createEditorStore } from "@/lib/editor/store";
import { StudioDB } from "@/lib/persistence/dexie/db";
import { DexieBrandKitRepository } from "@/lib/persistence/dexie/brandKitRepo";
import { DexieProjectRepository } from "@/lib/persistence/dexie/projectRepo";

describe("brand kit commands", () => {
  it("starts empty: no invented colours or logos", () => {
    const kit = createDefaultBrandKit();
    expect(kit.colors).toEqual([]);
    expect(kit.logos).toEqual([]);
    expect(kit.textStyles.map((s) => s.name)).toEqual(["Heading", "Subheading", "Body"]);
    expect(parseBrandKit(kit)).toEqual(kit);
  });

  it("adds colours, normalising case, rejecting invalid and duplicate hex values", () => {
    let kit = createDefaultBrandKit();
    kit = addColor("#1F3A8A", "Deep blue")(kit);
    expect(kit.colors[0]).toMatchObject({ name: "Deep blue", hex: "#1f3a8a" });
    expect(addColor("#1f3a8a")(kit)).toBe(kit);
    expect(addColor("#1F3A8A")(kit)).toBe(kit);
    expect(addColor("blue")(kit)).toBe(kit);
    expect(addColor("#fff")(kit)).toBe(kit);
    expect(addColor("#000000")(kit).colors[1]!.name).toBe("Colour 2");
  });

  it("caps the palette at 24 colours", () => {
    let kit = createDefaultBrandKit();
    for (let i = 0; i < 30; i++) kit = addColor(`#${i.toString(16).padStart(6, "0")}`)(kit);
    expect(kit.colors).toHaveLength(24);
  });

  it("updates and removes colours, ignoring invalid hex", () => {
    let kit = addColor("#112233", "A")(createDefaultBrandKit());
    const id = kit.colors[0]!.id;
    expect(updateColor(id, { hex: "nope" })(kit)).toBe(kit);
    kit = updateColor(id, { hex: "#ABCDEF", name: "Renamed" })(kit);
    expect(kit.colors[0]).toMatchObject({ hex: "#abcdef", name: "Renamed" });
    expect(removeColor(id)(kit).colors).toEqual([]);
  });

  it("manages logos without duplicates", () => {
    let kit = createDefaultBrandKit();
    kit = addLogo("asset1")(kit);
    expect(addLogo("asset1")(kit)).toBe(kit);
    expect(removeLogo("asset1")(kit).logos).toEqual([]);
  });

  it("sets fonts and renames", () => {
    const kit = setFonts({ headingFont: "Playfair Display" })(createDefaultBrandKit());
    expect(kit).toMatchObject({ headingFont: "Playfair Display", bodyFont: "Inter" });
    expect(renameKit("TBC")(kit).name).toBe("TBC");
    expect(renameKit(kit.name)(kit)).toBe(kit);
  });

  it("edits, adds and removes text styles", () => {
    let kit = createDefaultBrandKit();
    const heading = kit.textStyles[0]!;
    kit = updateTextStyle(heading.id, { fontFamily: "Lora", fontSize: 120 })(kit);
    expect(kit.textStyles[0]).toMatchObject({ fontFamily: "Lora", fontSize: 120, name: "Heading" });
    kit = addTextStyle("Caption")(kit);
    expect(kit.textStyles.at(-1)).toMatchObject({ name: "Caption", fontFamily: "Inter" });
    expect(removeTextStyle(heading.id)(kit).textStyles.some((s) => s.id === heading.id)).toBe(false);
  });

  it("never mutates its input", () => {
    const kit = createDefaultBrandKit();
    const snapshot = structuredClone(kit);
    addColor("#123456")(kit);
    updateTextStyle(kit.textStyles[0]!.id, { fontSize: 1 })(kit);
    expect(kit).toEqual(snapshot);
  });

  it("rejects corrupted stored data instead of guessing", () => {
    expect(() => parseBrandKit({ id: "default", colors: "nope" })).toThrow(BrandKitError);
    expect(() => parseBrandKit(null)).toThrow(BrandKitError);
  });
});

describe("DexieBrandKitRepository", () => {
  let db: StudioDB;
  let repo: DexieBrandKitRepository;
  beforeEach(() => {
    db = new StudioDB(`test-${Math.random()}`);
    repo = new DexieBrandKitRepository(db);
  });

  it("returns null before anything is saved, then round-trips", async () => {
    expect(await repo.get()).toBeNull();
    const kit = addColor("#336699", "Slate")(createDefaultBrandKit());
    await repo.save(kit);
    const loaded = await repo.get();
    expect(loaded!.colors).toEqual(kit.colors);
    expect(loaded!.textStyles).toEqual(kit.textStyles);
  });

  it("overwrites the single kit rather than adding more", async () => {
    await repo.save(createDefaultBrandKit());
    await repo.save(renameKit("Second")(createDefaultBrandKit()));
    expect(await db.brandKits.count()).toBe(1);
    expect((await repo.get())!.name).toBe("Second");
  });

  it("throws on unreadable stored data", async () => {
    await db.brandKits.put({ id: "default", doc: { broken: true } });
    await expect(repo.get()).rejects.toThrow(BrandKitError);
  });
});

describe("applying brand settings in the editor", () => {
  let repo: DexieProjectRepository;
  beforeEach(() => {
    repo = new DexieProjectRepository(new StudioDB(`test-${Math.random()}`));
  });

  async function setup() {
    const project = await repo.create(createProject({ width: 1080, height: 1080 }));
    const store = createEditorStore(project, repo, 0);
    const text = createTextElement("body", project);
    store.getState().dispatch(insertElements(project.pages[0]!.id, [text]));
    return { store, text, pageId: project.pages[0]!.id };
  }

  it("colours selected text, and the page background when nothing is selected", async () => {
    const { store, text } = await setup();
    store.getState().select([text.id]);
    expect(applyBrandColor(store, "#abcdef")).toBe("elements");
    expect(store.getState().project.pages[0]!.elements[0]).toMatchObject({ color: "#abcdef" });

    store.getState().select([]);
    expect(applyBrandColor(store, "#102030")).toBe("background");
    expect(store.getState().project.pages[0]!.background).toEqual({ kind: "color", color: "#102030" });
  });

  it("applies a text style only to text, scaled to the canvas, as one undo step", async () => {
    const { store, text } = await setup();
    const style = { name: "Heading", fontFamily: "Lora", fontWeight: 700, fontSize: 100, italic: true, color: "#222222", lineHeight: 1.1, letterSpacing: 2 };
    store.getState().select([text.id]);
    expect(applyBrandTextStyle(store, style)).toBe(1);
    expect(store.getState().project.pages[0]!.elements[0]).toMatchObject({ fontFamily: "Lora", fontWeight: 700, fontSize: 100, italic: true, color: "#222222" });

    store.getState().undo();
    expect(store.getState().project.pages[0]!.elements[0]).toMatchObject({ fontFamily: "Inter" });

    store.getState().select([]);
    expect(applyBrandTextStyle(store, style)).toBe(0);
  });

  it("scales style sizes to other canvases", () => {
    const style = { name: "S", fontFamily: "Inter", fontWeight: 400, fontSize: 100, italic: false, color: "#000000", lineHeight: 1.2, letterSpacing: 0 };
    expect(textStylePatch(style, { width: 2160, height: 2160 }).fontSize).toBe(200);
    expect(textStylePatch(style, { width: 1080, height: 1920 }).fontSize).toBe(100);
  });

  it("inserts a text style as a new text element", () => {
    const style = { name: "Caption", fontFamily: "Lora", fontWeight: 500, fontSize: 40, italic: false, color: "#333333", lineHeight: 1.3, letterSpacing: 0 };
    const el = createFromDescriptor({ type: "textStyle", style }, { width: 1080, height: 1080 });
    expect(el).toMatchObject({ type: "text", name: "Caption", fontFamily: "Lora", fontSize: 40, color: "#333333" });
  });
});
