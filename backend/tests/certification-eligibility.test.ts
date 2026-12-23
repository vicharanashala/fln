import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CompetencyRequirement, Student } from '../src/db';
import { decideCertification } from '../src/services/certificationEligibility';

const originalCwd = process.cwd();
const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fln-cert-elig-test-'));
fs.mkdirSync(path.join(scratchDir, 'data'), { recursive: true });
process.chdir(scratchDir);
delete process.env.MONGODB_URI;
process.env.NODE_ENV = 'test';

const { dbStore } = await import('../src/db.js');
const { runCertificationEligibilityForStudent } = await import('../src/services/certificationRecords.js');
const { getRequirementsForClassLevel } = await import('../src/services/certificationCompetencyRequirements.js');

await dbStore.init();

after(() => {
  process.chdir(originalCwd);
  fs.rmSync(scratchDir, { recursive: true, force: true });
});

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
    delete (levels as Record<string, string>)['S6.8'];
    const result = decideCertification(requirements, levels, timestamp);

    assert.equal(result.outcome, 'incomplete');
    assert.equal(result.conceptLevels['S6.4'], 'Beginner');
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

function makeStudent(id: string, classGroup: string): Student {
  return {
    id,
    name: `Student ${id}`,
    age: 8,
    classGroup,
    section: 'A',
    schoolId: 'gps-mt-001',
    currentLevel: 70,
    targetLevel: 71,
    levelHistory: [],
  };
}

describe('runCertificationEligibilityForStudent lifecycle (#844)', () => {
  it('does not create a cert when one core concept is not_yet_assessed', async () => {
    const student = makeStudent('stu_elig_incomplete', 'Balvatika');
    await dbStore.addStudent(student);
    const reqs = getRequirementsForClassLevel(0, 46);
    const levels: Record<string, 'Beginner' | 'Progressive' | 'Proficient' | 'not_yet_assessed'> =
      Object.fromEntries(reqs.map(r => [r.conceptId, 'Proficient' as const]));
    levels['S3.5'] = 'not_yet_assessed';

    await runCertificationEligibilityForStudent(student, timestamp, levels);
    const cert = await dbStore.getCertificationByStudentClassLevel(student.id, 0, 46);
    assert.equal(cert, null);
  });

  it('creates an active cert at Balvatika (46) when all core concepts are Beginner (no cutoff)', async () => {
    const student = makeStudent('stu_elig_all_beginner', 'Balvatika');
    await dbStore.addStudent(student);
    const reqs = getRequirementsForClassLevel(0, 46);
    const allBeginner = Object.fromEntries(reqs.map(r => [r.conceptId, 'Beginner' as const]));

    await runCertificationEligibilityForStudent(student, timestamp, allBeginner);
    const cert = await dbStore.getCertificationByStudentClassLevel(student.id, 0, 46);
    assert.ok(cert);
    assert.equal(cert.status, 'active');
    assert.equal(cert.decisionSnapshot.outcome, 'complete');
    assert.deepEqual(cert.decisionSnapshot.unassessedConcepts, []);
    assert.equal(cert.decisionSnapshot.conceptLevels['S3.1'], 'Beginner');
  });

  it('updates stored conceptLevels in place when active cert stays complete and moves to review_needed when a concept becomes unassessed', async () => {
    const student = makeStudent('stu_elig_lifecycle', 'Class 3');
    await dbStore.addStudent(student);
    const reqs = getRequirementsForClassLevel(3, 91);
    const initial = Object.fromEntries(reqs.map(r => [r.conceptId, 'Beginner' as const]));

    await runCertificationEligibilityForStudent(student, '2026-12-01T10:00:00.000Z', initial);
    const created = await dbStore.getCertificationByStudentClassLevel(student.id, 3, 91);
    assert.ok(created);
    assert.equal(created.status, 'active');
    assert.equal(created.decisionSnapshot.conceptLevels['S6.4'], 'Beginner');

    // Empty levels trigger (e.g. #838 not connected yet) must not downgrade an active cert.
    await runCertificationEligibilityForStudent(student, '2026-12-05T10:00:00.000Z', {});
    const untouched = await dbStore.getCertificationByStudentClassLevel(student.id, 3, 91);
    assert.equal(untouched?.status, 'active');
    assert.equal(untouched?.decisionSnapshot.conceptLevels['S6.4'], 'Beginner');

    // Updated levels that remain complete stay active and refresh conceptLevels.
    const improved = { ...initial, S6_unused: 'Proficient' as const, 'S6.4': 'Proficient' as const };
    await runCertificationEligibilityForStudent(student, '2026-12-10T10:00:00.000Z', improved);
    const refreshed = await dbStore.getCertificationByStudentClassLevel(student.id, 3, 91);
    assert.equal(refreshed?.status, 'active');
    assert.equal(refreshed?.decisionSnapshot.conceptLevels['S6.4'], 'Proficient');
    assert.equal('S6_unused' in (refreshed?.decisionSnapshot.conceptLevels ?? {}), false);

    // A core concept becoming unassessed flags active -> review_needed naming the concept.
    const downgraded: Record<string, 'Beginner' | 'Progressive' | 'Proficient' | 'not_yet_assessed'> = {
      ...improved,
      'S6.12': 'not_yet_assessed',
    };
    await runCertificationEligibilityForStudent(student, '2026-12-15T10:00:00.000Z', downgraded);
    const flagged = await dbStore.getCertificationByStudentClassLevel(student.id, 3, 91);
    assert.equal(flagged?.status, 'review_needed');
    assert.equal(flagged?.decisionSnapshot.outcome, 'incomplete');
    assert.ok(flagged?.reviewReason?.includes('S6.12'));
    assert.deepEqual(flagged?.decisionSnapshot.unassessedConcepts, ['S6.12']);
  });
});
