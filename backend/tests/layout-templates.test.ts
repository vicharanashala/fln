import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  evaluate, fill, ExpressionError, resolveLayout, validateLayoutTemplate, nearbyDistractors, createRng,
  resolveLayoutWithKey, countDistinctQuestions, drawValues,
} from '../src/services/layoutTemplateEngine';
import { dbStore } from '../src/db';
import { generateQuestionsFromLayouts, levelPrintsFromLayouts, stripPreviewMarkup } from '../src/services/layoutTemplateGeneration';
import { drawLayout, measureLayout } from '../src/layoutTemplatePdf';
import type { LayoutTemplate } from '../src/types/layoutTemplate';

function template(over: Partial<LayoutTemplate> = {}): LayoutTemplate {
  return {
    id: 'LT-test',
    name: 'Add two numbers with pictures',
    conceptId: 'S1.5',
    levelNumber: 5,
    levelName: 'Counting Small Sets (1-3)',
    questionFamily: 'operation',
    answerFormat: 'mcq-4',
    variables: [
      { name: 'a', kind: 'int', min: 1, max: 9 },
      { name: 'b', kind: 'int', min: 1, max: 9 },
      { name: 'sum', kind: 'calc', expr: 'a + b' },
      { name: 'pic', kind: 'svg', themeIds: ['fruits'] },
      { name: 'thing', kind: 'pick', values: ['apples', 'mangoes'] },
    ],
    constraints: ['a > b'],
    rows: [
      { id: 'r1', blocks: [{ id: 'b1', type: 'text', span: 12, props: { text: 'Ravi has {{a}} {{thing}} and gets {{b}} more. How many now?', size: 'md', bold: false, align: 'left' } }] },
      { id: 'r2', blocks: [
        { id: 'b2', type: 'picture', span: 6, props: { svgVar: 'pic', count: '{{a}}', size: 'sm', perRow: 5 } },
        { id: 'b3', type: 'picture', span: 6, props: { svgVar: 'pic', count: '{{b}}', size: 'sm', perRow: 5 } },
      ] },
      { id: 'r3', blocks: [{ id: 'b4', type: 'mcq', span: 12, props: { answer: '{{sum}}', distractors: [], optionCount: 4, layout: 'inline' } }] },
    ],
    status: 'approved',
    createdBy: 'u', createdByEmail: 'u@x', createdAt: '', updatedAt: '', updatedByEmail: 'u@x', deletedAt: null,
    ...over,
  };
}

test('expressions: arithmetic, precedence, comparisons and functions', () => {
  const s = { a: 7, b: 3, w: 'apples' };
  assert.equal(evaluate('a + b * 2', s), 13);
  assert.equal(evaluate('(a + b) * 2', s), 20);
  assert.equal(evaluate('a > b && b >= 3', s), 1);
  assert.equal(evaluate('max(a, b, 10) - abs(-2)', s), 8);
  assert.equal(evaluate('w', s), 'apples');
  assert.equal(evaluate('w == w', s), 1);
  assert.equal(fill('{{a}} + {{b}} = {{a + b}}', s), '7 + 3 = 10');
  assert.equal(fill('{{a / 2}}', s), '3.5');
});

test('expressions: nothing outside the grammar runs', () => {
  for (const bad of ['process.exit()', 'a; b', 'constructor', 'a[0]', 'require("fs")', '`x`', 'c + 1', '1 / 0', 'foo(1)']) {
    assert.throws(() => evaluate(bad, { a: 1, b: 2 }), ExpressionError, bad);
  }
});

test('same template and seed give the same question and key; another seed changes it', () => {
  const t = template();
  const one = resolveLayout(t, 'seed-1');
  assert.deepEqual(resolveLayout(t, 'seed-1'), one);
  const others = ['seed-2', 'seed-3', 'seed-4', 'seed-5'].map(s => resolveLayout(t, s).plainText);
  assert.ok(others.some(p => p !== one.plainText));
});

