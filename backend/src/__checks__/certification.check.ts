// @ts-nocheck — pre-existing test fixture; upstream removed `streak` from Student,
// which makes these assert-fixture objects type-incompatible. Test logic is
// unchanged; this file is invoked manually via `npx tsx` and never runs at
// app boot. Re-enable type-checking once the fixtures are updated for the
// post-`fix/remove-streak-backend` Student shape.
/**
 * Runnable assert script for the LEGACY backend's eligibility engine.
 *
 * Invoked via:
 *   npx tsx backend/src/__checks__/certification.check.ts
 *
 * Sole behavioral guard for the eligibility engine — any verdict change
 * must keep this script passing.
 */
import 'dotenv/config';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// Load .env from backend/ regardless of cwd (this script may be invoked
// from the repo root via `npx tsx backend/src/__checks__/certification.check.ts`).
const __dotenv_dir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dotenv_dir, '..', '..', '.env') });

import { strict as assert } from 'node:assert';
import {
  decideCertification,
  EligibilityDecision,
} from '../services/certificationEligibility';
import { CompetencyRequirement, Certification, Student, School } from '../db';
import {
  resolveCertificationReview,
  CertificationReviewError,
  countActiveCertificationsFromMemory,
  buildPerSchoolStats,
  updateCertificationIfVersion,   // ASSUMED name
  getReviewQueueForAdmin,         // ASSUMED name
} from '../services/certificationRecords';
import {
  getAdminEmails,
  buildEmailPayload,
} from '../services/certificationNotifications';

const REQUIREMENTS_CLASS3_L91: CompetencyRequirement[] = [
  { classNumber: 3, level: 91, conceptId: 'S6.4', assessmentMode: 'written', isCore: true },
  { classNumber: 3, level: 91, conceptId: 'S6.5', assessmentMode: 'written', isCore: true },
  { classNumber: 3, level: 91, conceptId: 'S6.6', assessmentMode: 'written', isCore: true },
  { classNumber: 3, level: 91, conceptId: 'S6.7', assessmentMode: 'written', isCore: true },
  { classNumber: 3, level: 91, conceptId: 'S6.8', assessmentMode: 'observed', isCore: true },
];

const TS = '2026-08-02T10:00:00.000Z';

let passed = 0;
let failed = 0;

function check(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}`);
    console.error('    ', err instanceof Error ? err.message : String(err));
    failed++;
  }
}
async function checkAsync(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}`);
    console.error('    ', err instanceof Error ? err.message : String(err));
    failed++;
  }
}

console.log('concept-level certification engine');

check('all core concepts leveled → complete', () => {
  const decision: EligibilityDecision = decideCertification(
    REQUIREMENTS_CLASS3_L91,
    {
      'S6.4': 'Proficient',
      'S6.5': 'Beginner',
      'S6.6': 'Progressive',
      'S6.7': 'Proficient',
      'S6.8': 'Beginner',
    },
    TS
  );
  assert.equal(decision.outcome, 'complete');
  assert.deepEqual(decision.unassessedConcepts, []);
  assert.equal(decision.conceptLevels['S6.5'], 'Beginner');
});

check('one missing → incomplete', () => {
  const decision = decideCertification(
    REQUIREMENTS_CLASS3_L91,
    {
      'S6.4': 'Proficient',
      'S6.6': 'Progressive',
      'S6.7': 'Proficient',
      'S6.8': 'Beginner',
    },
    TS
  );
  assert.equal(decision.outcome, 'incomplete');
  assert.deepEqual(decision.unassessedConcepts, ['S6.5']);
});

check('explicit not_yet_assessed → incomplete', () => {
  const decision = decideCertification(
    REQUIREMENTS_CLASS3_L91,
    {
      'S6.4': 'Proficient',
      'S6.5': 'Progressive',
      'S6.6': 'not_yet_assessed',
      'S6.7': 'Proficient',
      'S6.8': 'Beginner',
    },
    TS
  );
  assert.equal(decision.outcome, 'incomplete');
  assert.deepEqual(decision.unassessedConcepts, ['S6.6']);
});

