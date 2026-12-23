import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LEGACY_59_TO_CONCEPT_MAP,
  UNMAPPED_LEGACY_LEVELS,
  getCrosswalkForLegacyLevel,
  seedTagsForLegacyLevel,
  buildPaperQuestionMatch,
  validateCrosswalkInvariants,
} from './legacy59Crosswalk';
import { CURRICULUM_MAPPING } from './curriculumMap';

const here = path.dirname(fileURLToPath(import.meta.url));
const questionBank: Array<{ level: number }> = JSON.parse(
  fs.readFileSync(path.join(here, '../../../data/questionBank.json'), 'utf8'),
);

// A tiny evaluator for the only two operators the paper filter uses (equality and $ne),
// so the real filter from buildPaperQuestionMatch can be run against sample documents.
function matches(doc: Record<string, any>, filter: Record<string, any>): boolean {
  return Object.entries(filter).every(([key, cond]) => {
    if (cond && typeof cond === 'object' && '$ne' in cond) return doc[key] !== cond.$ne;
    return doc[key] === cond;
  });
}

test('every crosswalk row agrees with CURRICULUM_MAPPING', () => {
  validateCrosswalkInvariants();
  for (const [legacy, entry] of Object.entries(LEGACY_59_TO_CONCEPT_MAP)) {
    assert.equal(CURRICULUM_MAPPING[entry.mappedLevel]?.conceptId, entry.conceptId, `legacy ${legacy}`);
  }
});

test('rows named in issue #465 map to the expected concepts', () => {
  assert.deepEqual(getCrosswalkForLegacyLevel(26), { mappedLevel: 64, conceptId: 'S5.4' });
  assert.deepEqual(getCrosswalkForLegacyLevel(27), { mappedLevel: 65, conceptId: 'S5.5' });
  assert.deepEqual(getCrosswalkForLegacyLevel(33), { mappedLevel: 66, conceptId: 'S5.6' });
  assert.equal(getCrosswalkForLegacyLevel(43)?.conceptId, 'S6.8');
});

test('the four mixed-review levels and Fractions (45) are not in the crosswalk', () => {
  assert.deepEqual([...UNMAPPED_LEGACY_LEVELS].sort((a, b) => a - b), [23, 35, 45, 48, 59]);
  for (const level of UNMAPPED_LEGACY_LEVELS) {
    assert.equal(getCrosswalkForLegacyLevel(level), null, `legacy ${level} must stay unmapped`);
    assert.deepEqual(seedTagsForLegacyLevel(level), { mappedLevel: null, conceptId: null }, `legacy ${level} must seed untagged`);
  }
});

test('every level in the question bank is either mapped or deliberately unmapped', () => {
  const levels = [...new Set(questionBank.map(q => Number(q.level)))];
  for (const level of levels) {
    const mapped = getCrosswalkForLegacyLevel(level) !== null;
    const unmapped = UNMAPPED_LEGACY_LEVELS.includes(level);
    assert.ok(mapped !== unmapped, `legacy level ${level} must be in exactly one of the crosswalk or UNMAPPED_LEGACY_LEVELS`);
  }
});

test('seeded tags never give a question a level taken from the legacy number', () => {
  for (const q of questionBank) {
    const tags = seedTagsForLegacyLevel(Number(q.level));
    if (UNMAPPED_LEGACY_LEVELS.includes(Number(q.level))) {
      assert.equal(tags.conceptId, null);
      assert.equal(tags.mappedLevel, null);
    } else {
      assert.equal(tags.conceptId, CURRICULUM_MAPPING[tags.mappedLevel as number]?.conceptId);
    }
  }
});

test('the paper filter matches on the concept first', () => {
  // Backend level 43 is "Concept of Zero" (S4.12).
  assert.equal(CURRICULUM_MAPPING[43]?.conceptId, 'S4.12');
  assert.deepEqual(buildPaperQuestionMatch(43), { conceptId: 'S4.12', reviewStatus: { $ne: 'retired' } });
  // A level with no concept falls back to the mapped level.
  const noConcept = 100000;
  assert.deepEqual(buildPaperQuestionMatch(noConcept), { mappedLevel: noConcept, reviewStatus: { $ne: 'retired' } });
});

test('backend level 43 does not return legacy level 43 questions', () => {
  const legacy43 = { level: 43, ...seedTagsForLegacyLevel(43), reviewStatus: 'untagged' };
  assert.equal(matches(legacy43, buildPaperQuestionMatch(43)), false);
  const conceptZero = { level: 90, mappedLevel: 43, conceptId: 'S4.12', reviewStatus: 'mapped' };
  assert.equal(matches(conceptZero, buildPaperQuestionMatch(43)), true);
});

test('a question with no tags, from an unmapped level, is never served', () => {
  const doc = { level: 23, ...seedTagsForLegacyLevel(23), reviewStatus: 'untagged' };
  for (let lvl = 1; lvl <= 109; lvl++) {
    assert.equal(matches(doc, buildPaperQuestionMatch(lvl)), false, `served for level ${lvl}`);
  }
});

test('a retired question is skipped even when its concept matches', () => {
  const retired = { level: 33, mappedLevel: 66, conceptId: 'S5.6', reviewStatus: 'retired' };
  const live = { ...retired, reviewStatus: 'mapped' };
  assert.equal(matches(retired, buildPaperQuestionMatch(66)), false);
  assert.equal(matches(live, buildPaperQuestionMatch(66)), true);
});

test('the paper generator and the seeder use these helpers', () => {
  const db = fs.readFileSync(path.join(here, '../db.ts'), 'utf8');
  const seed = fs.readFileSync(path.join(here, '../seedQuestionBank.ts'), 'utf8');
  assert.match(db, /\$match:\s*buildPaperQuestionMatch\(lvl\)/);
  assert.match(seed, /seedTagsForLegacyLevel\(/);
  // Tags are written on insert, or later only to rows still 'untagged', so a person's decision
  // (mapped or retired) is never overwritten.
  assert.match(seed, /\$setOnInsert:\s*\{[^}]*mappedLevel/);
  assert.match(seed, /filter:\s*\{\s*questionId,\s*reviewStatus:\s*'untagged'\s*\}/);
});
