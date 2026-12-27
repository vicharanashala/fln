// The ready-made layouts for all 109 levels (src/data/levelLayouts.ts): every
// level is covered, every layout is valid, gives enough different questions,
// and prints on a diagnostic paper.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CURRICULUM_MAPPING, getLevelForConcept } from '../src/config/curriculumMap';
import { LEVEL_LAYOUTS, ORAL_LEVELS } from '../src/data/levelLayouts';
import { renderAnswerKey, renderDiagnosticPaper } from '../src/diagnosticPaperPdf';
import { getAssessmentMode } from '../src/config/assessmentMode';
import { COUNTABLE, drawingName } from '../src/data/drawingNames';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { fitLayout, layoutWidth } from '../src/layoutTemplatePdf';
import { questionsPerLevel } from '../src/levelGenerator';
import { answerKind, markReading } from '../src/services/scanMarking';
import { getDrawing } from '../src/svgAssetCatalog';
import { buildFigure, numberInWords, type FigureKind } from '../src/services/layoutFigures';
import { readPdf } from './helpers/pdfText';
import { resolveLayout, resolveLayoutWithKey, validateLayoutTemplate } from '../src/services/layoutTemplateEngine';
import type { LayoutTemplate } from '../src/types/layoutTemplate';

const full = (l: (typeof LEVEL_LAYOUTS)[number], i: number) => ({ ...l, id: `LT-${i}`, status: 'approved' }) as LayoutTemplate;
const LAYOUTS = LEVEL_LAYOUTS.map(full);
const levelOf = (l: LayoutTemplate) => getLevelForConcept(l.conceptId)!.levelNumber;

test('every layout is valid, and names are unique within a level', () => {
  for (const l of LAYOUTS) assert.deepEqual(validateLayoutTemplate(l), [], l.name);
  const names = LAYOUTS.map(l => `${l.conceptId} ${l.name}`);
  assert.equal(new Set(names).size, names.length);
});

test('every level has enough different questions for a worksheet', () => {
  for (let level = 1; level <= 109; level++) {
    const keys = new Set<string>();
    for (const l of LAYOUTS.filter(x => levelOf(x) === level)) {
      for (let i = 0; i < 300; i++) keys.add(resolveLayoutWithKey(l, `s${i}`, { loadSvg: false }).questionKey);
    }
    assert.ok(keys.size >= questionsPerLevel(level), `L${level} ${CURRICULUM_MAPPING[level].levelTitle}: ${keys.size} different questions`);
  }
  // A level the curriculum checks by watching the child has a task for the teacher.
  for (const level of Object.values(CURRICULUM_MAPPING)) {
    if (getAssessmentMode(level.conceptId) === 'observed') assert.ok(ORAL_LEVELS.includes(level.levelNumber), `L${level.levelNumber} has no teacher task`);
  }
});

test('a choice never offers its answer twice, and every answer is filled in', () => {
  for (const l of LAYOUTS) {
    for (let i = 0; i < 40; i++) {
      const r = resolveLayout(l, `c${i}`);
      assert.ok(r.answers.length > 0 && r.answers.every(a => a.trim() && !a.includes('{{')), l.name);
      if (r.choices) assert.equal(new Set(r.choices).size, r.choices.length, l.name);
    }
  }
});

test('every layout prints on a paper and on its key, whatever values are drawn', async () => {
  for (const l of LAYOUTS) {
    const items = Array.from({ length: 12 }, (_, i) => ({
      id: `${i}`, source: 'layout', conceptId: l.conceptId, levelNumber: levelOf(l), levelName: 'L', templateId: l.id, questionKey: `${i}`, content: resolveLayout(l, `p${i}`),
    })) as any;
    await assert.doesNotReject(() => renderDiagnosticPaper({ name: 'P', items }), l.name);
    await assert.doesNotReject(() => renderAnswerKey({ name: 'P', items }), l.name);
  }
});

