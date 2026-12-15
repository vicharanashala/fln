/**
 * The next paper for a child: built from their current level onward, leaving out
 * levels their diagnostic showed they know, from the Template Builder's approved
 * templates, and assigned to the child so "Enter Results" grades it.
 *
 * Run: npm run test:next-paper
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fln-next-paper-test-'));
fs.mkdirSync(path.join(scratchDir, 'data'), { recursive: true });
process.chdir(scratchDir);
delete process.env.MONGODB_URI;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'dev-insecure-secret-change-me';

const { dbStore, UserRole } = await import('../src/db');
const { JWT_SECRET } = await import('../src/auth');
const { CURRICULUM_MAPPING } = await import('../src/config/curriculumMap');
const { registerStudentRoutes } = await import('../src/routes/students');
const { registerNextPaperRoutes } = await import('../src/routes/nextPaper');
const { weakLevels } = await import('../src/services/nextPaper');

await dbStore.init();

const express = (await import('express')).default;
const jwtLib = (await import('jsonwebtoken')).default;
const app = express();
app.use(express.json({ limit: '5mb' }));
registerStudentRoutes(app);
registerNextPaperRoutes(app);
const server: http.Server = await new Promise(resolve => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s as http.Server));
});
const BASE = `http://127.0.0.1:${(server.address() as import('net').AddressInfo).port}`;

const users = await dbStore.getUsers();
const TEACHER = 'gps-mt-001.t01@fln.org';
const otherSchoolTeacher = users.find(u => u.role === UserRole.TEACHER && u.schoolId !== 'gps-mt-001')!.email;

async function api(method: string, reqPath: string, email: string | null, body?: unknown) {
  const res = await fetch(`${BASE}${reqPath}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(email ? { Authorization: `Bearer ${jwtLib.sign({ email }, JWT_SECRET, { expiresIn: '1h' })}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json: any = null;
  try { json = await res.json(); } catch { /* non-JSON */ }
  return { status: res.status, json };
}

after(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  (server as any).closeAllConnections?.();
  try { fs.rmSync(scratchDir, { recursive: true, force: true }); } catch { /* Windows file locks */ }
});

const concept = (level: number) => CURRICULUM_MAPPING[level].conceptId;
const layout = (level: number, id: string) => ({
  id, name: id, conceptId: concept(level), levelNumber: level, levelName: CURRICULUM_MAPPING[level].levelTitle,
  questionFamily: 'operation', answerFormat: 'mcq-4', constraints: [],
  variables: [{ name: 'a', kind: 'int', min: 1, max: 9 }, { name: 'b', kind: 'int', min: 1, max: 9 }, { name: 'pic', kind: 'svg', themeIds: ['fruits'] }],
  rows: [
    { id: 'r1', blocks: [{ id: 'b1', type: 'text', span: 12, props: { text: 'Add {{a}} and {{b}}.', size: 'md', bold: false, align: 'left' } }] },
    { id: 'r2', blocks: [{ id: 'b2', type: 'picture', span: 12, props: { svgVar: 'pic', count: '{{a}}', size: 'sm', perRow: 5 } }] },
    { id: 'r3', blocks: [{ id: 'b3', type: 'mcq', span: 12, props: { answer: '{{a + b}}', distractors: [], optionCount: 4, layout: 'inline' } }] },
  ],
  status: 'approved', createdBy: 'u', createdByEmail: 'u@x', createdAt: '', updatedAt: '', updatedByEmail: 'u@x', deletedAt: null,
}) as any;

// Approved templates for levels 19, 22 and 23 only; 24 and later have none.
for (const level of [19, 22, 23]) await dbStore.addLayoutTemplate(layout(level, `LT-${level}`));

// ---------------------------------------------------------------- choosing the levels

test('levels: the current level, then later ones, leaving out levels the diagnostic showed they know', () => {
  const d = { passedLevels: [20, 21], failedLevels: [19, 22] };
  assert.deepEqual(weakLevels(19, d, 6), [19, 22, 23, 24, 25, 26]);
});

test('levels: a level the diagnostic never checked is kept', () => {
  assert.deepEqual(weakLevels(19, { passedLevels: [21], failedLevels: [19] }, 4), [19, 20, 22, 23]);
});

test('levels: a level with any failed question is kept even if other questions on it were right', () => {
  assert.deepEqual(weakLevels(19, { passedLevels: [20], failedLevels: [20] }, 3), [19, 20, 21]);
});

test('levels: the level the child is on is always included, even if the diagnostic marked it passed', () => {
  assert.deepEqual(weakLevels(21, { passedLevels: [21, 22], failedLevels: [] }, 3), [21, 23, 24]);
});

test('levels: no diagnostic means the current level and the ones after it', () => {
  assert.deepEqual(weakLevels(30, undefined, 3), [30, 31, 32]);
});

test('levels: stops at the last level the Template Builder covers', () => {
  assert.deepEqual(weakLevels(59, undefined, 6), [59, 60]);
});

// ---------------------------------------------------------------- the route

let counter = 0;
async function child(opts: { level: number | null; prior?: { passed: number[]; failed: number[]; at?: string } }) {
  counter += 1;
  const student = (await dbStore.getStudents()).filter(s => s.schoolId === 'gps-mt-001')[counter - 1];
  assert.ok(student, 'seed student expected at gps-mt-001');
  await dbStore.updateStudent(student.id, { currentLevel: opts.level, currentSubLevel: 0 } as any);
  if (opts.prior) {
    await dbStore.addEvaluationReport({
      id: `rep_prior_${counter}`, studentId: student.id, worksheetId: 'diagnostic', score: 3, totalQuestions: 6,
      conceptMastery: {}, narrative: 'baseline', recommendedLevel: Math.min(...opts.prior.failed), recommendedSubLevel: 1,
      timestamp: opts.prior.at ?? '2026-12-01T10:00:00.000Z', passedLevels: opts.prior.passed, failedLevels: opts.prior.failed,
    } as any);
  }
  return student.id;
}

