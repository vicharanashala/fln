import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Keep the file-backed DB isolated from backend/data/db.json before importing dbStore.
const originalCwd = process.cwd();
const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fln-feedback-report-test-'));
fs.mkdirSync(path.join(scratchDir, 'data'), { recursive: true });
process.chdir(scratchDir);
delete process.env.MONGODB_URI;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'feedback-report-test-secret';
process.env.SEED_DEMO_PASSWORD = 'TestPass@123';

const { dbStore, UserRole } = await import('../src/db');
const { JWT_SECRET } = await import('../src/auth');
const { registerStudentRoutes } = await import('../src/routes/students');
const { buildFeedbackReport, FeedbackScopeError } = await import('../src/services/feedbackReport');
const { CURRICULUM_MAPPING } = await import('../src/config/curriculumMap');
const express = (await import('express')).default;
const jwt = (await import('jsonwebtoken')).default;

await dbStore.init();

const app = express();
app.use(express.json());
registerStudentRoutes(app);
const server: http.Server = await new Promise(resolve => {
  const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
});
const baseUrl = `http://127.0.0.1:${(server.address() as import('net').AddressInfo).port}`;

const tokenFor = (email: string) => jwt.sign({ email }, JWT_SECRET, { expiresIn: '1h' });

// Identify seeded schools & teachers cleanly for isolation/IDOR checks
const seededUsers = await dbStore.getUsers();
const seededSchools = await dbStore.getSchools();
const teachers = seededUsers.filter(
  u => u.role === UserRole.TEACHER && u.schoolId && !u.isBanned,
);
const teacherSchool1 = teachers[0];
const teacherSchool2 = teachers.find(t => t.schoolId !== teacherSchool1?.schoolId);
const school1 = seededSchools.find(s => s.id === teacherSchool1?.schoolId)!;
const school2 = seededSchools.find(s => s.id === teacherSchool2?.schoolId)!;
const outOfStateAdmin = seededUsers.find(
  u => u.role === UserRole.ADMIN && u.stateCode && u.stateCode !== school1?.stateCode,
);
const unassignedVolunteer = seededUsers.find(
  u => u.role === UserRole.VOLUNTEER && !(u.assignedSchools ?? []).includes(school1?.id),
);
const superadmin = seededUsers.find(u => u.role === UserRole.SUPERADMIN)!;

assert.ok(school1 && school2 && teacherSchool1 && teacherSchool2 && superadmin, 'Expected seeded teachers at two distinct schools and superadmin');

async function seedTestStudent(
  id: string,
  classGroup: string,
  schoolId: string = school1.id,
  name: string = `Student ${id}`,
) {
  await dbStore.addStudent({
    id,
    name,
    schoolId,
    classGroup,
    currentLevel: null,
    currentSubLevel: 0,
    targetLevel: null,
    levelHistory: [],
    aadharMasked: 'XXXX-XXXX-9999',
    guardianContact: '9999999999',
    address: 'Secret Private Address',
  } as any);
}

function makeWsQuestions(conceptAttempts: Array<[string, number, boolean]>, studentId: string) {
  const questions: any[] = [];
  const results: any[] = [];
  let qCounter = 0;
  for (const [conceptId, count, isCorrect] of conceptAttempts) {
    for (let i = 0; i < count; i++) {
      qCounter += 1;
      const qid = `${conceptId}_Q${qCounter}`;
      questions.push({
        question_id: qid,
        question: `Question for ${conceptId} #${qCounter}`,
        answer: '5',
        answer_type: 'number',
        topic: 'Test',
        subtopic: 'Test',
        difficulty: 'easy',
        source_level: 19,
        conceptId,
      });
      results.push({
        questionId: `${studentId}_${qid}`,
        submittedAnswer: isCorrect ? '5' : '0',
        isCorrect,
      });
    }
  }
  return { questions, results };
}

