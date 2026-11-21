import Konva from "konva";
import { textConfig } from "@/lib/canvas/nodeConfig";
import type { Project, TextElement } from "@/lib/document/schema";
import { fontUsesOf } from "@/hooks/use-fonts-ready";
import { ensureFontsLoaded } from "@/lib/fonts/registry";

/** Height Konva gives a text layer with its current text. Fonts must be loaded first. */
export function measureTextHeight(el: TextElement): number {
  return new Konva.Text(textConfig(el)).height();
}

/** Load every font the design uses so measuring and rendering match. */
export async function prepareFonts(project: Project): Promise<void> {
  await ensureFontsLoaded(project.pages.flatMap((p) => fontUsesOf(p)));
}
