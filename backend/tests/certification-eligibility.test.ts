import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CompetencyRequirement } from '../src/db';
import { decideCertification } from '../src/services/certificationEligibility';

const requirements: CompetencyRequirement[] = [
  { classNumber: 3, level: 91, conceptId: 'S6.4', assessmentMode: 'written', isCore: true },
  { classNumber: 3, level: 91, conceptId: 'S6.5', assessmentMode: 'written', isCore: true },
  { classNumber: 3, level: 91, conceptId: 'S6.6', assessmentMode: 'written', isCore: true },
  { classNumber: 3, level: 91, conceptId: 'S6.7', assessmentMode: 'written', isCore: true },
  { classNumber: 3, level: 91, conceptId: 'S6.8', assessmentMode: 'observed', isCore: true },
  { classNumber: 3, level: 91, conceptId: 'S6.9', assessmentMode: 'observed', isCore: true },
  { classNumber: 3, level: 91, conceptId: 'S6.10', assessmentMode: 'written', isCore: true },
  { classNumber: 3, level: 91, conceptId: 'S6.12', assessmentMode: 'written', isCore: true },
  { classNumber: 3, level: 91, conceptId: 'S6.13', assessmentMode: 'written', isCore: true },
];

const timestamp = '2026-12-10T12:00:00.000Z';

describe('decideCertification (#844)', () => {
  it('returns complete for every combination of the three levels when all core concepts are assessed', () => {
    const levels = Object.fromEntries(requirements.map((requirement, index) => [
      requirement.conceptId,
      (['Beginner', 'Progressive', 'Proficient'] as const)[index % 3],
    ]));
    const result = decideCertification(requirements, levels, timestamp);

    assert.equal(result.outcome, 'complete');
    assert.deepEqual(Object.keys(result.conceptLevels), requirements.map(r => r.conceptId));
    assert.deepEqual(result.unassessedConcepts, []);
    assert.equal(result.classNumber, 3);
    assert.equal(result.level, 91);
    assert.equal(result.evaluatedAt, timestamp);
  });

  it('returns incomplete and lists every missing core concept without treating Beginner as missing', () => {
    const levels = Object.fromEntries(requirements.map(r => [r.conceptId, 'Beginner' as const]));
    delete (levels as Record<string, string>).S6.8;
    const result = decideCertification(requirements, levels, timestamp);

    assert.equal(result.outcome, 'incomplete');
    assert.equal(result.conceptLevels.S6.4, 'Beginner');
    assert.deepEqual(result.unassessedConcepts, ['S6.8']);
  });

  it('returns complete when all core concepts are Beginner', () => {
    const levels = Object.fromEntries(requirements.map(r => [r.conceptId, 'Beginner' as const]));
    const result = decideCertification(requirements, levels, timestamp);
    assert.equal(result.outcome, 'complete');
    assert.equal(Object.keys(result.conceptLevels).length, requirements.length);
  });

  it('ignores levels for concepts that are not core', () => {
    const mixed = [
      ...requirements,
      { classNumber: 3, level: 91, conceptId: 'S6.14', assessmentMode: 'written' as const, isCore: false },
    ];
    const levels = Object.fromEntries(mixed.map(r => [r.conceptId, 'Proficient' as const]));
    const result = decideCertification(mixed, levels, timestamp);
    assert.equal(result.outcome, 'complete');
    assert.equal('S6.14' in result.conceptLevels, false);
  });

  it('returns incomplete for an empty evidence set and empty requirements safely', () => {
    const missing = decideCertification(requirements, {}, timestamp);
    assert.equal(missing.outcome, 'incomplete');
    assert.deepEqual(missing.unassessedConcepts, requirements.map(r => r.conceptId));

    const empty = decideCertification([], {}, timestamp);
    assert.equal(empty.outcome, 'complete');
    assert.deepEqual(empty.conceptLevels, {});
    assert.deepEqual(empty.unassessedConcepts, []);
    assert.equal(empty.classNumber, 0);
    assert.equal(empty.level, 0);
  });

  it('keeps the requested class and class-end level from the requirement bucket', () => {
    const balvatika = requirements.map(r => ({ ...r, classNumber: 0, level: 46 }));
    const result = decideCertification(
      balvatika,
      Object.fromEntries(balvatika.map(r => [r.conceptId, 'Progressive' as const])),
      timestamp
    );
    assert.equal(result.classNumber, 0);
    assert.equal(result.level, 46);
    assert.equal(result.outcome, 'complete');
  });
});