async function addWrittenReport(opts: {
  id: string;
  studentId: string;
  worksheetId: string;
  cycle?: 'Baseline' | 'Mid-year' | 'End-of-year';
  worksheetCycle?: 'Baseline' | 'Mid-year' | 'End-of-year';
  timestamp?: string;
  items: Array<[string, number, boolean]>;
  omitWorksheet?: boolean;
}) {
  const { questions, results } = makeWsQuestions(opts.items, opts.studentId);
  if (!opts.omitWorksheet) {
    await dbStore.addWorksheet({
      id: opts.worksheetId,
      title: `WS ${opts.worksheetId}`,
      schoolId: school1.id,
      createdBy: teacherSchool1.email,
      createdAt: opts.timestamp ?? '2026-06-01T10:00:00Z',
      ...(opts.worksheetCycle ? { cycle: opts.worksheetCycle } : {}),
      questions,
    } as any);
  }
  await dbStore.addEvaluationReport({
    id: opts.id,
    studentId: opts.studentId,
    worksheetId: opts.worksheetId,
    ...(opts.cycle ? { cycle: opts.cycle } : {}),
    score: results.filter(r => r.isCorrect).length,
    totalQuestions: results.length,
    conceptMastery: {},
    narrative: 'Test report',
    recommendedLevel: 19,
    timestamp: opts.timestamp ?? '2026-06-01T10:00:00Z',
    questionResults: results,
  } as any);
}

async function addObs(opts: {
  id: string;
  studentId: string;
  conceptId: string;
  cycle: string;
  rating: 'Beginner' | 'Progressive' | 'Proficient';
  notYetAssessed?: boolean;
  updatedAt?: string;
  observedAt?: string;
  selfCorrected?: boolean;
  strategyUsed?: 'fingers' | 'counters' | 'mental' | 'written' | 'guessed' | 'remembered';
}) {
  const now = opts.updatedAt ?? opts.observedAt ?? '2026-06-02T10:00:00Z';
  await dbStore.upsertObservationRecord({
    id: opts.id,
    studentId: opts.studentId,
    conceptId: opts.conceptId,
    teacherId: teacherSchool1.id,
    teacherEmail: teacherSchool1.email,
    schoolId: school1.id,
    classId: 'c-bal-1',
    cycle: opts.cycle,
    rating: opts.rating,
    notYetAssessed: opts.notYetAssessed ?? false,
    observedAt: opts.observedAt ?? now,
    createdAt: now,
    updatedAt: now,
    ...(opts.selfCorrected !== undefined ? { selfCorrected: opts.selfCorrected } : {}),
    ...(opts.strategyUsed ? { strategyUsed: opts.strategyUsed } : {}),
  });
}

// Track banned teacher dynamically without affecting school1 tests
const bannedTeacherEmail = 'banned-feedback-teacher@fln.org';
before(async () => {
  await dbStore.addUser({
    id: 'u-fb-banned',
    name: 'Banned Teacher',
    email: bannedTeacherEmail,
    role: UserRole.TEACHER,
    schoolId: school1.id,
    isBanned: true,
    passwordHash: 'not-used-in-jwt-tests',
  } as any);
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve, reject) => server.close(err => (err ? reject(err) : resolve())));
  process.chdir(originalCwd);
  fs.rmSync(scratchDir, { recursive: true, force: true });
});

test('1. All concepts Proficient: no challenges, no suggestions, every stage concept in strengths', async () => {
  const sid = 'fb_all_prof';
  await seedTestStudent(sid, 'Balvatika');
  const stage3 = Object.values(CURRICULUM_MAPPING).filter(c => c.stage === 3);

  await addWrittenReport({
    id: 'rep_all_prof',
    studentId: sid,
    worksheetId: 'ws_all_prof',
    cycle: 'Baseline',
    items: stage3.map(c => [c.conceptId, 2, true]),
  });
  for (const c of stage3) {
    await addObs({
      id: `obs_all_${c.conceptId}`,
      studentId: sid,
      conceptId: c.conceptId,
      cycle: 'Baseline',
      rating: 'Proficient',
    });
  }

  const report = await buildFeedbackReport(sid, 'Baseline');
  assert.equal(report.classNumber, 0);
  assert.deepEqual(report.challenges, []);
  assert.deepEqual(report.suggestions, []);
  assert.deepEqual(report.notYetAssessed, []);
  assert.equal(report.strengths.length, stage3.length);
  for (const c of report.competencies) {
    assert.equal(c.level, 'Proficient');
  }
});