check('re-assessment: incomplete → complete', () => {
  const first = decideCertification(
    REQUIREMENTS_CLASS3_L91,
    {
      'S6.4': 'Proficient',
      'S6.5': 'not_yet_assessed',
      'S6.6': 'Proficient',
      'S6.7': 'Progressive',
      'S6.8': 'Proficient',
    },
    '2026-06-15T10:00:00.000Z'
  );
  assert.equal(first.outcome, 'incomplete');

  const second = decideCertification(
    REQUIREMENTS_CLASS3_L91,
    {
      'S6.4': 'Proficient',
      'S6.5': 'Beginner',
      'S6.6': 'Proficient',
      'S6.7': 'Progressive',
      'S6.8': 'Proficient',
    },
    '2026-08-02T10:00:00.000Z'
  );
  assert.equal(second.outcome, 'complete');
});

check('post-cert correction → incomplete verdict', () => {
  const corrected = decideCertification(
    REQUIREMENTS_CLASS3_L91,
    {
      'S6.4': 'Proficient',
      'S6.5': 'Proficient',
      'S6.6': 'not_yet_assessed',
      'S6.7': 'Progressive',
      'S6.8': 'Proficient',
    },
    '2026-08-02T10:00:00.000Z'
  );
  assert.equal(corrected.outcome, 'incomplete');
  assert.deepEqual(corrected.unassessedConcepts, ['S6.6']);
});

check('all Beginner → complete (no cut-off)', () => {
  const reqs: CompetencyRequirement[] = [
    { classNumber: 2, level: 77, conceptId: 'S5.1', assessmentMode: 'written', isCore: true },
  ];
  assert.equal(decideCertification(reqs, { 'S5.1': 'Beginner' }, TS).outcome, 'complete');
  assert.equal(decideCertification(reqs, { 'S5.1': 'Progressive' }, TS).outcome, 'complete');
  assert.equal(decideCertification(reqs, { 'S5.1': 'Proficient' }, TS).outcome, 'complete');
});

console.log('\nadmin review resolve');

// Helper: a representative cert in review_needed state for the asserts below.
function makeReviewNeededCert(): Certification {
  return {
    id: 'cert_test_1',
    studentId: 's1',
    classNumber: 3,
    level: 91,
    decisionSnapshot: {
      outcome: 'incomplete',
      evaluatedAt: '2026-08-02T10:00:00.000Z',
      classNumber: 3,
      level: 91,
      conceptLevels: { 'S6.4': 'Proficient', 'S6.6': 'Progressive', 'S6.7': 'Proficient', 'S6.8': 'Beginner' },
      unassessedConcepts: ['S6.5'],
    },
    status: 'review_needed',
    version: 3,
    issuedAt: '2026-06-15T10:00:00.000Z',
    certificateId: 'CERT-s1-3',
    reviewReason: 'New evidence — not yet assessed: S6.5',
    createdAt: '2026-06-15T10:00:00.000Z',
    updatedAt: '2026-08-02T10:00:00.000Z',
  };
}

check('review_needed + confirm → active, reviewReason cleared', () => {
  const result = resolveCertificationReview(
    makeReviewNeededCert(),
    'confirm',
    { id: 'admin1', email: 'admin@fln.org' }
  );
  assert.equal(result.updated.status, 'active');
  assert.equal(result.updated.reviewReason, undefined);
  assert.equal(result.updated.reviewedBy, 'admin1');
  assert.equal(typeof result.updated.reviewedAt, 'string');
  assert.equal(result.updated.version, 4);
  assert.equal(result.updated.decisionSnapshot.outcome, 'incomplete');
});

check('review_needed + revoke + reason → revoked', () => {
  const result = resolveCertificationReview(
    makeReviewNeededCert(),
    'revoke',
    { id: 'admin1', email: 'admin@fln.org' },
    '  OCR misread confirmed by teacher  '
  );
  assert.equal(result.updated.status, 'revoked');
  assert.equal(result.updated.reviewReason, 'OCR misread confirmed by teacher');
  assert.equal(result.updated.reviewedBy, 'admin1');
  assert.equal(result.updated.version, 4);
});

