import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getLevelForConcept } from '../src/config/curriculumMap';
import { LEVEL_LAYOUTS } from '../src/data/levelLayouts';
import { resolveLayout } from '../src/services/layoutTemplateEngine';
import { answerKind, markReading, matchRows, rowResult, scanScores, type ScanRow } from '../src/services/scanMarking';
import type { LayoutTemplate } from '../src/types/layoutTemplate';

const layout = (blocks: any[], answers: string[], id = 'i') => ({
  id, source: 'layout', levelNumber: 19, levelName: 'L', conceptId: 'c', templateId: 't', questionKey: id,
  content: { rows: [{ blocks }], answers, plainText: '' },
}) as any;
const box = (label = '', boxes = 1) => ({ type: 'answerBox', span: 12, label, boxes });
const marks = (item: any, cases: Record<string, string>) => {
  for (const [reading, expected] of Object.entries(cases)) assert.equal(markReading(item, reading), expected, `"${reading}"`);
};

test('one number', () => {
  marks(layout([box()], ['7']), { '7': 'correct', '07': 'correct', '7.': 'correct', '7 apples': 'correct', '8': 'wrong', '17': 'wrong', seven: 'check', '7 or 8': 'check', unclear: 'check', '': 'blank', null: 'blank' });
  assert.equal(markReading(layout([box()], ['7']), null), 'blank');
  marks(layout([box()], ['0']), { '0': 'correct', '': 'blank' });
  marks(layout([box('Rs')], ['50']), { 'Rs 50': 'correct', 'Rs. 50': 'correct', '50': 'correct', 'Rs 5': 'wrong' });
  marks(layout([box('', 2)], ['29']), { '2, 9': 'correct', '29': 'correct', '9, 2': 'wrong' });
});

test('an option, read as its letter or its text', () => {
  const shapes = layout([{ type: 'mcq', span: 12, layout: 'stacked', options: ['Square', 'Star', 'Circle', 'Triangle'] }], ['C']);
  marks(shapes, { C: 'correct', 'c)': 'correct', '(C)': 'correct', 'C) Circle': 'correct', circle: 'correct', A: 'wrong', Star: 'wrong', 'A, C': 'check', Hexagon: 'check', '': 'blank' });
  const numbers = layout([{ type: 'mcq', span: 12, layout: 'inline', options: ['4', '2', '6'] }], ['A']);
  marks(numbers, { '4': 'correct', A: 'correct', '2': 'wrong', D: 'check' });
});

test('several boxes are marked in order', () => {
  const three = layout([box(), box(), box()], ['3', '1', '2']);
  marks(three, { '3, 1, 2': 'correct', '3 1 2': 'correct', '3 | 1 | 2': 'correct', '1, 3, 2': 'wrong', '3, null, 2': 'wrong', '3, 1': 'check', 'null, null, null': 'blank', '3, unclear, 2': 'check' });
  marks(layout([box('Fruits'), box('Animals')], ['6', '5']), { 'Fruits 6, Animals 5': 'correct', '6, 5': 'correct', '5, 6': 'wrong' });
  marks(layout([{ type: 'arrange', span: 12, items: [], order: 'asc' }], ['22, 41, 48']), { '22, 41, 48': 'correct', '22,48,41': 'wrong' });
});

test('matching, read by label or by text, in either direction', () => {
  const item = layout([{ type: 'match', span: 12, left: ['3', '7', '12'], right: ['twelve', 'three', 'seven'] }], ['1-B, 2-C, 3-A']);
  marks(item, {
    '1→B, 2→C, 3→A': 'correct', 'B→1, C→2, A→3': 'correct', '3→three, 7→seven, 12→twelve': 'correct', '3-B, 7-C, 12-A': 'correct',
    '1→A, 2→C, 3→B': 'wrong', '1→B, 2→C': 'wrong', 'some lines': 'check', '': 'blank',
  });
});