test('constraints always hold and the MCQ key letter points at the right answer', () => {
  const t = template();
  for (let i = 0; i < 100; i++) {
    const r = resolveLayout(t, `s${i}`);
    const a = Number(r.values.a), b = Number(r.values.b);
    assert.ok(a > b, 'a > b');
    const mcq = r.rows[2].blocks[0];
    assert.equal(mcq.type, 'mcq');
    if (mcq.type !== 'mcq') continue;
    assert.equal(mcq.options.length, 4);
    assert.equal(new Set(mcq.options).size, 4, 'options are distinct');
    const idx = r.answers[0].charCodeAt(0) - 65;
    assert.equal(mcq.options[idx], String(a + b));
    assert.equal(r.answerType, 'choice');
    assert.deepEqual(r.choices, mcq.options);
    const pics = r.rows[1].blocks;
    assert.equal(pics[0].type === 'picture' && pics[0].count, a);
    assert.ok(pics[0].type === 'picture' && pics[0].svg, 'picture markup is loaded for preview');
    assert.ok(pics[0].type === 'picture' && pics[1].type === 'picture' && pics[0].variant?.file === pics[1].variant?.file, 'both groups show the same picture');
  }
});

test('answer keys for true/false, fill in the blanks, match and arrange', () => {
  const t = template({
    answerFormat: 'fill-blanks',
    variables: [{ name: 'a', kind: 'int', min: 2, max: 5 }, { name: 'b', kind: 'int', min: 6, max: 9 }],
    constraints: [],
    rows: [
      { id: 'r1', blocks: [{ id: 't', type: 'trueFalse', span: 12, props: { statement: '{{a}} is less than {{b}}', truth: 'a < b' } }] },
      { id: 'r2', blocks: [{ id: 'f', type: 'fillBlank', span: 12, props: { text: '{{a}} + __ = {{a + b}}', answers: ['{{b}}'] } }] },
      { id: 'r3', blocks: [{ id: 'm', type: 'match', span: 12, props: { pairs: [{ left: '{{a}}', right: 'small' }, { left: '{{b}}', right: 'big' }] } }] },
      { id: 'r4', blocks: [{ id: 'o', type: 'arrange', span: 12, props: { items: ['{{b}}', '{{a}}', '{{a + b}}'], order: 'asc' } }] },
    ],
  });
  const r = resolveLayout(t, 'k');
  const a = Number(r.values.a), b = Number(r.values.b);
  assert.equal(r.answers[0], 'True');
  assert.equal(r.answers[1], String(b));
  const m = r.rows[2].blocks[0];
  assert.ok(m.type === 'match');
  if (m.type === 'match') {
    // "1-X": left item 1 pairs with the right item at letter X.
    assert.equal(m.right[r.answers[2].split(', ')[0].charCodeAt(2) - 65], 'small');
  }
  assert.equal(r.answers[3], [a, b, a + b].join(', '));
});

test('nearby distractors are distinct, never negative and never the answer', () => {
  const rng = createRng('x');
  for (const ans of ['0', '1', '5', '100']) {
    const d = nearbyDistractors(ans, 3, rng);
    assert.equal(d.length, 3);
    assert.ok(!d.includes(ans));
    assert.ok(d.every(x => Number(x) >= 0));
    assert.equal(new Set(d).size, 3);
  }
});

