/**
 * After a child passes a level, the next sheet should be the next level that still
 * needs work: levels the earlier diagnostic checked and the child passed are skipped,
 * a failed or never-checked level is not.
 *
 * Run: npm run test:level-progression
 * Same isolation model as diagnostic-results-entry.test.ts: fresh temp cwd, no Mongo.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fln-progress-test-'));
fs.mkdirSync(path.join(scratchDir, 'data'), { recursive: true });
process.chdir(scratchDir);
delete process.env.MONGODB_URI;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'dev-insecure-secret-change-me';

const { dbStore } = await import('../src/db');
const { JWT_SECRET } = await import('../src/auth');
const { registerStudentRoutes } = await import('../src/routes/students');
const { registerEvaluationRoutes } = await import('../src/routes/evaluation');
const { skipPassedLevels, latestDiagnosticLevels, levelAfterPass } = await import('../src/services/levelProgression');

await dbStore.init();

const express = (await import('express')).default;
const jwtLib = (await import('jsonwebtoken')).default;
const app = express();
app.use(express.json());
registerStudentRoutes(app);
registerEvaluationRoutes(app);
const apiServer: http.Server = await new Promise(resolve => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s as http.Server));
});
const BASE = `http://127.0.0.1:${(apiServer.address() as import('net').AddressInfo).port}`;
const TEACHER = 'gps-mt-001.t01@fln.org';

async function api(method: string, reqPath: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(`${BASE}${reqPath}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtLib.sign({ email: TEACHER }, JWT_SECRET, { expiresIn: '1h' })}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json: any = null;
  try { json = await res.json(); } catch { /* non-JSON */ }
  return { status: res.status, json };
}

after(async () => {
  await new Promise<void>(resolve => apiServer.close(() => resolve()));
  (apiServer as any).closeAllConnections?.();
  try { fs.rmSync(scratchDir, { recursive: true, force: true }); } catch { /* Windows file locks */ }
});

// ---------------------------------------------------------------- the rule

test('no earlier diagnostic: the plain next level is used', () => {
  assert.equal(skipPassedLevels(21, undefined), 21);
  assert.equal(skipPassedLevels(21, {}), 21);
});

test('levels the diagnostic checked and the child passed are skipped, up to the next failed level', () => {
  // Failed 20, 23, 25; passed 21, 22, 24. Passing 20 goes to 23, passing 23 goes to 25.
  const d = { passedLevels: [21, 22, 24], failedLevels: [20, 23, 25] };
  assert.equal(skipPassedLevels(21, d), 23);
  assert.equal(skipPassedLevels(24, d), 25);
  assert.equal(skipPassedLevels(26, d), 26, 'past the last failed level the plain next level is used');
});

test('a level that was never checked is not assumed known', () => {
  assert.equal(skipPassedLevels(21, { passedLevels: [22], failedLevels: [20, 23] }), 21);
});

test('a level with any failed question is not skipped, even if other questions on it were right', () => {
  assert.equal(skipPassedLevels(21, { passedLevels: [21], failedLevels: [21] }), 21);
});

test('never goes above the level cap', () => {
  assert.equal(skipPassedLevels(58, { passedLevels: [58, 59, 60], failedLevels: [] }), 59);
});

// ---------------------------------------------------------------- from the saved reports

let counter = 0;
async function studentWithDiagnostic(levels?: { passed: number[]; failed: number[] }): Promise<string> {
  counter += 1;
  const student = (await dbStore.getStudents()).filter(s => s.schoolId === 'gps-mt-001')[counter - 1];
  assert.ok(student, 'seed student expected at gps-mt-001');
  if (levels) {
    await dbStore.addEvaluationReport({
      id: `rep_prior_${counter}`, studentId: student.id, worksheetId: 'diagnostic', score: 3, totalQuestions: 6,
      conceptMastery: {}, narrative: 'baseline', recommendedLevel: Math.min(...levels.failed), recommendedSubLevel: 1,
      timestamp: '2026-12-01T10:00:00.000Z', passedLevels: levels.passed, failedLevels: levels.failed,
    } as any);
  }
  return student.id;
}

test('the most recent diagnostic with level data is used, older ones are ignored', async () => {
  const id = await studentWithDiagnostic({ passed: [21], failed: [20] });
  await dbStore.addEvaluationReport({
    id: 'rep_newer', studentId: id, worksheetId: 'diagnostic', score: 4, totalQuestions: 6, conceptMastery: {}, narrative: 'later',
    recommendedLevel: 20, recommendedSubLevel: 1, timestamp: '2026-12-10T10:00:00.000Z', passedLevels: [21, 22], failedLevels: [20],
  } as any);
  assert.deepEqual(await latestDiagnosticLevels(id), { passedLevels: [21, 22], failedLevels: [20] });
  assert.equal(await levelAfterPass(id, 21), 23);
  assert.equal(await latestDiagnosticLevels(id, '2026-12-05T00:00:00.000Z').then(x => x?.passedLevels?.length), 1, 'the "before" cut-off is respected');
});