test('true or false, words and open answers', () => {
  marks(layout([{ type: 'trueFalse', span: 12, statement: 's' }], ['False']), { False: 'correct', f: 'correct', True: 'wrong', maybe: 'check' });
  marks(layout([box()], ['Any pattern of the two shapes that repeats']), { 'circle, star, circle': 'check', '': 'blank' });
});

test('every ready-made template: its own key is correct, another answer is not, nothing is blank', () => {
  let open = 0;
  LEVEL_LAYOUTS.forEach((l, i) => {
    for (let s = 0; s < 8; s++) {
      const content = resolveLayout({ ...l, id: `L${i}` } as LayoutTemplate, `s${s}`);
      const item = { id: `${i}`, source: 'layout', levelNumber: getLevelForConcept(l.conceptId)!.levelNumber, content } as any;
      const key = content.answers.join(', ');
      assert.equal(markReading(item, ''), 'blank', l.name);
      if (answerKind(item) === 'open') { open++; assert.equal(markReading(item, 'circle'), 'check', l.name); continue; }
      assert.equal(markReading(item, key), 'correct', `${l.name}: ${key}`);
      const other = l.name === 'Draw the shape' ? (key === 'circle' ? 'star' : 'circle') : /^[A-D]$/.test(key) ? (key === 'A' ? 'B' : 'A') : key.includes('-') ? key.replace(/-([ABC])/g, (_, c) => `-${{ A: 'B', B: 'C', C: 'A' }[c as 'A']}`) : key.split(', ').map(() => '99999').join(', ');
      assert.equal(markReading(item, other), 'wrong', `${l.name}: ${other} for ${key}`);
    }
  });
  assert.equal(open, 0, 'every ready-made question can be marked');
});

test('rows are matched by printed number, then by position', () => {
  const at = (r: ReturnType<typeof matchRows>) => r.rows.map(x => x?.reading ?? null);
  assert.deepEqual(at(matchRows(3, ['a', 'b', 'c'], ['Q1. x', 'Q2. y', 'Q3. z'])), ['a', 'b', 'c']);
  assert.deepEqual(at(matchRows(4, ['a', 'b', 'd'], ['Q1. x', '2) y', 'Q 4: z'])), ['a', 'b', null, 'd']);
  assert.deepEqual(at(matchRows(4, ['a', 'b', 'c', 'd'], ['x', 'Q2. y', '', 'z'])), ['a', 'b', 'c', 'd']);
  assert.deepEqual(at(matchRows(3, ['a', 'b', 'c'], ['x', '6 of these triangles', '2 tens and 3 ones'])), ['a', 'b', 'c']);
  const extra = matchRows(2, ['a', 'b', 'c'], ['Q1.', '', 'Q2.']);
  assert.deepEqual([at(extra), extra.extra], [['a', 'c'], 1]);
  assert.equal(matchRows(2, ['a', 'b', 'c'], []).extra, 1);
});

test('reading and marks are scored apart', () => {
  const items = ['7', '5', '3'].map((a, i) => layout([box()], [a], `i${i}`));
  const row = (i: number, reading: string, over: Partial<ScanRow> = {}): ScanRow => ({ itemId: `i${i}`, reading, readQuestion: '', checked: null, written: null, manualResult: null, ...over });
  const scores = scanScores(items, [
    row(0, '1', { checked: 'misread', written: '7' }), // misread, but the child was right
    row(1, '9', { checked: 'right' }), // wrong on purpose, and read correctly
    row(2, 'three'),
  ]);
  assert.deepEqual(scores.reading, { right: 1, checked: 2, unchecked: 1 });
  assert.deepEqual(scores.marks, { correct: 1, wrong: 1, blank: 0, check: 1, total: 3 });
  assert.equal(rowResult(items[2], row(2, 'three', { manualResult: 'correct' })), 'correct');
  assert.equal(rowResult(items[1], row(1, '9', { manualResult: 'correct' })), 'wrong', 'a person decides only what could not be marked');
});