test('2 & 3. Mixed levels: competency level is lowest assessed concept & unassessed concepts stay only under notYetAssessed', async () => {
  const sid = 'fb_mixed';
  await seedTestStudent(sid, 'Balvatika');

  // C-8.5 has S3.1 (written, Proficient) and S3.3 (written, Beginner) -> C-8.5 must be Beginner
  // C-8.3 has S3.2 (both, obs=Proficient, written=Proficient) and S3.6 (written, Progressive 1/2) -> C-8.3 must be Progressive
  await addWrittenReport({
    id: 'rep_mixed',
    studentId: sid,
    worksheetId: 'ws_mixed',
    cycle: 'Baseline',
    items: [
      ['S3.1', 3, true],
      ['S3.3', 2, false],
      ['S3.2', 2, true],
      ['S3.6', 1, true],
      ['S3.6', 1, false],
    ],
  });
  await addObs({
    id: 'obs_mixed_s32',
    studentId: sid,
    conceptId: 'S3.2',
    cycle: 'Baseline',
    rating: 'Proficient',
  });

  const report = await buildFeedbackReport(sid, 'Baseline');
  const c85 = report.competencies.find(g => g.competencyCode === 'C-8.5');
  const c83 = report.competencies.find(g => g.competencyCode === 'C-8.3');
  assert.equal(c85?.level, 'Beginner');
  assert.equal(c83?.level, 'Progressive');
  assert.deepEqual(report.strengths, ['S3.1', 'S3.2']);
  assert.deepEqual(report.challenges, ['S3.3']);
  // Unassessed concepts must appear ONLY in notYetAssessed, never in challenges or competencies
  assert.ok(report.notYetAssessed.includes('S3.4'));
  assert.ok(!report.challenges.includes('S3.4'));
  assert.ok(!report.competencies.flatMap(g => g.concepts).some(c => c.id === 'S3.4'));
});

test('4, 5, 6, 7. Core-first suggestions, prerequisite satisfaction/blocking, and max 3 limit', async () => {
  const sid = 'fb_prereq';
  await seedTestStudent(sid, 'Balvatika');

  // Non-core S3.20 = Beginner (no unmet prereqs), S3.10 = Beginner, Core S3.5 = Beginner, Core S3.7 = Beginner
  // Chain: S3.1 (core, Beginner) -> S3.2 (core, Beginner) -> S3.6 (non-core, Beginner)
  // Because S3.1 is Beginner, S3.2 and S3.6 have unsatisfied prerequisites and must NOT be suggested first!
  await addWrittenReport({
    id: 'rep_prereq',
    studentId: sid,
    worksheetId: 'ws_prereq',
    cycle: 'Baseline',
    items: [
      ['S3.10', 2, false], // non-core
      ['S3.1', 2, false],  // core, no assessed prereq gap
      ['S3.2', 2, false],  // core, blocked by S3.1
      ['S3.6', 2, false],  // blocked by S3.2
      ['S3.7', 2, false],  // core, no assessed prereq gap
      ['S3.5', 2, false],  // written evidence completes its 'both' assessment mode
    ],
  });
  await addObs({ id: 'obs_pr_s320', studentId: sid, conceptId: 'S3.20', cycle: 'Baseline', rating: 'Beginner' });
  await addObs({ id: 'obs_pr_s35', studentId: sid, conceptId: 'S3.5', cycle: 'Baseline', rating: 'Beginner' });
  await addObs({ id: 'obs_pr_s32', studentId: sid, conceptId: 'S3.2', cycle: 'Baseline', rating: 'Beginner' });
  await addObs({ id: 'obs_pr_s37', studentId: sid, conceptId: 'S3.7', cycle: 'Baseline', rating: 'Beginner' });

  const r1 = await buildFeedbackReport(sid, 'Baseline');
  assert.equal(r1.suggestions.length, 3);
  // Core S3.1, S3.5, S3.7 come first (S3.20 excluded once 3 core items fill limit; S3.2 blocked by S3.1)
  assert.deepEqual(r1.suggestions, ['S3.1', 'S3.5', 'S3.7']);
  assert.ok(!r1.suggestions.includes('S3.2'));
  assert.ok(!r1.suggestions.includes('S3.6'));
  assert.ok(!r1.suggestions.includes('S3.20'));

  // Now satisfy S3.1 in Mid-year while leaving S3.2 Beginner and S3.6 Beginner
  await addWrittenReport({
    id: 'rep_prereq_mid',
    studentId: sid,
    worksheetId: 'ws_prereq_mid',
    cycle: 'Mid-year',
    items: [
      ['S3.1', 3, true],
      ['S3.2', 2, false],
      ['S3.6', 2, false],
    ],
  });
  await addObs({ id: 'obs_pr_mid_s32', studentId: sid, conceptId: 'S3.2', cycle: 'Mid-year', rating: 'Beginner' });

  const r2 = await buildFeedbackReport(sid, 'Mid-year');
  assert.deepEqual(r2.suggestions, ['S3.2']);
});

