import { toast } from "sonner";
import type { EditorStore } from "@/lib/editor/store";
import { canUseFilePicker, pickOpenFile } from "./files";
import { useFileLinks } from "./link-store";
import { navigateTo } from "./navigate";
import { errorMessage, exportProjectFile, importTbcsFile, saveProjectAs, saveProjectToLink, type SaveOutcome } from "./service";

const note = (o: SaveOutcome) => o.warnings.forEach((w) => toast.warning(w, { duration: 8000 }));

/**
 * Ctrl+S. Always saves on this device (what autosave does, but now). If the design is linked to a `.tbcs`
 * file it is rewritten too; otherwise the toast says honestly that only the device copy exists.
 */
export async function saveNow(store: EditorStore): Promise<void> {
  await store.getState().flush();
  if (store.getState().saveStatus !== "saved") return;
  const project = store.getState().project;
  try {
    const r = await saveProjectToLink(project);
    if (r === null) {
      toast.success("Saved on this device. Use Save As to also keep a .tbcs file.", { id: "save-now", duration: 2500 });
    } else if (r === "denied") {
      toast.error("Saved on this device, but the browser didn't allow writing to the linked file. Use Save As to choose it again.", { id: "save-now", duration: 8000 });
    } else {
      useFileLinks.getState().markSaved(project.id, r.fileName, project);
      toast.success(`Saved to ${r.fileName} and on this device.`, { id: "save-now", duration: 2500 });
      note(r);
    }
  } catch (e) {
    toast.error(`Saved on this device, but writing the file failed: ${errorMessage(e, "unknown problem")}`, { id: "save-now", duration: 8000 });
  }
}

export async function saveAs(store: EditorStore): Promise<void> {
  await store.getState().flush();
  const project = store.getState().project;
  try {
    const r = await saveProjectAs(project);
    if (!r) return;
    if (r.mode === "file") {
      useFileLinks.getState().markSaved(project.id, r.fileName, project);
      toast.success(`Saved to ${r.fileName}. Ctrl+S will keep it up to date.`);
    } else {
      toast.success(`Downloaded ${r.fileName}. This browser can't keep a link to the file, so save again to refresh it.`, { duration: 6000 });
    }
    note(r);
  } catch (e) {
    toast.error(`Couldn't save the file: ${errorMessage(e, "unknown problem")}`);
  }
}

export async function exportCopy(store: EditorStore): Promise<void> {
  await store.getState().flush();
  try {
    const r = await exportProjectFile(store.getState().project);
    toast.success(`Downloaded ${r.fileName}.`);
    note(r);
  } catch (e) {
    toast.error(`Couldn't export the file: ${errorMessage(e, "unknown problem")}`);
  }
}

/** Import a `.tbcs` Blob as a new design and open it. */
export async function openTbcsBlob(file: Blob, handle: Parameters<typeof importTbcsFile>[1] = null, name?: string): Promise<boolean> {
  const id = toast.loading("Opening project file…");
  try {
    const r = await importTbcsFile(file, handle, name);
    toast.success(`Opened “${r.project.name}” as a new design in your library.`, { id });
    r.warnings.forEach((w) => toast.warning(w, { duration: 8000 }));
    navigateTo(`/design/${r.project.id}`);
    return true;
  } catch (e) {
    toast.error(errorMessage(e, "This file couldn't be opened."), { id, duration: 10_000 });
    return false;
  }
}

/** Open… : choose a file, then import it. */
export async function openFromPicker(): Promise<void> {
  try {
    const picked = await pickOpenFile();
    if (!picked) return;
    await openTbcsBlob(picked.file, picked.handle, picked.file.name);
  } catch (e) {
    toast.error(errorMessage(e, "Couldn't open the file picker."));
  }
}

export const filePickerSupported = canUseFilePicker;
