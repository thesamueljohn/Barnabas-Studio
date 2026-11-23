/** Fuzzy ranking for the command palette. Pure, so it is unit-tested. */
export interface Rankable {
  id: string;
  label: string;
  group: string;
  keywords?: string;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");

/**
 * Score one item for a query, or null if it doesn't match. Every word of the query must match somewhere
 * (start of a word beats inside a word beats scattered letters), so "exp png" finds "Export as PNG".
 */
export function scoreItem(item: Rankable, query: string): number | null {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return 0;
  const label = norm(item.label);
  const hay = `${label} ${norm(item.group)} ${norm(item.keywords ?? "")}`;
  let total = 0;
  for (const w of words) {
    const at = hay.indexOf(w);
    if (at === 0) total += 100;
    else if (at > 0 && /\W/.test(hay[at - 1]!)) total += 70;
    else if (at > 0) total += 40;
    else {
      // Scattered letters, in order, within the label only.
      let i = 0;
      for (const ch of label) if (ch === w[i]) i++;
      if (i < w.length) return null;
      total += 15;
    }
  }
  if (label.startsWith(words[0]!)) total += 25;
  return total - label.length * 0.1; // shorter labels first among equals
}

/** Matching items best-first; an empty query keeps the given order. */
export function rank<T extends Rankable>(items: readonly T[], query: string): T[] {
  if (!query.trim()) return [...items];
  return items
    .map((item, order) => ({ item, order, score: scoreItem(item, query) }))
    .filter((x): x is { item: T; order: number; score: number } => x.score !== null)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map((x) => x.item);
}
