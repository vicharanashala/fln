import { describe, expect, it } from 'vitest';
import type { PictureCatalog } from './types';
import {
  emptyEntries, entryDrawings, entryKind, entryLabel, isTicked, setAllTicked, setDrawingTicked, tickedCount, toggleEntry,
  type PictureVariable,
} from './pictureChoice';

const d = (id: string) => ({ id, label: id.split('/')[1] });
const catalog: PictureCatalog = {
  categories: [
    { id: 'animals', label: 'Animals', sampleDrawingId: 'animals/ant', drawings: ['animals/ant', 'animals/bee', 'animals/shark'].map(d) },
    { id: 'transport', label: 'Transport', sampleDrawingId: 'transport/bus', drawings: ['transport/bus', 'transport/car'].map(d) },
  ],
  aliases: [{ id: 'vehicles', label: 'Vehicles (now Transport)', drawingIds: ['transport/bus', 'transport/car'] }],
};
const pic = (over: Partial<PictureVariable> = {}): PictureVariable => ({ name: 'pic', kind: 'svg', themeIds: [], ...over });

describe('picture choices', () => {
  it('choosing a category ticks every drawing in it', () => {
    const v = toggleEntry(pic(), 'animals', catalog);
    expect(v.themeIds).toEqual(['animals']);
    expect(v.excludedDrawingIds).toBeUndefined();
    expect(tickedCount(v, 'animals', catalog)).toEqual({ ticked: 3, total: 3 });
  });

  it('unticking a drawing excludes only that drawing', () => {
    const v = setDrawingTicked(toggleEntry(pic(), 'animals', catalog), 'animals/shark', false, catalog);
    expect(v.excludedDrawingIds).toEqual(['animals/shark']);
    expect(isTicked(v, 'animals/shark')).toBe(false);
    expect(isTicked(v, 'animals/bee')).toBe(true);
    expect(tickedCount(v, 'animals', catalog)).toEqual({ ticked: 2, total: 3 });
    expect(setDrawingTicked(v, 'animals/shark', true, catalog).excludedDrawingIds).toBeUndefined();
  });

  it('clear all leaves a category with nothing to show, and select all restores it', () => {
    const cleared = setAllTicked(toggleEntry(pic(), 'animals', catalog), 'animals', false, catalog);
    expect(emptyEntries(cleared, catalog)).toEqual(['animals']);
    expect(emptyEntries(setAllTicked(cleared, 'animals', true, catalog), catalog)).toEqual([]);
  });

  it('removing a category forgets its unticks, so choosing it again starts fully ticked', () => {
    let v = toggleEntry(toggleEntry(pic(), 'animals', catalog), 'transport', catalog);
    v = setDrawingTicked(setDrawingTicked(v, 'animals/shark', false, catalog), 'transport/car', false, catalog);
    v = toggleEntry(v, 'animals', catalog);
    expect(v.themeIds).toEqual(['transport']);
    expect(v.excludedDrawingIds).toEqual(['transport/car']);
    expect(tickedCount(toggleEntry(v, 'animals', catalog), 'animals', catalog).ticked).toBe(3);
  });

  it('older stored entries are understood: an old theme id and a single drawing', () => {
    expect(entryKind('vehicles', catalog)).toBe('alias');
    expect(entryDrawings('vehicles', catalog).map(x => x.id)).toEqual(['transport/bus', 'transport/car']);
    expect(entryKind('animals/bee', catalog)).toBe('drawing');
    expect(entryLabel('animals/bee', catalog)).toBe('bee');
    expect(tickedCount(pic({ themeIds: ['vehicles'] }), 'vehicles', catalog)).toEqual({ ticked: 2, total: 2 });
    expect(entryKind('gone', catalog)).toBe('unknown');
  });
});
