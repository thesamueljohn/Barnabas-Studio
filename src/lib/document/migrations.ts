import { CURRENT_SCHEMA_VERSION, projectSchema, type Project } from "./schema";

export class DocumentError extends Error {
  constructor(
    message: string,
    readonly code: "corrupted" | "too-new",
  ) {
    super(message);
    this.name = "DocumentError";
  }
}

type Migration = (doc: Record<string, unknown>) => Record<string, unknown>;

/**
 * migrations[n] upgrades a version-n document to version n+1.
 * Add an entry here (and bump CURRENT_SCHEMA_VERSION) whenever the schema changes.
 */
const migrations: Record<number, Migration> = {};

/** Upgrade any persisted document to the current schema and validate it. */
export function migrateAndValidate(raw: unknown): Project {
  if (typeof raw !== "object" || raw === null) {
    throw new DocumentError("Document is not an object.", "corrupted");
  }
  let doc = raw as Record<string, unknown>;
  let version = typeof doc.schemaVersion === "number" ? doc.schemaVersion : 0;

  if (version > CURRENT_SCHEMA_VERSION) {
    throw new DocumentError(
      `Document schema v${version} is newer than this app supports (v${CURRENT_SCHEMA_VERSION}).`,
      "too-new",
    );
  }
  while (version < CURRENT_SCHEMA_VERSION) {
    const step = migrations[version];
    if (!step) {
      throw new DocumentError(`No migration from schema v${version}.`, "corrupted");
    }
    doc = { ...step(doc), schemaVersion: version + 1 };
    version += 1;
  }

  const parsed = projectSchema.safeParse(doc);
  if (!parsed.success) {
    throw new DocumentError(
      `Document failed validation: ${parsed.error.issues[0]?.message ?? "unknown error"}`,
      "corrupted",
    );
  }
  return parsed.data;
}