// ---------------------------------------------------------------- the real route

function printedPaper(level: number) {
  return [
    { question_id: 'Q1', question: 'one', answer: '1', source_level: level },
    { question_id: 'Q2', question: 'two', answer: '2', source_level: level },
  ] as any[];
}

async function passLevelSheet(studentId: string, level: number) {
  await dbStore.assignDiagnosticPaperToStudent(studentId, printedPaper(level));
  return api('POST', `/api/students/${studentId}/diagnostic/results`, { results: { Q1: 'correct', Q2: 'correct' } });
}

test('route: passing a sheet moves the child to the next failed level, skipping levels they know', async () => {
  const id = await studentWithDiagnostic({ passed: [21, 22, 24], failed: [20, 23] });
  const res = await passLevelSheet(id, 20);
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.report.recommendedLevel, 23, 'not 21: levels 21 and 22 were passed in the diagnostic');
});

test('route: with no earlier diagnostic the child simply moves up one level', async () => {
  const id = await studentWithDiagnostic();
  const res = await passLevelSheet(id, 20);
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.report.recommendedLevel, 21);
});

test('route: a level the diagnostic never checked is not skipped', async () => {
  const id = await studentWithDiagnostic({ passed: [22], failed: [20, 23] });
  const res = await passLevelSheet(id, 20);
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.report.recommendedLevel, 21);
});

test('route: failing part of a sheet still places the child at the lowest failed level', async () => {
  const id = await studentWithDiagnostic({ passed: [21, 22], failed: [20, 23] });
  await dbStore.assignDiagnosticPaperToStudent(id, printedPaper(20));
  const res = await api('POST', `/api/students/${id}/diagnostic/results`, { results: { Q1: 'correct', Q2: 'wrong' } });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.report.recommendedLevel, 20);
});

// ---------------------------------------------------------------- the end-of-cycle worksheet route

async function submitCycleWorksheet(studentId: string, level: number, allCorrect: boolean) {
  await dbStore.updateStudent(studentId, { currentLevel: level, currentSubLevel: 0 } as any);
  const questions = [1, 2, 3, 4, 5].map(n => ({
    question_id: `${studentId}_Q${n}`, question: `Question ${n}`, answer: String(n), answer_type: 'number',
    topic: 'Number Sense', subtopic: 'x', difficulty: 'easy', source_level: level,
  })) as any[];
  const wsId = `WS_PROGRESS_${studentId}`;
  const later = new Date(Date.now() + 3600_000).toISOString();
  await dbStore.addWorksheet({
    id: wsId, classId: 'c1', className: 'Class 1', section: 'A', schoolId: 'gps-mt-001',
    generatedByRole: 'teacher', generatedByEmail: TEACHER, cycle: 'Mid-year', date: new Date().toISOString(),
    questions, studentIds: [studentId], locks: { locked: false, lockedByRole: null, lockedByEmail: null, timestamp: null },
    timing: { examDate: later.slice(0, 10), printWindowStart: later, printWindowEnd: later, examWindowStart: later, examWindowEnd: later, submissionWindowStart: later, submissionWindowEnd: later },
  } as any);
  const answers = Object.fromEntries(questions.map((q, i) => [q.question_id, allCorrect ? q.answer : 'wrong']));
  return api('POST', '/api/evaluation/submit', { worksheetId: wsId, studentId, answers });
}

test('cycle worksheet: passing moves the child to the next failed level, skipping levels they know', async () => {
  const id = await studentWithDiagnostic({ passed: [21, 22, 24], failed: [20, 23] });
  const res = await submitCycleWorksheet(id, 20, true);
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.report.recommendedLevel, 23, 'not 21');
  assert.equal((await dbStore.getStudentById(id))!.currentLevel, 23);
});

test('cycle worksheet: with no earlier diagnostic the child simply moves up one level', async () => {
  const id = await studentWithDiagnostic();
  const res = await submitCycleWorksheet(id, 20, true);
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.report.recommendedLevel, 21);
});

test('cycle worksheet: failing the sheet keeps the child on the same level', async () => {
  const id = await studentWithDiagnostic({ passed: [21, 22], failed: [20, 23] });
  const res = await submitCycleWorksheet(id, 20, false);
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.report.recommendedLevel, 20);
});

test('cycle worksheet: a child who fails a level the diagnostic marked passed stays on it, not pushed forward', async () => {
  const id = await studentWithDiagnostic({ passed: [21, 22], failed: [20, 23] });
  const res = await submitCycleWorksheet(id, 21, false);
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.report.recommendedLevel, 21, 'failing the sheet means no move up, so nothing is skipped');
});