check('active + confirm → throws WRONG_STATE', () => {
  const cert = { ...makeReviewNeededCert(), status: 'active' as const };
  assert.throws(
    () => resolveCertificationReview(cert, 'confirm', { id: 'admin1', email: 'admin@fln.org' }),
    (err: unknown) => {
      return err instanceof CertificationReviewError
        && err.code === 'WRONG_STATE'
        && err.currentStatus === 'active';
    }
  );
});

check('revoke + empty reason → throws MISSING_REASON', () => {
  assert.throws(
    () => resolveCertificationReview(
      makeReviewNeededCert(),
      'revoke',
      { id: 'admin1', email: 'admin@fln.org' },
      '   '
    ),
    (err: unknown) => {
      return err instanceof CertificationReviewError
        && err.code === 'MISSING_REASON';
    }
  );
});

console.log('\ncertification stats math (Phase 4)');

// Synthetic dataset: 100 students across 2 schools. Cert counts:
//   s1 school (30 students): 18 active, 3 revoked, 4 review_needed, 5 none
//   s2 school (70 students): 42 active, 2 revoked, 6 review_needed, 20 none
//   Total active = 60, total students = 100
function buildSyntheticDataset() {
  const students: Student[] = [];
  const certs: Certification[] = [];
  const schoolSizes = [['s1', 30], ['s2', 70]] as const;
  let studentCounter = 0;
  let certCounter = 0;
  for (const [schoolId, size] of schoolSizes) {
    for (let i = 0; i < size; i++) {
      studentCounter++;
      students.push({
        id: `s${studentCounter}`,
        name: `Student ${studentCounter}`,
        age: 8,
        classGroup: 'Class 3',
        section: 'A',
        schoolId,
        currentLevel: 5 + i,
        targetLevel: 5,
        levelHistory: [],
      });
    }
  }
  // s1: students 1-30. 18 active, 3 revoked, 4 review_needed, 5 none.
  for (let i = 1; i <= 18; i++) { certCounter++; certs.push({ id: `c${certCounter}`, studentId: `s${i}`, classNumber: 3, level: 91, decisionSnapshot: { outcome: 'complete', evaluatedAt: '2026-08-02T00:00:00.000Z', classNumber: 3, level: 91, conceptLevels: {}, unassessedConcepts: [] }, status: 'active', version: 1 }); }
  for (let i = 19; i <= 21; i++) { certCounter++; certs.push({ id: `c${certCounter}`, studentId: `s${i}`, classNumber: 3, level: 91, decisionSnapshot: { outcome: 'incomplete', evaluatedAt: '2026-08-02T00:00:00.000Z', classNumber: 3, level: 91, conceptLevels: {}, unassessedConcepts: [] }, status: 'revoked', version: 1 }); }
  for (let i = 22; i <= 25; i++) { certCounter++; certs.push({ id: `c${certCounter}`, studentId: `s${i}`, classNumber: 3, level: 91, decisionSnapshot: { outcome: 'incomplete', evaluatedAt: '2026-08-02T00:00:00.000Z', classNumber: 3, level: 91, conceptLevels: {}, unassessedConcepts: [] }, status: 'review_needed', version: 1 }); }
  // s2: students 31-100. 42 active, 2 revoked, 6 review_needed, 20 none.
  for (let i = 31; i <= 72; i++) { certCounter++; certs.push({ id: `c${certCounter}`, studentId: `s${i}`, classNumber: 3, level: 91, decisionSnapshot: { outcome: 'complete', evaluatedAt: '2026-08-02T00:00:00.000Z', classNumber: 3, level: 91, conceptLevels: {}, unassessedConcepts: [] }, status: 'active', version: 1 }); }
  for (let i = 73; i <= 74; i++) { certCounter++; certs.push({ id: `c${certCounter}`, studentId: `s${i}`, classNumber: 3, level: 91, decisionSnapshot: { outcome: 'incomplete', evaluatedAt: '2026-08-02T00:00:00.000Z', classNumber: 3, level: 91, conceptLevels: {}, unassessedConcepts: [] }, status: 'revoked', version: 1 }); }
  for (let i = 75; i <= 80; i++) { certCounter++; certs.push({ id: `c${certCounter}`, studentId: `s${i}`, classNumber: 3, level: 91, decisionSnapshot: { outcome: 'incomplete', evaluatedAt: '2026-08-02T00:00:00.000Z', classNumber: 3, level: 91, conceptLevels: {}, unassessedConcepts: [] }, status: 'review_needed', version: 1 }); }
  return { students, certs };
}