test('8 & 9. No evidence vs Partial evidence: never fabricates Beginner or incomplete ratings', async () => {
  const sidEmpty = 'fb_empty';
  await seedTestStudent(sidEmpty, 'Class 1');

  const emptyReport = await buildFeedbackReport(sidEmpty, 'Baseline');
  assert.equal(emptyReport.classNumber, 1);
  assert.deepEqual(emptyReport.competencies, []);
  assert.deepEqual(emptyReport.strengths, []);
  assert.deepEqual(emptyReport.challenges, []);
  assert.deepEqual(emptyReport.suggestions, []);
  const stage4Count = Object.values(CURRICULUM_MAPPING).filter(c => c.stage === 4).length;
  assert.equal(emptyReport.notYetAssessed.length, stage4Count);

  // Partial evidence: only 1 written attempt on S4.4 (Proficient needs >=2) -> Progressive, others remain notYetAssessed
  const sidPartial = 'fb_partial';
  await seedTestStudent(sidPartial, 'Class 1');
  await addWrittenReport({
    id: 'rep_partial',
    studentId: sidPartial,
    worksheetId: 'ws_partial',
    cycle: 'Baseline',
    items: [['S4.4', 1, true]],
  });
  const partialReport = await buildFeedbackReport(sidPartial, 'Baseline');
  const s44 = partialReport.competencies.flatMap(c => c.concepts).find(c => c.id === 'S4.4');
  assert.equal(s44?.level, 'Progressive');
  assert.equal(partialReport.notYetAssessed.length, stage4Count - 1);
});

test('11. Unmapped canonical NCF concepts group under "Other"', async () => {
  const sid = 'fb_unmapped';
  await seedTestStudent(sid, 'Class 2');

  // S5.1 and S5.8 have `null` in NCF_COMPETENCY_BY_CONCEPT (#849)
  await addWrittenReport({
    id: 'rep_unmapped',
    studentId: sid,
    worksheetId: 'ws_unmapped',
    cycle: 'Baseline',
    items: [
      ['S5.1', 2, true],
      ['S5.8', 2, false],
    ],
  });

  const report = await buildFeedbackReport(sid, 'Baseline');
  const otherGroup = report.competencies.find(g => g.competency === 'Other');
  assert.ok(otherGroup, 'Unmapped Class 2 concepts must group under "Other"');
  assert.equal(otherGroup.level, 'Beginner');
  assert.deepEqual(otherGroup.concepts.map(c => c.id), ['S5.1', 'S5.8']);
});

test('12-16. Written, Observed, Both (agreed, conflicting, missing either source) assessment modes', async () => {
  const sid = 'fb_modes';
  await seedTestStudent(sid, 'Balvatika');

  // S3.13: written-only -> ignore stray observation, count written
  // S3.11: observed-only -> ignore stray written if observation missing or flagged notYetAssessed
  // S3.2: both -> agreed Proficient
  // S3.4: both -> conflicting (written Proficient, observed Beginner -> observed overrides per readinessBand precedent, conflict=true)
  // S3.5: both -> missing observed (written only -> partial, missingEvidenceModes=['observed'])
  // S3.7: both -> missing written (observed only -> partial, missingEvidenceModes=['written'])
  await addWrittenReport({
    id: 'rep_modes',
    studentId: sid,
    worksheetId: 'ws_modes',
    cycle: 'Baseline',
    items: [
      ['S3.13', 2, true],
      ['S3.11', 2, true], // stray written on observed-only concept
      ['S3.2', 2, true],
      ['S3.4', 3, true],
      ['S3.5', 2, true],
    ],
  });
  await addObs({ id: 'obs_m_s313', studentId: sid, conceptId: 'S3.13', cycle: 'Baseline', rating: 'Beginner' });
  await addObs({ id: 'obs_m_s311', studentId: sid, conceptId: 'S3.11', cycle: 'Baseline', rating: 'Beginner', notYetAssessed: true });
  await addObs({ id: 'obs_m_s32', studentId: sid, conceptId: 'S3.2', cycle: 'Baseline', rating: 'Proficient' });
  await addObs({ id: 'obs_m_s34', studentId: sid, conceptId: 'S3.4', cycle: 'Baseline', rating: 'Beginner', strategyUsed: 'counters' });
  await addObs({ id: 'obs_m_s37', studentId: sid, conceptId: 'S3.7', cycle: 'Baseline', rating: 'Progressive', selfCorrected: true });

  const report = await buildFeedbackReport(sid, 'Baseline');
  const byId = new Map(report.competencies.flatMap(g => g.concepts).map(c => [c.id, c]));

  assert.equal(byId.get('S3.13')?.level, 'Proficient');
  assert.equal(byId.get('S3.13')?.evidenceSource, 'written');
  assert.equal(byId.has('S3.11'), false, 'notYetAssessed observation keeps observed-only concept unassessed');
  assert.ok(report.notYetAssessed.includes('S3.11'));

  assert.equal(byId.get('S3.2')?.level, 'Proficient');
  assert.equal(byId.get('S3.2')?.evidenceSource, 'both');
  assert.equal(byId.get('S3.2')?.evidenceConflict, false);

  assert.equal(byId.get('S3.4')?.level, 'Beginner');
  assert.equal(byId.get('S3.4')?.evidenceSource, 'both');
  assert.equal(byId.get('S3.4')?.evidenceConflict, true);
  assert.equal(byId.get('S3.4')?.writtenEvidence?.rating, 'Proficient');
  assert.equal(byId.get('S3.4')?.observedEvidence?.rating, 'Beginner');

  assert.equal(byId.get('S3.5')?.level, 'Proficient');
  assert.equal(byId.get('S3.5')?.evidenceCompleteness, 'partial');
  assert.deepEqual(byId.get('S3.5')?.missingEvidenceModes, ['observed']);
  assert.ok(!report.strengths.includes('S3.5'), 'Partial both-mode evidence must not be reported as a confirmed strength');
  assert.ok(!report.suggestions.includes('S3.5'), 'Partial both-mode evidence must not become a starting-point suggestion');

  assert.equal(byId.get('S3.7')?.level, 'Progressive');
  assert.equal(byId.get('S3.7')?.evidenceCompleteness, 'partial');
  assert.deepEqual(byId.get('S3.7')?.missingEvidenceModes, ['written']);
  assert.ok(!report.suggestions.includes('S3.7'), 'Partial both-mode evidence must not become a starting-point suggestion');
});