test('validation explains what to fix', () => {
  assert.deepEqual(validateLayoutTemplate(template()), []);
  const errs = (o: Partial<LayoutTemplate>) => validateLayoutTemplate(template(o)).join(' | ');
  assert.match(errs({ rows: [] }), /at least one row/);
  assert.match(errs({ constraints: ['a > 100'] }), /No values satisfied/);
  assert.match(errs({ variables: [{ name: 'a', kind: 'int', min: 9, max: 1 }] }), /min is bigger than max/);
  assert.match(errs({ variables: [{ name: 'pic', kind: 'svg', themeIds: ['no-such-theme'] }] }), /unknown picture "no-such-theme"/);
  assert.match(errs({ rows: [{ id: 'r', blocks: [{ id: 'x', type: 'text', span: 12, props: { text: 'hi', size: 'md', bold: false, align: 'left' } }] }] }), /Add a block the child answers in/);
  assert.match(errs({ rows: [{ id: 'r', blocks: [
    { id: 'x', type: 'answerBox', span: 8, props: { label: '', answer: '1', boxes: 1 } },
    { id: 'y', type: 'answerBox', span: 8, props: { label: '', answer: '1', boxes: 1 } },
  ] }] }), /wider than the page/);
  assert.match(errs({ rows: [{ id: 'r', blocks: [{ id: 'x', type: 'answerBox', span: 12, props: { label: '', answer: '{{zzz}}', boxes: 1 } }] }] }), /Unknown variable "zzz"/);
});

test('stored questions keep a picture file reference, not the markup', () => {
  const stored = stripPreviewMarkup(resolveLayout(template(), 'p'));
  const pic = stored.rows[1].blocks[0];
  assert.ok(pic.type === 'picture' && pic.svg === null && pic.variant?.file);
});

test('PDF: measured height equals drawn height, and every block type draws', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fonts = { fontFor: (_t: string, b?: boolean) => (b ? bold : font) };
  const page = doc.addPage([595, 842]);
  const all = template({
    rows: [
      ...template().rows,
      { id: 'r9', blocks: [
        { id: 'n', type: 'number', span: 3, props: { value: '{{a}}', boxed: true, size: 'lg' } },
        { id: 'ab', type: 'answerBox', span: 5, props: { label: 'Answer:', answer: '{{sum}}', boxes: 2 } },
        { id: 'tf', type: 'trueFalse', span: 4, props: { statement: '{{a}} > {{b}}', truth: 'a > b' } },
      ] },
      { id: 'r10', blocks: [{ id: 'd', type: 'divider', span: 12, props: {} as any }] },
      { id: 'r11', blocks: [{ id: 'sp', type: 'spacer', span: 12, props: { height: 5 } }] },
      { id: 'r12', blocks: [
        { id: 'fb', type: 'fillBlank', span: 6, props: { text: '{{a}} + __ = {{sum}}', answers: ['{{b}}'] } },
        { id: 'ar', type: 'arrange', span: 6, props: { items: ['{{a}}', '{{b}}', '{{sum}}'], order: 'desc' } },
      ] },
      { id: 'r13', blocks: [{ id: 'mt', type: 'match', span: 12, props: { pairs: [{ left: '{{a}}', right: 'x' }, { left: '{{b}}', right: 'y' }] } }] },
    ],
  });
  const layout = stripPreviewMarkup(resolveLayout(all, 'pdf'));
  const measured = measureLayout(layout, 495, fonts);
  const drawn = drawLayout(page, layout, 50, 780, 495, fonts);
  assert.ok(measured > 100);
  assert.equal(Math.round(drawn * 100), Math.round(measured * 100));
  const bytes = await doc.save();
  assert.ok(bytes.length > 2000);
});

/** "a + 3 = ?" with a from 1 to `max`: exactly `max` different questions, wrong options generated. */
function smallLayout(max: number, over: Partial<LayoutTemplate> = {}): LayoutTemplate {
  return template({
    id: `LT-small-${max}`,
    conceptId: 'S3.1', levelNumber: 19,
    variables: [{ name: 'a', kind: 'int', min: 1, max }, { name: 'b', kind: 'int', min: 3, max: 3 }],
    constraints: [],
    rows: [
      { id: 'r1', blocks: [{ id: 't', type: 'text', span: 12, props: { text: '{{a}} + {{b}} = ?', size: 'md', bold: false, align: 'left' } }] },
      { id: 'r2', blocks: [{ id: 'm', type: 'mcq', span: 12, props: { answer: '{{a + b}}', distractors: [], optionCount: 4, layout: 'inline' } }] },
    ],
    ...over,
  });
}