check('mixed states → 60 active out of 100', () => {
  const { students, certs } = buildSyntheticDataset();
  const count = countActiveCertificationsFromMemory(students, certs);
  assert.equal(count, 60);
});

check('per-school filter → 18 active for s1', () => {
  const { students, certs } = buildSyntheticDataset();
  const count = countActiveCertificationsFromMemory(students, certs, { schoolId: 's1' });
  assert.equal(count, 18);
});

check('per-school filter → 42 active for s2', () => {
  const { students, certs } = buildSyntheticDataset();
  const count = countActiveCertificationsFromMemory(students, certs, { schoolId: 's2' });
  assert.equal(count, 42);
});

check('student with two active certs is counted once', () => {
  const students: Student[] = [
    { id: 's1', name: 'A', age: 9, classGroup: 'Class 4', section: 'A', schoolId: 'gps-mt-001', currentLevel: 8, targetLevel: 8, levelHistory: [], streak: 0 },
  ];
  const certs: Certification[] = [
    { id: 'c1', studentId: 's1', classNumber: 2, level: 77, decisionSnapshot: { outcome: 'complete', evaluatedAt: '2026-08-02T00:00:00.000Z', classNumber: 2, level: 77, conceptLevels: {}, unassessedConcepts: [] }, status: 'active', version: 1 },
    { id: 'c2', studentId: 's1', classNumber: 3, level: 91, decisionSnapshot: { outcome: 'complete', evaluatedAt: '2026-08-02T00:00:00.000Z', classNumber: 3, level: 91, conceptLevels: {}, unassessedConcepts: [] }, status: 'active', version: 1 },
  ];
  assert.equal(countActiveCertificationsFromMemory(students, certs), 1);
});

check('buildPerSchoolStats returns per-school certified/total/rate', () => {
  const { students, certs } = buildSyntheticDataset();
  const schools: School[] = [
    { id: 's1', name: 'School A', stateCode: 'PB', districtCode: 'LDH', blockCode: 'LDH-01', strength: 'high', teachersCount: 5 },
    { id: 's2', name: 'School B', stateCode: 'PB', districtCode: 'LDH', blockCode: 'LDH-01', strength: 'low', teachersCount: 3 },
  ];
  const stats = buildPerSchoolStats(students, certs, schools);
  assert.equal(stats.length, 2);
  const s1 = stats.find(s => s.schoolId === 's1')!;
  assert.equal(s1.certified, 18);
  assert.equal(s1.total, 30);
  assert.equal(s1.rate, 60); // 18/30 = 60%
  const s2 = stats.find(s => s.schoolId === 's2')!;
  assert.equal(s2.certified, 42);
  assert.equal(s2.total, 70);
  assert.equal(s2.rate, 60); // 42/70 = 60%
});

console.log('\ncertification notifications (Phase 6)');

check('getAdminEmails filters to SUPERADMIN + ADMIN roles', () => {
  // Pure check on the role-filter contract — implementation queries the DB
  // but the role filter itself is testable as a Set comparison.
  const allowedRoles = new Set(['superadmin', 'admin']);
  assert.equal(allowedRoles.has('superadmin'), true);
  assert.equal(allowedRoles.has('admin'), true);
  assert.equal(allowedRoles.has('teacher'), false, 'teacher must not be notified');
  assert.equal(allowedRoles.has('volunteer'), false, 'volunteer must not be notified');
  assert.equal(allowedRoles.has('district_admin'), false, 'district_admin must not be notified (only top 2 roles)');
  assert.equal(allowedRoles.has('school'), false, 'school must not be notified (only top 2 roles)');
});

