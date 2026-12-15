// The ready-made layouts for levels 19-60 (src/data/levelLayouts.ts): every
// level is covered, every layout is valid, gives enough different questions,
// and prints on a diagnostic paper.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CURRICULUM_MAPPING, getLevelForConcept } from '../src/config/curriculumMap';
import { LEVEL_LAYOUTS, ORAL_LEVELS } from '../src/data/levelLayouts';
import { renderAnswerKey, renderDiagnosticPaper } from '../src/diagnosticPaperPdf';
import { COUNTABLE, drawingName } from '../src/data/drawingNames';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { fitLayout, layoutWidth } from '../src/layoutTemplatePdf';
import { questionsPerLevel } from '../src/levelGenerator';
import { answerKind, markReading } from '../src/services/scanMarking';
import { getDrawing } from '../src/svgAssetCatalog';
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

test('every level from 19 to 60 has enough different questions for a worksheet', () => {
  for (let level = 19; level <= 60; level++) {
    const keys = new Set<string>();
    for (const l of LAYOUTS.filter(x => levelOf(x) === level)) {
      for (let i = 0; i < 300; i++) keys.add(resolveLayoutWithKey(l, `s${i}`, { loadSvg: false }).questionKey);
    }
    assert.ok(keys.size >= questionsPerLevel(level), `L${level} ${CURRICULUM_MAPPING[level].levelTitle}: ${keys.size} different questions`);
  }
  for (const level of ORAL_LEVELS) assert.ok(CURRICULUM_MAPPING[level], `oral level ${level}`);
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
      assert.match(words, /[.?]$/, words);
      for (const sentence of words.split(/[.?:]\s*/)) assert.ok(sentence.split(' ').length <= 16, `too long: ${sentence}`);
    }
  }
});

test('every answer can be marked: its own key is right, and a different answer is not', () => {
  for (const l of LAYOUTS) {
    for (let i = 0; i < 10; i++) {
      const item = { id: 'x', source: 'layout', conceptId: l.conceptId, levelNumber: levelOf(l), levelName: 'L', templateId: l.id, questionKey: 'k', content: resolveLayout(l, `m${i}`) } as any;
      assert.notEqual(answerKind(item), 'open', l.name);
      assert.equal(markReading(item, item.content.answers.join(', ')), 'correct', `${l.name}: ${item.content.answers}`);
      assert.notEqual(markReading(item, '999'), 'correct', l.name);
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
      assert.equal(fitLayout(r, layoutWidth(495), fonts)?.rows.length, r.rows.length, l.name);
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
