import { describe, expect, it } from "vitest";
import { cloneProject, createProject } from "@/lib/document/factories";
import { DocumentError, migrateAndValidate } from "@/lib/document/migrations";
import { CURRENT_SCHEMA_VERSION } from "@/lib/document/schema";

describe("document model", () => {
  it("creates a valid project that round-trips through validation", () => {
    const p = createProject({ width: 1080, height: 1350, name: "  Hello  " });
    expect(p.name).toBe("Hello");
    expect(p.pages).toHaveLength(1);
    expect(migrateAndValidate(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });

  it("creates five pages for a carousel by default", () => {
    expect(createProject({ kind: "carousel", width: 1080, height: 1080 }).pages).toHaveLength(5);
  });

  it("clamps absurd canvas sizes", () => {
    const p = createProject({ width: 999999, height: -5 });
    expect(p.width).toBe(8000);
    expect(p.height).toBe(16);
  });

  it("clones with fresh ids and no shared references", () => {
    const a = createProject({ width: 100, height: 100 });
    const b = cloneProject(a, "copy");
    expect(b.id).not.toBe(a.id);
    expect(b.pages[0]!.id).not.toBe(a.pages[0]!.id);
    b.pages[0]!.background = { kind: "color", color: "#000000" };
    expect(a.pages[0]!.background).toEqual({ kind: "color", color: "#ffffff" });
  });

  it("rejects corrupted documents", () => {
    expect(() => migrateAndValidate(null)).toThrow(DocumentError);
    expect(() => migrateAndValidate({ schemaVersion: CURRENT_SCHEMA_VERSION, name: "x" })).toThrow(
      DocumentError,
    );
  });

  it("rejects documents from a newer schema", () => {
    const p = createProject({ width: 100, height: 100 });
    expect(() => migrateAndValidate({ ...p, schemaVersion: CURRENT_SCHEMA_VERSION + 1 })).toThrowError(
      /newer/,
    );
  });

  it("rejects documents with no migration path (version 0)", () => {
    const p = createProject({ width: 100, height: 100 });
    expect(() => migrateAndValidate({ ...p, schemaVersion: 0 })).toThrow(DocumentError);
  });
});