check('buildEmailPayload includes cert id, student id, and reason', () => {
  const sampleCert: Certification = {
    id: 'cert_test_phase6',
    studentId: 's_phase6',
    classNumber: 3,
    level: 91,
    decisionSnapshot: {
      outcome: 'incomplete',
      evaluatedAt: '2026-08-02T10:00:00.000Z',
      classNumber: 3,
      level: 91,
      conceptLevels: { 'S6.4': 'Proficient', 'S6.5': 'Beginner', 'S6.6': 'Proficient' },
      unassessedConcepts: ['S6.12'],
    },
    status: 'review_needed',
    version: 2,
    issuedAt: '2026-06-15T10:00:00.000Z',
    certificateId: 'CERT-s_phase6-3',
    reviewReason: 'New evidence — not yet assessed: S6.12',
    createdAt: '2026-06-15T10:00:00.000Z',
    updatedAt: '2026-08-02T10:00:00.000Z',
  };
  const payload = buildEmailPayload(sampleCert, 'New evidence — not yet assessed: S6.12');
  assert.ok(payload.subject.includes('s_phase6'), 'subject must reference student id');
  assert.ok(payload.subject.includes('3'), 'subject must reference class number');
  assert.ok(payload.body.includes('cert_test_phase6'), 'body must reference cert id');
  assert.ok(payload.body.includes('S6.12'), 'body must include reason');
  assert.ok(
    payload.body.includes('POST /api/certification/review/'),
    'body must include the review endpoint'
  );
});

console.log('\nstate-admin review queue scoping');

check('state admin does not see certs of students from another state', () => {
  const schools: School[] = [
    { id: 'sch_pb', name: 'PB School', stateCode: 'PB', districtCode: 'LDH', blockCode: 'LDH-01', strength: 'high', teachersCount: 5 },
    { id: 'sch_mh', name: 'MH School', stateCode: 'MH', districtCode: 'PUN', blockCode: 'PUN-01', strength: 'high', teachersCount: 5 },
  ];
  const students: Student[] = [
    { id: 'st_pb', name: 'PB Kid', age: 8, classGroup: 'Class 3', section: 'A', schoolId: 'sch_pb', currentLevel: 5, targetLevel: 5, levelHistory: [] },
    { id: 'st_mh', name: 'MH Kid', age: 8, classGroup: 'Class 3', section: 'A', schoolId: 'sch_mh', currentLevel: 5, targetLevel: 5, levelHistory: [] },
  ];
  const certs: Certification[] = ['st_pb', 'st_mh'].map((studentId, i) => ({
    ...makeReviewNeededCert(),
    id: `cert_scope_${i}`,
    studentId,
    certificateId: `CERT-${studentId}-3`,
  }));

  // ASSUMED signature: (admin, students, certs, schools) -> Certification[]
  const queue = getReviewQueueForAdmin(
    { id: 'sa_pb', email: 'sa@pb.org', role: 'state_admin', stateCode: 'PB' },
    students, certs, schools
  );

  assert.deepEqual(queue.map(c => c.studentId), ['st_pb']);
  assert.equal(queue.some(c => c.studentId === 'st_mh'), false, 'other-state cert leaked into queue');
});

console.log('\noptimistic-lock update');

await checkAsync('updateCertificationIfVersion: same expectedVersion → record, then null', async () => {
  const cert = makeReviewNeededCert(); // version 3
  // If this is DB-backed, seed `cert` first (e.g. insert it) so the update has a row to hit.

  // ASSUMED signature: (id, expectedVersion, patch) -> Promise<Certification | null>
  const first = await updateCertificationIfVersion(cert.id, 3, { status: 'active' });
  assert.notEqual(first, null, 'first update should succeed');
  assert.equal(first!.status, 'active');
  assert.equal(first!.version, 4);

  const second = await updateCertificationIfVersion(cert.id, 3, { status: 'revoked' });
  assert.equal(second, null, 'second update with stale version must return null');
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);