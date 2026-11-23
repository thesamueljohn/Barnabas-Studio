import type { Project } from "@/lib/document/schema";
import type { SyncJob, SyncLink, SyncRepository } from "@/lib/persistence/repository";
import { ProviderError, type RemoteFile, type StorageProvider } from "@/lib/storage/provider";
import { backoffMs, decideSync } from "./decide";
import { documentHash } from "./hash";

export interface SyncDeps {
  provider: StorageProvider;
  sync: SyncRepository;
  getProject: (id: string) => Promise<Project | null>;
  /** The project as a `.tbcs` file. */
  buildFile: (project: Project) => Promise<Blob>;
  fileName: (project: Project) => string;
  now?: () => number;
}

export type SyncOutcome =
  | { kind: "uploaded" | "updated" | "up-to-date" | "reuploaded"; link: SyncLink }
  /** Only the cloud changed; nothing was overwritten. */
  | { kind: "behind"; link: SyncLink }
  /** Both changed; nothing was overwritten. */
  | { kind: "conflict"; link: SyncLink }
  /** Couldn't reach / use the provider. `retry` = will be retried automatically. */
  | { kind: "failed"; error: ProviderError | Error; retry: boolean; link: SyncLink | null };

const message = (e: unknown) => (e instanceof Error ? e.message : "Sync failed.");

async function record(deps: SyncDeps, link: SyncLink): Promise<SyncLink> {
  await deps.sync.putLink(link);
  return link;
}

/**
 * Bring one project's cloud copy up to date, without ever overwriting a newer or divergent remote copy.
 * Local data is only read here; nothing local is changed by a failure.
 */
export async function syncProject(projectId: string, deps: SyncDeps): Promise<SyncOutcome> {
  const now = (deps.now ?? Date.now)();
  const project = await deps.getProject(projectId);
  if (!project) throw new Error("That design no longer exists on this device.");
  const hash = await documentHash(project);
  const link = await deps.sync.getLink(projectId);
  const provider = deps.provider;

  const upload = async (remoteId: string | null, kind: "uploaded" | "updated" | "reuploaded"): Promise<SyncOutcome> => {
    const file: RemoteFile = await provider.save({ name: deps.fileName(project), blob: await deps.buildFile(project), remoteId });
    const next: SyncLink = { projectId, providerId: provider.id, remoteId: file.remoteId, remoteRevision: file.revision, lastSyncedHash: hash, lastSyncedAt: now, state: "synced" };
    return { kind, link: await record(deps, next) };
  };

  try {
    if (link) await record(deps, { ...link, state: "syncing", error: undefined });
    if (!link) return await upload(null, "uploaded");

    const remote = await provider.metadata(link.remoteId);
    if (!remote) return await upload(null, "reuploaded"); // deleted or trashed in the cloud: the device copy is the source of truth

    const decision = decideSync({ localChanged: hash !== link.lastSyncedHash, remoteChanged: remote.revision !== link.remoteRevision });
    if (decision === "push") return await upload(link.remoteId, "updated");
    if (decision === "up-to-date") return { kind: "up-to-date", link: await record(deps, { ...link, state: "synced", error: undefined, lastSyncedAt: now }) };
    if (decision === "behind") return { kind: "behind", link: await record(deps, { ...link, state: "behind", error: undefined }) };
    return { kind: "conflict", link: await record(deps, { ...link, state: "conflict", error: undefined, conflictAt: link.conflictAt ?? now }) };
  } catch (e) {
    const retry = e instanceof ProviderError ? e.retryable : false;
    const failedLink = link ? await record(deps, { ...link, state: retry ? "pending" : "failed", error: message(e) }).catch(() => link) : null;
    return { kind: "failed", error: e instanceof Error ? e : new Error(message(e)), retry, link: failedLink };
  }
}

export type ConflictChoice = "local" | "cloud" | "both";

