import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { createProject } from "@/lib/document/factories";
import { buildBackup, restoreBackup } from "@/lib/backup/backup";
import { TbcsError } from "@/lib/tbcs/format";

const projects = [createProject({ name: "One", width: 100, height: 100 }), createProject({ name: "Two", width: 100, height: 100 })];

const make = () =>
  buildBackup({
    listProjects: async () => [...projects, { id: "ghost", name: "Ghost" }],
    getProject: async (id) => projects.find((p) => p.id === id) ?? null,
    buildFile: async (p) => ({ blob: new Blob([`tbcs:${p.name}`]), warnings: p.name === "Two" ? ["1 image missing"] : [] }),
    now: () => 5,
  });
const code = async (p: Promise<unknown>) => (await p.catch((e: TbcsError) => e.code)) as string;

describe("local backup", () => {
  it("bundles every readable design as its own file, and reports what it skipped", async () => {
    const r = await make();
    expect(r.count).toBe(2);
    expect(r.skipped).toEqual([{ name: "Ghost", reason: "not found" }]);
    expect(r.warnings).toEqual(["Two: 1 image missing"]);
    const zip = await JSZip.loadAsync(await r.blob.arrayBuffer());
    expect(Object.keys(zip.files).filter((n) => n.endsWith(".tbcs")).sort()).toEqual(projects.map((p) => `projects/${p.id}.tbcs`).sort());
    expect(JSON.parse(await zip.file("backup.json")!.async("string"))).toMatchObject({ format: "tbcs-backup", formatVersion: 1, createdAt: 5 });
  });

  it("restores each design as a copy, and one bad file doesn't stop the rest", async () => {
    const r = await make();
    const seen: string[] = [];
    const out = await restoreBackup(r.blob, {
      importOne: async (f) => {
        const t = await f.text();
        if (t.endsWith("Two")) throw new TbcsError("corrupt", "damaged");
        seen.push(t);
        return { name: t.replace("tbcs:", "") };
      },
    });
    expect(out.restored).toEqual(["One"]);
    expect(out.failed).toEqual([{ name: "Two", reason: "damaged" }]);
  });

  it("refuses things that aren't backups or contain unexpected files", async () => {
    const deps = { importOne: async () => ({ name: "x" }) };
    expect(await code(restoreBackup(new Blob(["not a zip"]), deps))).toBe("not-a-zip");
    const noIndex = new JSZip();
    noIndex.file("projects/a.tbcs", "x");
    expect(await code(restoreBackup(await noIndex.generateAsync({ type: "blob" }), deps))).toBe("not-tbcs");
    const wrong = new JSZip();
    wrong.file("backup.json", JSON.stringify({ format: "other" }));
    expect(await code(restoreBackup(await wrong.generateAsync({ type: "blob" }), deps))).toBe("not-tbcs");
    const evil = new JSZip();
    evil.file("backup.json", JSON.stringify({ format: "tbcs-backup", formatVersion: 1 }));
    evil.file("../x.tbcs", "x");
    evil.file("projects/sub/a.tbcs", "x");
    expect(await code(restoreBackup(await evil.generateAsync({ type: "blob" }), deps))).toBe("unsafe");
    const future = new JSZip();
    future.file("backup.json", JSON.stringify({ format: "tbcs-backup", formatVersion: 9 }));
    expect(await code(restoreBackup(await future.generateAsync({ type: "blob" }), deps))).toBe("too-new");
  });
});