test('17. Duplicate written reports & duplicate observations do not inflate attempts', async () => {
  const sid = 'fb_dup';
  await seedTestStudent(sid, 'Balvatika');

  // Same worksheet evaluated twice, each having 1 question on S3.1: must count as 1 attempt (Progressive), NOT 2 attempts (Proficient)
  await addWrittenReport({
    id: 'rep_dup_1',
    studentId: sid,
    worksheetId: 'ws_dup_shared',
    cycle: 'Baseline',
    timestamp: '2026-06-01T10:00:00Z',
    items: [['S3.1', 1, true]],
  });
  await dbStore.addEvaluationReport({
    id: 'rep_dup_2',
    studentId: sid,
    worksheetId: 'ws_dup_shared',
    cycle: 'Baseline',
    score: 1,
    totalQuestions: 1,
    conceptMastery: {},
    narrative: 'Re-evaluated duplicate',
    recommendedLevel: 19,
    timestamp: '2026-06-01T10:05:00Z',
    questionResults: [{ questionId: `${sid}_S3.1_Q1`, submittedAnswer: '5', isCorrect: true }],
  } as any);

  // Duplicate observation rows directly in store (simulate dirty DB): latest timestamp wins
  await dbStore.upsertObservationRecord({
    id: 'obs_dup_old',
    studentId: sid,
    conceptId: 'S3.11',
    teacherId: teacherSchool1.id,
    teacherEmail: teacherSchool1.email,
    schoolId: school1.id,
    classId: 'c1',
    cycle: 'Baseline',
    rating: 'Beginner',
    notYetAssessed: false,
    observedAt: '2026-06-01T08:00:00Z',
    createdAt: '2026-06-01T08:00:00Z',
    updatedAt: '2026-06-01T08:00:00Z',
  });
  await dbStore.upsertObservationRecord({
    id: 'obs_dup_new',
    studentId: sid,
    conceptId: 'S3.11',
    teacherId: teacherSchool1.id,
    teacherEmail: teacherSchool1.email,
    schoolId: school1.id,
    classId: 'c1',
    cycle: 'Baseline',
    rating: 'Proficient',
    notYetAssessed: false,
    observedAt: '2026-06-02T09:00:00Z',
    createdAt: '2026-06-02T09:00:00Z',
    updatedAt: '2026-06-02T09:00:00Z',
  });

  const report = await buildFeedbackReport(sid, 'Baseline');
  const byId = new Map(report.competencies.flatMap(g => g.concepts).map(c => [c.id, c]));
  assert.equal(byId.get('S3.1')?.writtenEvidence?.attempts, 1);
  assert.equal(byId.get('S3.1')?.level, 'Progressive', 'Must not double-count same worksheet question into Proficient');
  assert.equal(byId.get('S3.11')?.level, 'Proficient');
});

