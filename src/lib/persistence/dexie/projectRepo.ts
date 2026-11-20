import { cloneProject } from "@/lib/document/factories";
import { migrateAndValidate } from "@/lib/document/migrations";
import type { Project } from "@/lib/document/schema";
import {
  StorageError,
  type ProjectListItem,
  type ProjectQuery,
  type ProjectRepository,
} from "../repository";
import { StudioDB, type ProjectRow } from "./db";

function toRow(project: Project): ProjectRow {
  return {
    id: project.id,
    name: project.name,
    kind: project.kind,
    updatedAt: project.updatedAt,
    createdAt: project.createdAt,
    width: project.width,
    height: project.height,
    pageCount: project.pages.length,
    doc: project,
  };
}

async function guard<T>(action: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof Error && error.name === "DocumentError") throw error;
    throw new StorageError(`Could not ${action}. Browser storage may be full or blocked.`, {
      cause: error,
    });
  }
}

export class DexieProjectRepository implements ProjectRepository {
  constructor(private readonly db: StudioDB) {}

  create(project: Project) {
    return guard("create the project", async () => {
      await this.db.projects.add(toRow(project));
      return project;
    });
  }

  get(id: string) {
    return guard("open the project", async () => {
      const row = await this.db.projects.get(id);
      return row ? migrateAndValidate(row.doc) : null;
    });
  }

  list(query: ProjectQuery = {}) {
    return guard("load projects", async () => {
      const search = query.search?.trim().toLowerCase();
      const rows = await this.db.projects.orderBy("updatedAt").reverse().toArray();
      return rows
        .filter((r) => !query.kind || query.kind === "all" || r.kind === query.kind)
        .filter((r) => !search || r.name.toLowerCase().includes(search))
        .map<ProjectListItem>((r) => ({
          id: r.id,
          name: r.name,
          kind: r.kind as ProjectListItem["kind"],
          width: r.width,
          height: r.height,
          pageCount: r.pageCount,
          updatedAt: r.updatedAt,
          createdAt: r.createdAt,
        }));
    });
  }

  save(project: Project) {
    return guard("save the project", async () => {
      const next = { ...project, updatedAt: Date.now() };
      await this.db.projects.put(toRow(next));
      return next;
    });
  }

  rename(id: string, name: string) {
    return guard("rename the project", async () => {
      const trimmed = name.trim();
      if (!trimmed) return;
      await this.db.transaction("rw", this.db.projects, async () => {
        const row = await this.db.projects.get(id);
        if (!row) return;
        const doc = migrateAndValidate(row.doc);
        await this.db.projects.put(toRow({ ...doc, name: trimmed, updatedAt: Date.now() }));
      });
    });
  }

  duplicate(id: string) {
    return guard("duplicate the project", async () => {
      const row = await this.db.projects.get(id);
      if (!row) throw new StorageError("Project no longer exists.");
      const source = migrateAndValidate(row.doc);
      const copy = cloneProject(source, `${source.name} (copy)`);
      await this.db.transaction("rw", this.db.projects, this.db.thumbnails, async () => {
        await this.db.projects.add(toRow(copy));
        const thumb = await this.db.thumbnails.get(id);
        if (thumb) await this.db.thumbnails.put({ ...thumb, id: copy.id });
      });
      return copy;
    });
  }

  remove(id: string) {
    return guard("delete the project", () =>
      this.db.transaction("rw", this.db.projects, this.db.thumbnails, async () => {
        await this.db.projects.delete(id);
        await this.db.thumbnails.delete(id);
      }),
    );
  }
}
