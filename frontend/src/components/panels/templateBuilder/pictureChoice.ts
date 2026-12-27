// What a Picture variable's choices mean, kept apart from the picker UI so it can be tested.
//
// A Picture variable stores the categories it uses (`themeIds`) and the drawings the author
// unticked (`excludedDrawingIds`). Choosing a category ticks every drawing in it; unticking one
// adds it to the excluded list for this variable only. Older templates may also hold an old theme
// id (`vehicles`) or a single drawing (`fruits/apple`); those still work and are shown as the
// drawings they stand for, but the picker never creates them.

import type { LayoutVariable, PictureCatalog } from './types';

export type PictureVariable = Extract<LayoutVariable, { kind: 'svg' }>;
export interface DrawingRef { id: string; label: string }
export type EntryKind = 'category' | 'alias' | 'drawing' | 'unknown';

const titleFromId = (id: string) => {
  const name = id.split('/').pop() ?? id;
  return name.charAt(0).toUpperCase() + name.slice(1).replace(/-/g, ' ');
};

export function drawingIndex(catalog: PictureCatalog): Map<string, DrawingRef> {
  return new Map(catalog.categories.flatMap(c => c.drawings.map(d => [d.id, d] as const)));
}

export function entryKind(id: string, catalog: PictureCatalog): EntryKind {
  if (catalog.categories.some(c => c.id === id)) return 'category';
  if (catalog.aliases.some(a => a.id === id)) return 'alias';
  if (drawingIndex(catalog).has(id)) return 'drawing';
  return 'unknown';
}

export function entryLabel(id: string, catalog: PictureCatalog): string {
  return catalog.categories.find(c => c.id === id)?.label
    ?? catalog.aliases.find(a => a.id === id)?.label
    ?? drawingIndex(catalog).get(id)?.label
    ?? titleFromId(id);
}

/** The drawings a stored entry stands for. */
export function entryDrawings(id: string, catalog: PictureCatalog): DrawingRef[] {
  const category = catalog.categories.find(c => c.id === id);
  if (category) return category.drawings;
  const index = drawingIndex(catalog);
  const alias = catalog.aliases.find(a => a.id === id);
  if (alias) return alias.drawingIds.map(d => index.get(d) ?? { id: d, label: titleFromId(d) });
  const one = index.get(id);
  return one ? [one] : [];
}

const excludedOf = (v: PictureVariable) => new Set(v.excludedDrawingIds ?? []);

/** How many of an entry's drawings are ticked, out of how many. */
export function tickedCount(v: PictureVariable, id: string, catalog: PictureCatalog): { ticked: number; total: number } {
  const all = entryDrawings(id, catalog);
  const excluded = excludedOf(v);
  return { ticked: all.filter(d => !excluded.has(d.id)).length, total: all.length };
}

export function isTicked(v: PictureVariable, drawingId: string): boolean {
  return !excludedOf(v).has(drawingId);
}

/**
 * Keep only exclusions that still matter: a drawing that no chosen entry contains is dropped, so
 * removing a category forgets its unticks and choosing it again starts with every drawing ticked.
 */
function tidy(v: PictureVariable, themeIds: string[], excluded: Set<string>, catalog: PictureCatalog): PictureVariable {
  const inUse = new Set(themeIds.flatMap(id => entryDrawings(id, catalog).map(d => d.id)));
  const kept = [...excluded].filter(id => inUse.has(id)).sort();
  const next: PictureVariable = { ...v, themeIds };
  if (kept.length) next.excludedDrawingIds = kept;
  else delete next.excludedDrawingIds;
  return next;
}

/** Choose a category with every drawing ticked, or remove it along with its unticks. */
export function toggleEntry(v: PictureVariable, id: string, catalog: PictureCatalog): PictureVariable {
  const chosen = v.themeIds.includes(id);
  const excluded = excludedOf(v);
  if (chosen) return tidy(v, v.themeIds.filter(x => x !== id), excluded, catalog);
  for (const d of entryDrawings(id, catalog)) excluded.delete(d.id);
  return tidy(v, [...v.themeIds, id], excluded, catalog);
}

export function setDrawingTicked(v: PictureVariable, drawingId: string, ticked: boolean, catalog: PictureCatalog): PictureVariable {
  const excluded = excludedOf(v);
  if (ticked) excluded.delete(drawingId);
  else excluded.add(drawingId);
  return tidy(v, v.themeIds, excluded, catalog);
}

/** Select all or clear all drawings of one chosen entry. */
export function setAllTicked(v: PictureVariable, id: string, ticked: boolean, catalog: PictureCatalog): PictureVariable {
  const excluded = excludedOf(v);
  for (const d of entryDrawings(id, catalog)) {
    if (ticked) excluded.delete(d.id);
    else excluded.add(d.id);
  }
  return tidy(v, v.themeIds, excluded, catalog);
}

/** Chosen entries that have no ticked drawing left; the backend refuses to save these. */
export function emptyEntries(v: PictureVariable, catalog: PictureCatalog): string[] {
  return v.themeIds.filter(id => tickedCount(v, id, catalog).ticked === 0);
}