test('18-21. Legacy reports, diagnostic exclusion, cycle isolation, and unknown concept filtering', async () => {
  const sid = 'fb_legacy_diag';
  await seedTestStudent(sid, 'Class 1');

  // Legacy report missing report.cycle resolves cycle from Worksheet.cycle ('Mid-year')
  await addWrittenReport({
    id: 'rep_legacy_mid',
    studentId: sid,
    worksheetId: 'ws_legacy_mid',
    worksheetCycle: 'Mid-year',
    items: [['S4.4', 2, true]],
  });

  // Legacy strand-only report (no S-codes) in Baseline must not create fake concepts from topic strings
  await dbStore.addEvaluationReport({
    id: 'rep_legacy_strand',
    studentId: sid,
    worksheetId: 'ws_legacy_strand',
    cycle: 'Baseline',
    score: 1,
    totalQuestions: 2,
    conceptMastery: { 'Number Sense': 'Needs Practice', 'Bogus Topic': 'Strong' },
    narrative: 'Legacy',
    recommendedLevel: 49,
    timestamp: '2026-03-01T10:00:00Z',
    questionResults: [
      { questionId: 'mystery_q1', submittedAnswer: '1', isCorrect: false },
      { questionId: 'S99.9_Q2', submittedAnswer: '1', isCorrect: false },
    ],
  } as any);

  // Diagnostic report MUST be excluded from all cycles
  await dbStore.addEvaluationReport({
    id: 'rep_diag_excluded',
    studentId: sid,
    worksheetId: 'diagnostic',
    score: 0,
    totalQuestions: 2,
    conceptMastery: {},
    narrative: 'Diagnostic',
    recommendedLevel: 47,
    timestamp: '2026-02-01T10:00:00Z',
    questionResults: [
      { questionId: 'S4.6_Q1', submittedAnswer: '99', isCorrect: false },
      { questionId: 'S4.6_Q2', submittedAnswer: '99', isCorrect: false },
    ],
  } as any);

  // End-of-year distinct from Mid-year & Baseline
  await addWrittenReport({
    id: 'rep_eoy',
    studentId: sid,
    worksheetId: 'ws_eoy',
    cycle: 'End-of-year',
    items: [['S4.4', 2, false]],
  });

  const baseline = await buildFeedbackReport(sid, 'Baseline');
  const midYear = await buildFeedbackReport(sid, 'Mid-year');
  const eoy = await buildFeedbackReport(sid, 'End-of-year');

  assert.deepEqual(baseline.competencies, [], 'Diagnostic & unknown/strand-only reports must not appear in Baseline');
  assert.deepEqual(midYear.strengths, ['S4.4']);
  assert.deepEqual(eoy.challenges, ['S4.4']);
  assert.deepEqual(await buildFeedbackReport(sid, 'Mid-year'), midYear, 'Deterministic output on repeated calls');
});

test('22. Invalid class scope throws FeedbackScopeError (400)', async () => {
  const sidClass4 = 'fb_class4';
  const sidUnknownClass = 'fb_unknown_cls';
  await seedTestStudent(sidClass4, 'Class 4');
  await seedTestStudent(sidUnknownClass, 'Class 9');

  await assert.rejects(
    buildFeedbackReport(sidClass4, 'Baseline'),
    (err: unknown) => err instanceof FeedbackScopeError && err.statusCode === 400,
  );
  await assert.rejects(
    buildFeedbackReport(sidUnknownClass, 'Baseline'),
    (err: unknown) => err instanceof FeedbackScopeError && err.statusCode === 400,
  );
});