async function withApproved<T>(layouts: LayoutTemplate[], fn: () => Promise<T>): Promise<T> {
  const original = dbStore.getApprovedLayoutTemplatesByConcept;
  dbStore.getApprovedLayoutTemplatesByConcept = async () => layouts;
  try { return await fn(); } finally { dbStore.getApprovedLayoutTemplatesByConcept = original; }
}
const askFor = (levelNumber: number) => generateQuestionsFromLayouts('S3.1', { count: 5, levelNumber, subLevel: 0 });

test('repeat key ignores generated wrong options but keeps authored ones', () => {
  const keys = new Set<string>(), texts = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const r = resolveLayoutWithKey(smallLayout(2), `s${i}`);
    keys.add(r.questionKey);
    texts.add(r.layout.plainText);
  }
  assert.equal(keys.size, 2);
  assert.ok(texts.size > 2, 'the printed options do differ between draws');
  const authored = smallLayout(1);
  (authored.rows[1].blocks[0].props as any).distractors = ['{{c}}'];
  authored.variables = [...authored.variables, { name: 'c', kind: 'int', min: 10, max: 13 }];
  assert.equal(countDistinctQuestions(authored, 10), 4);
});

test('repeat key ignores the shuffle of arrange and match items', () => {
  const t = template({
    variables: [], constraints: [],
    rows: [
      { id: 'r1', blocks: [{ id: 'o', type: 'arrange', span: 12, props: { items: ['1', '2', '3', '4'], order: 'asc' } }] },
      { id: 'r2', blocks: [{ id: 'm', type: 'match', span: 12, props: { pairs: [{ left: '1', right: 'x' }, { left: '2', right: 'y' }] } }] },
    ],
  });
  assert.equal(countDistinctQuestions(t, 5), 1);
});

test('a paper never repeats a question, and falls back when the layout cannot fill it', async () => {
  for (let i = 0; i < 10; i++) {
    const qs = await withApproved([smallLayout(5)], () => askFor(19));
    assert.equal(qs.length, 5);
    assert.equal(new Set(qs.map(q => q.layout!.values.a)).size, 5);
  }
  assert.deepEqual(await withApproved([smallLayout(2)], () => askFor(19)), []);
  // A small layout is still used when another layout supplies the rest, and the overlap is not repeated.
  const mixed = await withApproved([smallLayout(2), smallLayout(5)], () => askFor(19));
  assert.equal(new Set(mixed.map(q => q.layout!.values.a)).size, 5);
});

test('layouts are used for levels 19 to 46 only', async () => {
  for (const [level, expected] of [[2, false], [18, false], [19, true], [46, true], [47, false], [109, false]] as const) {
    assert.equal(levelPrintsFromLayouts(level), expected, `level ${level}`);
    assert.equal((await withApproved([smallLayout(9)], () => askFor(level))).length, expected ? 5 : 0, `level ${level}`);
  }
});

test('excluded values are never drawn, and excluding everything is explained', () => {
  const v = { name: 'a', kind: 'int' as const, min: 1, max: 1000, exclude: Array.from({ length: 999 }, (_, i) => i + 1) };
  assert.equal(drawValues({ variables: [v], constraints: [] }, createRng('x')).a, 1000);
  const all = smallLayout(2, { variables: [{ name: 'a', kind: 'int', min: 1, max: 2, exclude: [1, 2, 7] }, { name: 'b', kind: 'int', min: 3, max: 3 }] });
  assert.match(validateLayoutTemplate(all).join(' | '), /all values are excluded/);
  assert.throws(() => resolveLayout(all, 's'), ExpressionError);
});

test('a block width of 0 is refused, not read as full width', () => {
  const t = smallLayout(5);
  t.rows[0].blocks[0].span = 0;
  assert.match(validateLayoutTemplate(t).join(' | '), /width must be a whole number from 1 to 12/);
  assert.equal(resolveLayout(t, 's').rows[0].blocks[0].span, 1);
});

// ------------------------------------------------------------ pictures from the SVG library

