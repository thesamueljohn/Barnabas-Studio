import { TBCS_EXTENSION, TBCS_MIME } from "./format";

/** The slice of the File System Access API we use (Chromium browsers). Everything degrades to download / <input type=file>. */
export interface FileHandleLike {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
  queryPermission?(d: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission?(d: { mode: "readwrite" }): Promise<PermissionState>;
}

interface PickerWindow {
  showSaveFilePicker?: (o: unknown) => Promise<FileHandleLike>;
  showOpenFilePicker?: (o: unknown) => Promise<FileHandleLike[]>;
}

const types = [{ description: "Barnabas Studio project", accept: { [TBCS_MIME]: [TBCS_EXTENSION], "application/zip": [TBCS_EXTENSION] } }];
const win = () => (typeof window === "undefined" ? ({} as PickerWindow) : (window as unknown as PickerWindow));

export const canUseFilePicker = (): boolean => typeof win().showSaveFilePicker === "function";
const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

/** Ask where to save. Returns null if the user cancels. Only call from a user gesture. */
export async function pickSaveHandle(suggestedName: string): Promise<FileHandleLike | null> {
  try {
    return (await win().showSaveFilePicker!({ suggestedName, types, excludeAcceptAllOption: true })) ?? null;
  } catch (e) {
    if (isAbort(e)) return null;
    throw e;
  }
}

export interface PickedFile {
  file: File;
  /** Present when the browser let us keep a handle (so Save can write back to the same file). */
  handle: FileHandleLike | null;
}

/** Ask for a file to open. Returns null if the user cancels. Only call from a user gesture. */
export async function pickOpenFile(): Promise<PickedFile | null> {
  const open = win().showOpenFilePicker;
  if (open) {
    try {
      const [handle] = await open({ types, multiple: false });
      return handle ? { file: await handle.getFile(), handle } : null;
    } catch (e) {
      if (isAbort(e)) return null;
      throw e;
    }
  }
  return new Promise<PickedFile | null>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = `${TBCS_EXTENSION},application/zip`;
    input.addEventListener("change", () => resolve(input.files?.[0] ? { file: input.files[0], handle: null } : null));
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

/** Make sure we may write to a remembered file. Must run from a user gesture when the browser needs to ask. */
export async function ensureWritable(handle: FileHandleLike): Promise<boolean> {
  try {
    if (!handle.queryPermission) return true;
    if ((await handle.queryPermission({ mode: "readwrite" })) === "granted") return true;
    return (await handle.requestPermission?.({ mode: "readwrite" })) === "granted";
  } catch {
    return false;
  }
}

export async function writeToHandle(handle: FileHandleLike, blob: Blob): Promise<void> {
  const w = await handle.createWritable();
  try {
    await w.write(blob);
  } finally {
    await w.close();
  }
}