test('23-25. API authorization, validation, isolation & PII safety on GET /api/students/:id/feedback', async () => {
  const stuSchool1 = 'fb_api_s1';
  const stuSchool2 = 'fb_api_s2';
  const stuClass4 = 'fb_api_c4';
  await seedTestStudent(stuSchool1, 'Balvatika', school1.id, 'Aarav');
  await seedTestStudent(stuSchool2, 'Balvatika', school2.id, 'Meera');
  await seedTestStudent(stuClass4, 'Class 4', school1.id, 'Older Child');

  await addWrittenReport({
    id: 'rep_api_s1',
    studentId: stuSchool1,
    worksheetId: 'ws_api_s1',
    cycle: 'Baseline',
    items: [['S3.1', 2, true], ['S3.3', 2, false]],
  });
  await addWrittenReport({
    id: 'rep_api_s2',
    studentId: stuSchool2,
    worksheetId: 'ws_api_s2',
    cycle: 'Baseline',
    items: [['S3.5', 2, false]],
  });

  // Unauthenticated -> 401
  const unauthRes = await fetch(`${baseUrl}/api/students/${stuSchool1}/feedback?cycle=Baseline`);
  assert.equal(unauthRes.status, 401);

  // Authorized school1 teacher -> 200 & zero PII leakage & strict student isolation
  const okRes = await fetch(`${baseUrl}/api/students/${stuSchool1}/feedback?cycle=Baseline`, {
    headers: { Authorization: `Bearer ${tokenFor(teacherSchool1.email)}` },
  });
  assert.equal(okRes.status, 200);
  const body = await okRes.json() as any;
  assert.equal(body.studentId, stuSchool1);
  assert.deepEqual(body.strengths, ['S3.1']);
  assert.deepEqual(body.challenges, ['S3.3']);
  assert.ok(!body.challenges.includes('S3.5'), 'Student B evidence must not leak to Student A');
  const serialized = JSON.stringify(body);
  assert.ok(!serialized.includes('aadhar'), 'Aadhaar must not appear in feedback response');
  assert.ok(!serialized.includes('9999999999'), 'Guardian phone must not appear in feedback response');
  assert.ok(!serialized.includes('Secret Private Address'), 'Home address must not appear in feedback response');

  // Cross-school teacher IDOR -> 403
  const crossSchoolRes = await fetch(`${baseUrl}/api/students/${stuSchool1}/feedback?cycle=Baseline`, {
    headers: { Authorization: `Bearer ${tokenFor(teacherSchool2.email)}` },
  });
  assert.equal(crossSchoolRes.status, 403);

  // Banned teacher -> 403
  const bannedRes = await fetch(`${baseUrl}/api/students/${stuSchool1}/feedback?cycle=Baseline`, {
    headers: { Authorization: `Bearer ${tokenFor(bannedTeacherEmail)}` },
  });
  assert.equal(bannedRes.status, 403);

  // Outside-area state admin / unassigned volunteer -> 403
  if (outOfStateAdmin) {
    const adminRes = await fetch(`${baseUrl}/api/students/${stuSchool1}/feedback?cycle=Baseline`, {
      headers: { Authorization: `Bearer ${tokenFor(outOfStateAdmin.email)}` },
    });
    assert.equal(adminRes.status, 403);
  }
  if (unassignedVolunteer) {
    const volRes = await fetch(`${baseUrl}/api/students/${stuSchool1}/feedback?cycle=Baseline`, {
      headers: { Authorization: `Bearer ${tokenFor(unassignedVolunteer.email)}` },
    });
    assert.equal(volRes.status, 403);
  }

  // Superadmin succeeds -> 200
  const saRes = await fetch(`${baseUrl}/api/students/${stuSchool1}/feedback?cycle=End-of-year`, {
    headers: { Authorization: `Bearer ${tokenFor(superadmin.email)}` },
  });
  assert.equal(saRes.status, 200);
  const saBody = await saRes.json() as any;
  assert.deepEqual(saBody.competencies, []);

  // Missing student -> 404
  const missingRes = await fetch(`${baseUrl}/api/students/nonexistent-student-id/feedback?cycle=Baseline`, {
    headers: { Authorization: `Bearer ${tokenFor(teacherSchool1.email)}` },
  });
  assert.equal(missingRes.status, 404);

  // Missing / invalid cycle -> 400
  const noCycleRes = await fetch(`${baseUrl}/api/students/${stuSchool1}/feedback`, {
    headers: { Authorization: `Bearer ${tokenFor(teacherSchool1.email)}` },
  });
  assert.equal(noCycleRes.status, 400);

  const badCycleRes = await fetch(`${baseUrl}/api/students/${stuSchool1}/feedback?cycle=Term4`, {
    headers: { Authorization: `Bearer ${tokenFor(teacherSchool1.email)}` },
  });
  assert.equal(badCycleRes.status, 400);

  // Class 4 out-of-scope -> 400
  const class4Res = await fetch(`${baseUrl}/api/students/${stuClass4}/feedback?cycle=Baseline`, {
    headers: { Authorization: `Bearer ${tokenFor(teacherSchool1.email)}` },
  });
  assert.equal(class4Res.status, 400);
});

