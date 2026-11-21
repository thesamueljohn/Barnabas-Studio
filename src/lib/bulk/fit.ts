/** Pure text-fit rules. Heights are measured elsewhere (Konva) and passed in. */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type FitIssue =
  | { kind: "off-page"; layer: string; page: number; overBy: number }
  | { kind: "overlap"; layer: string; page: number; with: string }
  | { kind: "grew"; layer: string; page: number; percent: number };

/** Allow a little growth (font metrics, one extra wrap) before calling it a problem. */
export const GROWTH_TOLERANCE = 1.15;

export interface FitInput {
  layer: string;
  page: number;
  /** The text box as laid out in the template, with the template's own text measured. */
  before: Box;
  /** Height of the same box with the generated text. */
  afterHeight: number;
  pageHeight: number;
  /** Other layers on the page (not the text itself). */
  others: readonly { name: string; box: Box }[];
}

const overlapsX = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width;

/**
 * Issues for one text layer: it runs off the bottom of the page, it now collides with a layer that sat
 * below it in the template, or it simply grew a lot (it may still look fine, so that one is a hint).
 */
export function fitIssues(i: FitInput): FitIssue[] {
  const issues: FitIssue[] = [];
  const bottom = i.before.y + i.afterHeight;
  if (bottom > i.pageHeight + 1) issues.push({ kind: "off-page", layer: i.layer, page: i.page, overBy: Math.round(bottom - i.pageHeight) });

  const wasBottom = i.before.y + i.before.height;
  for (const o of i.others) {
    const wasBelow = o.box.y >= wasBottom - 1;
    if (wasBelow && overlapsX(i.before, o.box) && o.box.y < bottom - 1) {
      issues.push({ kind: "overlap", layer: i.layer, page: i.page, with: o.name });
      break; // one is enough to flag the layer
    }
  }

  if (i.before.height > 0 && i.afterHeight > i.before.height * GROWTH_TOLERANCE + 2) {
    issues.push({ kind: "grew", layer: i.layer, page: i.page, percent: Math.round((i.afterHeight / i.before.height - 1) * 100) });
  }
  return issues;
}

export function describeIssue(issue: FitIssue, multiPage: boolean): string {
  const where = multiPage ? ` (page ${issue.page})` : "";
  switch (issue.kind) {
    case "off-page":
      return `“${issue.layer}”${where} runs ${issue.overBy}px past the bottom of the page.`;
    case "overlap":
      return `“${issue.layer}”${where} now overlaps “${issue.with}”.`;
    case "grew":
      return `“${issue.layer}”${where} is ${issue.percent}% taller than in the template.`;
  }
}

/** Off-page and overlap are real problems; growth alone is only a hint. */
export const isSerious = (issue: FitIssue) => issue.kind !== "grew";