test('builds the paper from the weak levels, assigns it, and returns the paper and key as PDFs', async () => {
  const id = await child({ level: 19, prior: { passed: [20, 21], failed: [19, 22] } });
  const res = await api('POST', `/api/students/${id}/next-paper`, TEACHER, {});

  assert.equal(res.status, 200, JSON.stringify(res.json).slice(0, 300));
  assert.deepEqual(res.json.levels.map((l: any) => [l.levelNumber, l.count]), [[19, 2], [22, 2], [23, 2]]);
  assert.deepEqual(res.json.shortfalls.map((s: any) => s.levelNumber), [24, 25, 26], 'levels with no approved template are reported');
  assert.equal(res.json.questionCount, 6);
  for (const key of ['paperPdfBase64', 'keyPdfBase64']) {
    assert.equal(Buffer.from(res.json[key], 'base64').subarray(0, 5).toString(), '%PDF-', `${key} is a PDF`);
  }
  assert.equal('pdfUrl' in res.json, false, 'the key must not be written to the public output folder');

  const stored = (await dbStore.getStudentById(id))!;
  assert.deepEqual(stored.assignedDiagnosticQuestions!.map(q => q.question_id), ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6']);
  assert.deepEqual(stored.assignedDiagnosticQuestions!.map(q => q.source_level), [19, 19, 22, 22, 23, 23]);
  assert.ok(stored.assignedPaperId, 'the paper is marked so its results are not mistaken for an earlier diagnostic');
});

test('the assigned paper shows in "Enter Results" without any answers', async () => {
  const id = await child({ level: 19, prior: { passed: [20, 21], failed: [19, 22] } });
  await api('POST', `/api/students/${id}/next-paper`, TEACHER, {});
  const res = await api('GET', `/api/students/${id}/diagnostic/paper`, TEACHER);

  assert.equal(res.status, 200);
  assert.equal(res.json.questions.length, 6);
  assert.equal(JSON.stringify(res.json).includes('"answer"'), false);
});

test('results for the next paper are graded, move the child on, and are not blocked by an earlier diagnostic the same day', async () => {
  const today = new Date().toISOString();
  const id = await child({ level: 19, prior: { passed: [20, 21], failed: [19, 22], at: today } });
  await api('POST', `/api/students/${id}/next-paper`, TEACHER, {});
  const res = await api('POST', `/api/students/${id}/diagnostic/results`, TEACHER, {
    results: Object.fromEntries([1, 2, 3, 4, 5, 6].map(n => [`Q${n}`, 'correct'])),
  });

  assert.equal(res.status, 200, JSON.stringify(res.json).slice(0, 300));
  assert.equal(res.json.alreadySubmitted, undefined, 'a new paper is not a retry of the earlier diagnostic');
  assert.equal(res.json.report.score, 6);
  assert.equal(res.json.report.recommendedLevel, 24, 'passed everything up to level 23, so the next level that was not known');
  assert.ok(res.json.report.paperId);
});

test('submitting the same next-paper results again is still treated as a retry', async () => {
  const id = await child({ level: 19, prior: { passed: [20, 21], failed: [19, 22] } });
  await api('POST', `/api/students/${id}/next-paper`, TEACHER, {});
  const marks = { results: Object.fromEntries([1, 2, 3, 4, 5, 6].map(n => [`Q${n}`, 'correct'])) };
  await api('POST', `/api/students/${id}/diagnostic/results`, TEACHER, marks);
  const again = await api('POST', `/api/students/${id}/diagnostic/results`, TEACHER, marks);

  assert.equal(again.status, 200);
  assert.equal(again.json.alreadySubmitted, true);
});

test('who may build it: needs a login and access to the child', async () => {
  const id = await child({ level: 19 });
  assert.equal((await api('POST', `/api/students/${id}/next-paper`, null, {})).status, 401);
  assert.equal((await api('POST', `/api/students/${id}/next-paper`, otherSchoolTeacher, {})).status, 403);
  assert.equal((await api('POST', '/api/students/does-not-exist/next-paper', TEACHER, {})).status, 404);
});

test('bad options are refused with a clear message', async () => {
  const id = await child({ level: 19 });
  for (const body of [{ questionsPerLevel: 0 }, { questionsPerLevel: 99 }, { maxLevels: 0 }, { maxLevels: 99 }, { questionsPerLevel: 'two' }]) {
    const res = await api('POST', `/api/students/${id}/next-paper`, TEACHER, body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.match(res.json.error, /whole number/);
  }
});

test('a child with no level, or a level the Template Builder does not cover, gets a clear message', async () => {
  const none = await api('POST', `/api/students/${await child({ level: null })}/next-paper`, TEACHER, {});
  assert.equal(none.status, 400);
  assert.match(none.json.error, /no level yet/);

  const low = await api('POST', `/api/students/${await child({ level: 10 })}/next-paper`, TEACHER, {});
  assert.equal(low.status, 400);
  assert.match(low.json.error, /levels 19 to 60/);
});

test('when no level has an approved template the teacher is told what to do', async () => {
  const res = await api('POST', `/api/students/${await child({ level: 40 })}/next-paper`, TEACHER, { maxLevels: 2 });
  assert.equal(res.status, 400);
  assert.match(res.json.error, /superadmin needs to approve templates/);
});