test('Adversarial: single-student lookup avoids full students scan, routes do not shadow locks, and Class 3 core/Other works', async () => {
  const sidClass3 = 'fb_class3_adv';
  await seedTestStudent(sidClass3, 'Class 3', school1.id, 'Kavya');

  await addWrittenReport({
    id: 'rep_class3_adv',
    studentId: sidClass3,
    worksheetId: 'ws_class3_adv',
    cycle: 'Baseline',
    items: [
      ['S6.4', 2, false], // core & NCF=null ('Other')
      ['S6.9', 2, true],  // NCF C-8.8 (observed mode normally, let's also add obs!)
      ['S6.10', 2, true], // core & C-8.10
      ['S6.13', 2, false], // core & C-8.2
    ],
  });
  await addObs({
    id: 'obs_class3_s69',
    studentId: sidClass3,
    conceptId: 'S6.9',
    cycle: 'Baseline',
    rating: 'Proficient',
  });

  // Spy on dbStore.getStudents to confirm buildFeedbackReport never scans the full students collection
  const origGetStudents = dbStore.getStudents.bind(dbStore);
  let fullScanCalled = false;
  dbStore.getStudents = async () => {
    fullScanCalled = true;
    return origGetStudents();
  };
  try {
    const r3 = await buildFeedbackReport(sidClass3, 'Baseline');
    assert.equal(fullScanCalled, false, 'buildFeedbackReport must use getStudentById instead of scanning all students');
    assert.equal(r3.classNumber, 3);
    assert.ok(r3.competencies.some(g => g.competency === 'Other'));
    assert.deepEqual(r3.suggestions, ['S6.4', 'S6.13']);
  } finally {
    dbStore.getStudents = origGetStudents;
  }

  // Ensure /api/students/locks is not shadowed by feedback or :id routes
  const locksRes = await fetch(`${baseUrl}/api/students/locks`, {
    headers: { Authorization: `Bearer ${tokenFor(teacherSchool1.email)}` },
  });
  assert.equal(locksRes.status, 200);
  const locksBody = await locksRes.json() as any;
  assert.ok('locks' in locksBody);
});

test('Adversarial: transitive prerequisite walk blocks skipped intermediate foundations and preserves displayId/section', async () => {
  const sid = 'fb_transitive_prereq';
  await dbStore.addStudent({
    id: sid,
    displayId: '512',
    name: 'Transitive Learner',
    schoolId: school1.id,
    classGroup: 'Balvatika',
    section: 'B',
    currentLevel: null,
    currentSubLevel: 0,
    targetLevel: null,
    levelHistory: [],
    aadharMasked: 'XXXX-XXXX-8888',
  } as any);

  // Chain: S3.1 (written Beginner) -> S3.2 (unassessed) -> S3.6 (written Beginner)
  // Because foundational S3.1 failed and intermediate S3.2 was not assessed, S3.6 must stay blocked by S3.1.
  await addWrittenReport({
    id: 'rep_trans_1',
    studentId: sid,
    worksheetId: 'ws_trans_1',
    cycle: 'Baseline',
    items: [
      ['S3.1', 2, false],
      ['S3.6', 2, false],
    ],
  });

  const blockedReport = await buildFeedbackReport(sid, 'Baseline');
  assert.equal(blockedReport.displayId, '512');
  assert.equal(blockedReport.section, 'B');
  const s36Blocked = blockedReport.competencies.flatMap(g => g.concepts).find(c => c.id === 'S3.6');
  assert.equal(s36Blocked?.prerequisitesSatisfied, false);
  assert.deepEqual(s36Blocked?.blockedByPrerequisites, ['S3.1']);
  assert.deepEqual(blockedReport.suggestions, ['S3.1']);

  // In Mid-year, if S3.2 IS demonstrably Proficient even without S3.1 assessed, S3.6 is unblocked.
  await addWrittenReport({
    id: 'rep_trans_2',
    studentId: sid,
    worksheetId: 'ws_trans_2',
    cycle: 'Mid-year',
    items: [
      ['S3.2', 2, true],
      ['S3.6', 2, false],
    ],
  });
  await addObs({
    id: 'obs_trans_s32',
    studentId: sid,
    conceptId: 'S3.2',
    cycle: 'Mid-year',
    rating: 'Proficient',
  });

  const unblockedReport = await buildFeedbackReport(sid, 'Mid-year');
  const s36Unblocked = unblockedReport.competencies.flatMap(g => g.concepts).find(c => c.id === 'S3.6');
  assert.equal(s36Unblocked?.prerequisitesSatisfied, true);
  assert.deepEqual(unblockedReport.suggestions, ['S3.6']);
});
