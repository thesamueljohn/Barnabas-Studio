import { describe, expect, it } from "vitest";
import { projectSchema } from "@/lib/document/schema";
import { migrateAndValidate } from "@/lib/document/migrations";
import { STARTER_TEMPLATES, TEMPLATE_CATEGORIES, getStarterTemplate } from "@/lib/templates/starters";
import { designFromStarter, designFromTemplate, pagesFromTemplate, templateFromDesign } from "@/lib/templates/use";

// Mirror of the bundled catalog labels (the catalog itself needs next/font, so it can't load in node).
const BUNDLED_FONTS = ["Inter", "Montserrat", "Poppins", "Oswald", "Playfair Display", "Lora", "Merriweather", "DM Serif Display", "Bebas Neue", "Caveat"];

const allIds = (p: { pages: { id: string; elements: { id: string }[] }[] }) => p.pages.flatMap((pg) => [pg.id, ...pg.elements.map((e) => e.id)]);

describe("starter templates", () => {
  it("includes the three named compositions plus announcement, verse, social, event, education and carousel", () => {
    const ids = STARTER_TEMPLATES.map((t) => t.id);
    expect(ids).toEqual(
      expect.arrayContaining(["notebook-question", "dark-editorial-quote", "blue-editorial-quote", "announcement", "bible-verse", "social-quote", "event-invitation", "key-takeaways", "teaching-carousel"]),
    );
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of STARTER_TEMPLATES) expect(TEMPLATE_CATEGORIES).toContain(t.category);
  });

  it.each(STARTER_TEMPLATES.map((t) => [t.id, t] as const))("%s is a valid document of the size it advertises", (_id, t) => {
    const project = t.build();
    expect(projectSchema.safeParse(project).success).toBe(true);
    expect(() => migrateAndValidate(JSON.parse(JSON.stringify(project)))).not.toThrow();
    expect(project.width).toBe(t.width);
    expect(project.height).toBe(t.height);
    expect(project.pages).toHaveLength(t.pageCount);
  });

  it.each(STARTER_TEMPLATES.map((t) => [t.id, t] as const))("%s uses only bundled fonts, no images, and keeps elements on or near the page", (_id, t) => {
    const project = t.build();
    for (const page of project.pages) {
      expect(page.background.kind).toBe("color");
      for (const el of page.elements) {
        expect(el.type).not.toBe("image");
        if (el.type === "text") expect(BUNDLED_FONTS).toContain(el.fontFamily);
        // Decorative shapes may bleed off the edge; nothing should start entirely outside the page.
        expect(el.x).toBeLessThan(project.width);
        expect(el.y).toBeLessThan(project.height);
        expect(el.x + el.width).toBeGreaterThan(0);
        expect(el.y + el.height).toBeGreaterThan(0);
      }
    }
  });

  it("builds fresh ids on every call so two uses never share layers", () => {
    const t = getStarterTemplate("dark-editorial-quote")!;
    const a = allIds(t.build());
    const b = allIds(t.build());
    expect(a.some((id) => b.includes(id))).toBe(false);
    expect(new Set(a).size).toBe(a.length);
  });

  it("the carousel has five pages and is marked as a carousel", () => {
    const t = getStarterTemplate("teaching-carousel")!;
    expect(t.pageCount).toBe(5);
    expect(t.build().kind).toBe("carousel");
    expect(designFromStarter(t).kind).toBe("carousel");
  });
});

describe("using templates", () => {
  it("makes an independent design: new ids, design kind, original untouched", () => {
    const t = getStarterTemplate("announcement")!.build();
    const snapshot = structuredClone(t);
    const design = designFromTemplate(t);
    expect(design.kind).toBe("design");
    expect(design.id).not.toBe(t.id);
    expect(allIds(design).some((id) => allIds(t).includes(id))).toBe(false);
    expect(t).toEqual(snapshot);
    expect(design.pages[0]!.elements).toHaveLength(t.pages[0]!.elements.length);
  });

  it("strips a trailing 'template' from the default name, or uses the one given", () => {
    const t = { ...getStarterTemplate("announcement")!.build(), name: "My post template" };
    expect(designFromTemplate(t).name).toBe("My post");
    expect(designFromTemplate(t, "  Sunday  ").name).toBe("Sunday");
  });

  it("saving a design as a template copies it with kind 'template'", () => {
    const design = designFromStarter(getStarterTemplate("bible-verse")!);
    const template = templateFromDesign(design, "Verse layout");
    expect(template.kind).toBe("template");
    expect(template.name).toBe("Verse layout");
    expect(template.id).not.toBe(design.id);
    expect(design.kind).toBe("design");
    expect(templateFromDesign(design, "   ").name).toBe(`${design.name} template`);
  });

  it("pagesFromTemplate returns fresh copies each time", () => {
    const t = getStarterTemplate("teaching-carousel")!.build();
    const a = pagesFromTemplate(t);
    const b = pagesFromTemplate(t);
    expect(a).toHaveLength(5);
    expect(a[0]!.id).not.toBe(b[0]!.id);
    expect(a[0]!.id).not.toBe(t.pages[0]!.id);
  });
});