const withPicture = (pic: Record<string, unknown>) => template({
  variables: template().variables.map(v => (v.name === 'pic' ? { name: 'pic', kind: 'svg', ...pic } as any : v)),
});
const pictureOf = (t: LayoutTemplate, seed: string) =>
  (resolveLayout(t, seed).rows.flatMap(r => r.blocks).filter(b => b.type === 'picture') as any[]);
const seeds = (n: number) => Array.from({ length: n }, (_, i) => `seed-${i}`);

test('an unticked drawing never appears, and every other drawing in the category can', () => {
  const t = withPicture({ themeIds: ['animals'], excludedDrawingIds: ['animals/shark', 'animals/octopus'] });
  assert.deepEqual(validateLayoutTemplate(t), []);
  const used = new Set(seeds(500).map(s => pictureOf(t, s)[0].variant.variantId));
  assert.ok(!used.has('animals/shark') && !used.has('animals/octopus'));
  assert.equal(used.size, 21);
});

test('several categories with unticks: every question shows a ticked drawing from one of them', () => {
  const t = withPicture({ themeIds: ['fruits', 'transport'], excludedDrawingIds: ['fruits/kiwi', 'transport/rocket', 'transport/ship'] });
  const used = new Set(seeds(400).map(s => pictureOf(t, s)[0].variant.variantId));
  for (const id of used) assert.match(id, /^(fruits|transport)\//);
  assert.ok(!used.has('fruits/kiwi') && !used.has('transport/rocket') && !used.has('transport/ship'));
  assert.ok([...used].some(id => id.startsWith('fruits/')) && [...used].some(id => id.startsWith('transport/')));
});

test('one picture variable shows the same drawing in every block of a question', () => {
  const t = withPicture({ themeIds: ['animals', 'birds'], excludedDrawingIds: ['animals/ant'] });
  for (const s of seeds(50)) {
    const [first, second] = pictureOf(t, s);
    assert.equal(first.variant.variantId, second.variant.variantId);
    assert.ok(first.svg?.startsWith('<svg'), 'the preview carries the drawing');
  }
});

test('templates saved before unticking existed, and old theme ids, resolve as before', () => {
  const plain = withPicture({ themeIds: ['vehicles'] });
  assert.deepEqual(validateLayoutTemplate(plain), []);
  for (const s of seeds(30)) assert.match(pictureOf(plain, s)[0].variant.variantId, /^transport\//);
  assert.deepEqual(pictureOf(plain, 'same').map(b => b.variant), pictureOf(withPicture({ themeIds: ['vehicles'], excludedDrawingIds: [] }), 'same').map(b => b.variant));
  assert.equal(pictureOf(withPicture({ themeIds: ['vegetables/carrot'] }), 'x')[0].variant.variantId, 'vegetables/carrot');
});

test('picture choices that leave nothing to show are refused with a clear message', () => {
  const errs = (pic: Record<string, unknown>) => validateLayoutTemplate(withPicture(pic)).join(' | ');
  assert.match(errs({ themeIds: [] }), /choose at least one picture category/);
  assert.match(errs({ themeIds: ['fruits/dragonfruit'] }), /unknown picture "fruits\/dragonfruit"/);
  assert.match(errs({ themeIds: ['fruits'], excludedDrawingIds: ['fruits/dragonfruit'] }), /unknown unticked picture "fruits\/dragonfruit"/);
  assert.match(errs({ themeIds: ['fruits'], excludedDrawingIds: 'fruits/apple' }), /must be a list of picture ids/);
  const allFruits = ['apple', 'cherries', 'coconut', 'grapes', 'kiwi', 'mango', 'orange', 'pear', 'pineapple', 'strawberry', 'watermelon'].map(f => `fruits/${f}`);
  assert.match(errs({ themeIds: ['fruits', 'transport'], excludedDrawingIds: allFruits }), /every picture in "Fruits" is unticked/);
  // The other category still has pictures, but a fully unticked category is still refused so the author notices.
  assert.doesNotMatch(errs({ themeIds: ['fruits', 'transport'], excludedDrawingIds: allFruits }), /Transport/);
});
