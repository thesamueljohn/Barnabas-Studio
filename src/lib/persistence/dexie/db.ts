import Dexie, { type EntityTable } from "dexie";

/** Stored project row. `doc` is validated through migrateAndValidate on read. */
export interface ProjectRow {
  id: string;
  name: string;
  kind: string;
  updatedAt: number;
  createdAt: number;
  width: number;
  height: number;
  pageCount: number;
  doc: unknown;
}

export class StudioDB extends Dexie {
  projects!: EntityTable<ProjectRow, "id">;

  constructor(name = "barnabas-studio") {
    super(name);
    // Indexed fields only; the full document lives in `doc`.
    this.version(1).stores({
      projects: "id, kind, updatedAt, name",
    });
  }
}