test('the words are clear: a short bold question first, nothing vague, nothing left unfilled', () => {
  for (const l of LAYOUTS) {
    for (let i = 0; i < 20; i++) {
      const r = resolveLayout(l, `w${i}`);
      const first = r.rows[0].blocks[0];
      assert.ok(first.type === 'text' && first.bold, `${l.name}: starts with the question in bold`);
      const words = first.type === 'text' ? first.text : '';
      assert.doesNotMatch(words, /\b(this|these|that|those|other picture|picture|your own|any)\b/i, words);
      assert.doesNotMatch(words, /\{\{|undefined|\b1 \w+s (?!does)/, words);
      assert.match(words, /[.?]"?$/, words);
      for (const sentence of words.split(/[.?:]"?\s*/)) assert.ok(sentence.split(' ').length <= 16, `too long: ${sentence}`);
    }
  }
});

test('every answer can be marked: its own key is right, and a different answer is not', () => {
  for (const l of LAYOUTS) {
    for (let i = 0; i < 10; i++) {
      const item = { id: 'x', source: 'layout', conceptId: l.conceptId, levelNumber: levelOf(l), levelName: 'L', templateId: l.id, questionKey: 'k', content: resolveLayout(l, `m${i}`) } as any;
      assert.notEqual(answerKind(item), 'open', l.name);
      assert.equal(markReading(item, item.content.answers.join(', ')), 'correct', `${l.name}: ${item.content.answers}`);
      assert.notEqual(markReading(item, '99999'), 'correct', l.name);
    }
  }
});

test('every layout fits the page as designed, without being rearranged', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fonts = { fontFor: (_: string, b?: boolean) => (b ? bold : font) };
  for (const l of LAYOUTS) {
    for (let i = 0; i < 30; i++) {
      const r = resolveLayout(l, `f${i}`);
      assert.equal(fitLayout(r, layoutWidth(495), fonts)?.rows.length, r.rows.length, `${l.name}: ${r.plainText}`);
    }
  }
});

test('things to count exist in the library and have a name', () => {
  for (const id of COUNTABLE) {
    assert.ok(getDrawing(id), id);
    assert.notEqual(drawingName(id).one, '', id);
  }
  assert.deepEqual(drawingName('fruits/mango'), { one: 'mango', many: 'mangoes', a: 'a mango' });
  assert.equal(drawingName('transport/aeroplane').a, 'an aeroplane');
  assert.equal(drawingName('animals/fish').many, 'fish');
});

test('matching never prints the partners already side by side', () => {
  for (const l of LAYOUTS.filter(x => x.answerFormat === 'matching')) {
    for (let i = 0; i < 60; i++) assert.notEqual(resolveLayout(l, `o${i}`).answers[0], '1-A, 2-B, 3-C', l.name);
  }
});

test('a teacher task is printed on its own page, after the child\'s questions', async () => {
  const item = (l: LayoutTemplate, i: number) => ({ id: `${i}`, source: 'layout', conceptId: l.conceptId, levelNumber: levelOf(l), levelName: 'L', templateId: l.id, questionKey: `${i}`, content: resolveLayout(l, 'T') }) as any;
  const task = LAYOUTS.find(l => l.answerFormat === 'observed')!;
  const written = LAYOUTS.find(l => l.answerFormat !== 'observed')!;
  const pages = await readPdf(await renderDiagnosticPaper({ name: 'P', items: [item(written, 1), item(task, 2)] }));
  assert.equal(pages.length, 2);
  const texts = pages.map(p => p.texts.map(t => t.text).join(' '));
  assert.ok(!texts[0].includes('For the teacher') && texts[1].includes('For the teacher'));
  assert.match(texts[1], /A\) +Yes.*B\) +With help.*C\) +Not yet/);
});

test('figures: the marks match the numbers, and bad numbers are refused', () => {
  const marks = (kind: FigureKind, values: string, k: string) => buildFigure(kind, values.split(',')).marks.filter(m => m.k === k).length;
  assert.equal(marks('tally', '13', 'line'), 13);
  assert.equal(marks('blocks', '0, 0, 7', 'rect'), 7);
  assert.equal(buildFigure('fraction', ['3', '8', 'bar']).marks.filter(m => m.k === 'rect' && m.fill).length, 3);
  assert.equal(marks('grid', '1100, 1111', 'rect'), 6);
  assert.equal(marks('calendar', '2, 30', 'text'), 7 + 30);
  for (const [kind, values] of [['clock', '13, 0'], ['fraction', '9, 8'], ['bars', 'Cats, 11'], ['sum', '4, /, 2'], ['angle', 'x'], ['tally', '']] as [FigureKind, string][]) {
    assert.throws(() => buildFigure(kind, values.split(',')), /figure needs/, kind);
  }
});

test('numbers are written in words', () => {
  assert.deepEqual([7, 20, 47, 100, 347, 5003, 42600].map(numberInWords), ['seven', 'twenty', 'forty-seven', 'one hundred', 'three hundred forty-seven', 'five thousand three', 'forty-two thousand six hundred']);
});
