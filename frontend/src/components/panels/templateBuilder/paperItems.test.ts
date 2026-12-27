import { describe, expect, it } from 'vitest';
import { levelRanges, moveItem, removeItem, replaceItem, shortfallMessages, type PaperItem } from './paperItems';

const item = (id: string): PaperItem => ({ id, source: 'bank', levelNumber: 19, levelName: 'L', questionKey: id, signature: 's', content: {} });
const list = ['a', 'b', 'c', 'd', 'e'].map(item);
const ids = (items: PaperItem[]) => items.map(i => i.id).join('');

describe('arranging a paper', () => {
  it('moves a question up, down and to the top', () => {
    expect(ids(moveItem(list, 4, 0))).toBe('eabcd');
    expect(ids(moveItem(list, 1, 2))).toBe('acbde');
    expect(ids(moveItem(list, 0, 4))).toBe('bcdea');
  });

  it('leaves the list alone at its ends', () => {
    expect(moveItem(list, 0, -1)).toBe(list);
    expect(moveItem(list, 4, 5)).toBe(list);
    expect(moveItem(list, -1, 2)).toBe(list);
  });

  it('removes and swaps one question without touching the others', () => {
    expect(ids(removeItem(list, 'c'))).toBe('abde');
    const swapped = replaceItem(list, 'c', item('x'));
    expect(ids(swapped)).toBe('abxde');
    expect(swapped[0]).toBe(list[0]);
  });
});

describe('messages', () => {
  it('says which level fell short and by how much', () => {
    expect(shortfallMessages([
      { levelNumber: 21, levelName: 'Counting', requested: 2, added: 0 },
      { levelNumber: 22, levelName: 'Sorting', requested: 2, added: 0 },
      { levelNumber: 23, levelName: 'Shapes', requested: 3, added: 1 },
    ])).toEqual([
      'Nothing more to print from levels 21-22. Approve a template in Question templates, or add approved questions to the question bank.',
      'Level 23 (Shapes) gave 1 of 3 questions.',
    ]);
  });

  it('shortens runs of levels', () => {
    expect(levelRanges([19, 20, 21, 25, 30, 31])).toBe('19-21, 25, 30-31');
    expect(levelRanges([])).toBe('');
  });
});
