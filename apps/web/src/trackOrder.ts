/** Putting the tracks in a wanted order from a pasted list of names: "1. Scribble and connect 2. Shapes building ...". */

/** Lower case letters only, a leading "9." and a trailing plural "s" ignored, so "Circle the missing number" finds "Circle the missing numbers". */
export function nameKey(name: string): string {
  return name.toLowerCase().replace(/^\s*\d+\s*\./, '').replace(/[^a-z]/g, '').replace(/s$/, '');
}

/** The names in a pasted list, in order. Numbers followed by a dot start a new name, even when glued to the last word ("small8. Odd one out"); line breaks also split. */
export function parseOrderList(text: string): string[] {
  return text.replace(/\d+\s*\.\s*/g, '\n').split(/\n/).map(x => x.trim()).filter(Boolean);
}

export interface OrderPlan {
  /** Track ids in the wanted order: the listed ones first, then any track the list did not mention, in its current order. */
  ids: string[];
  /** Lines of the list that match no track. */
  unmatched: string[];
  /** Names of tracks the list did not mention. */
  unlisted: string[];
}

export function planOrder(tracks: { id: string; name: string }[], text: string): OrderPlan {
  const byKey = new Map(tracks.map(t => [nameKey(t.name), t.id]));
  const ids: string[] = [];
  const unmatched: string[] = [];
  for (const line of parseOrderList(text)) {
    const id = byKey.get(nameKey(line));
    if (!id) unmatched.push(line);
    else if (!ids.includes(id)) ids.push(id);
  }
  const rest = tracks.filter(t => !ids.includes(t.id));
  return { ids: [...ids, ...rest.map(t => t.id)], unmatched, unlisted: rest.map(t => t.name) };
}
