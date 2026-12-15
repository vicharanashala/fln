// The ready-made layouts for levels 19-60 (src/data/levelLayouts.ts): every
// level is covered, every layout is valid, gives enough different questions,
// and prints on a diagnostic paper.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CURRICULUM_MAPPING, getLevelForConcept } from '../src/config/curriculumMap';
import { LEVEL_LAYOUTS, ORAL_LEVELS } from '../src/data/levelLayouts';
import { renderAnswerKey, renderDiagnosticPaper } from '../src/diagnosticPaperPdf';
import { questionsPerLevel } from '../src/levelGenerator';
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