export interface ResolveDeps extends SyncDeps {
  /** Replace the local design with the cloud copy (after keeping a safety copy of the local one). */
  replaceLocalWithRemote: (projectId: string, remote: Blob) => Promise<void>;
  /** Import the cloud copy as a separate, new design. */
  importRemoteAsCopy: (remote: Blob, name: string) => Promise<void>;
}

/** Apply the user's decision for a conflicted or behind project. Each option keeps both versions recoverable. */
export async function resolveConflict(projectId: string, choice: ConflictChoice, deps: ResolveDeps): Promise<SyncOutcome> {
  const link = await deps.sync.getLink(projectId);
  const project = await deps.getProject(projectId);
  if (!link || !project) throw new Error("There's nothing to resolve for this design.");
  const now = (deps.now ?? Date.now)();
  const provider = deps.provider;
  try {
    const remote = await provider.metadata(link.remoteId);
    if (choice === "local") {
      // The cloud version stays available in the provider's own version history.
      const file = await provider.save({ name: deps.fileName(project), blob: await deps.buildFile(project), remoteId: remote ? link.remoteId : null });
      return { kind: "updated", link: await record(deps, { projectId, providerId: provider.id, remoteId: file.remoteId, remoteRevision: file.revision, lastSyncedHash: await documentHash(project), lastSyncedAt: now, state: "synced" }) };
    }
    if (!remote) throw new ProviderError("not-found", "The cloud copy no longer exists.");
    const blob = await provider.open(link.remoteId);
    if (choice === "cloud") {
      await deps.replaceLocalWithRemote(projectId, blob);
      const updated = (await deps.getProject(projectId)) ?? project;
      return { kind: "updated", link: await record(deps, { ...link, remoteRevision: remote.revision, lastSyncedHash: await documentHash(updated), lastSyncedAt: now, state: "synced", error: undefined, conflictAt: undefined }) };
    }
    // both: keep the cloud version as its own local design, and give this design its own new cloud file.
    await deps.importRemoteAsCopy(blob, `${project.name} (cloud copy)`);
    const file = await provider.save({ name: deps.fileName(project), blob: await deps.buildFile(project), remoteId: null });
    return { kind: "uploaded", link: await record(deps, { projectId, providerId: provider.id, remoteId: file.remoteId, remoteRevision: file.revision, lastSyncedHash: await documentHash(project), lastSyncedAt: now, state: "synced" }) };
  } catch (e) {
    const retry = e instanceof ProviderError ? e.retryable : false;
    return { kind: "failed", error: e instanceof Error ? e : new Error(message(e)), retry, link: await record(deps, { ...link, state: "conflict", error: message(e) }).catch(() => link) };
  }
}

/** Process due queue jobs for a provider. A job leaves the queue on success, conflict or a permanent failure. */
export async function runQueue(deps: SyncDeps, opts: { now?: number; onOutcome?: (job: SyncJob, outcome: SyncOutcome) => void } = {}): Promise<{ done: number; waiting: number }> {
  const now = opts.now ?? (deps.now ?? Date.now)();
  const jobs = (await deps.sync.listJobs()).filter((j) => j.providerId === deps.provider.id);
  let done = 0;
  let waiting = 0;
  for (const job of jobs) {
    if (job.nextAttemptAt > now) {
      waiting++;
      continue;
    }
    const outcome = await syncProject(job.projectId, deps).catch((e: unknown): SyncOutcome => ({ kind: "failed", error: e instanceof Error ? e : new Error(message(e)), retry: false, link: null }));
    opts.onOutcome?.(job, outcome);
    if (outcome.kind === "failed" && outcome.retry) {
      const attempts = job.attempts + 1;
      await deps.sync.updateJob({ ...job, attempts, nextAttemptAt: now + backoffMs(attempts), lastError: message(outcome.error) });
      waiting++;
    } else {
      await deps.sync.removeJob(job.id);
      done++;
    }
  }
  return { done, waiting };
}
