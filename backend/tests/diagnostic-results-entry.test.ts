/**
 * Hand-marked diagnostic results: GET /api/students/:id/diagnostic/paper and
 * POST /api/students/:id/diagnostic/results, plus grading against the paper
 * that was actually printed for the child.
 *
 * Run:  cd backend && npm test
 *
 * Same isolation model as aadhaar-hardening.test.ts: fresh temp cwd so the JSON
 * file store never touches the repo's data/db.json, MONGODB_URI deleted.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fln-results-test-'));
fs.mkdirSync(path.join(scratchDir, 'data'), { recursive: true });
process.chdir(scratchDir);
delete process.env.MONGODB_URI;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'dev-insecure-secret-change-me';
delete process.env.LOCAL_DEV_MASTER_KEY;

const { dbStore } = await import('../src/db');
const { JWT_SECRET } = await import('../src/auth');
const { registerStudentRoutes } = await import('../src/routes/students');

await dbStore.init();

const express = (await import('express')).default;
const jwtLib = (await import('jsonwebtoken')).default;
const app = express();
app.use(express.json());
registerStudentRoutes(app);

const apiServer: http.Server = await new Promise(resolve => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s as http.Server));
});
const BASE = `http://127.0.0.1:${(apiServer.address() as import('net').AddressInfo).port}`;

const TEACHER = 'gps-mt-001.t01@fln.org';

async function api(method: string, reqPath: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(`${BASE}${reqPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${jwtLib.sign({ email: TEACHER }, JWT_SECRET, { expiresIn: '1h' })}`,
    },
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

// A printed class paper: no conceptId on any question (that is what the class
// paper generator produces), one level, and two questions with no stored answer.
function printedPaper() {
  return [
    { question_id: 'Q1', question: 'Match shapes', answer: '[{"lPos":1,"rPos":3}]', source_level: 10 },
    { question_id: 'Q2', question: 'Circle the group with MORE', answer: '', source_level: 10 },
    { question_id: 'Q3', question: 'Fill the missing numbers', answer: '', source_level: 10 },
    { question_id: 'Q4', question: 'Which pencil is longer', answer: 'Pencil B', source_level: 10 },
  ] as any[];
}

// Each test gets a different child: a diagnostic is only scored once per child
// per day, so reusing one would replay the first report.
const usedStudentIds = new Set<string>();

async function studentWithPaper(): Promise<string> {
  const student = (await dbStore.getStudents()).find(s => s.schoolId === 'gps-mt-001' && !usedStudentIds.has(s.id));
  assert.ok(student, 'seed student expected at gps-mt-001');
  usedStudentIds.add(student!.id);
  await dbStore.assignDiagnosticPaperToStudent(student!.id, printedPaper());
  return student!.id;
}

test('paper endpoint lists the printed questions and never exposes answers', async () => {
  const id = await studentWithPaper();
  const res = await api('GET', `/api/students/${id}/diagnostic/paper`);

  assert.equal(res.status, 200);
  assert.deepEqual(res.json.questions.map((q: any) => q.questionId), ['Q1', 'Q2', 'Q3', 'Q4']);
  assert.equal(res.json.questions[0].prompt, 'Match shapes');
  assert.equal(JSON.stringify(res.json).includes('Pencil B'), false, 'the answer key must not reach the browser');
  assert.equal(JSON.stringify(res.json).includes('lPos'), false);
});

test('paper endpoint says so when no worksheet was generated', async () => {
  const students = await dbStore.getStudents();
  const bare = students.find(s => s.schoolId === 'gps-mt-001' && !usedStudentIds.has(s.id) && !s.assignedDiagnosticQuestions);
  assert.ok(bare, 'seed student without a paper expected');
  const res = await api('GET', `/api/students/${bare!.id}/diagnostic/paper`);
  assert.equal(res.status, 404);
  assert.match(String(res.json?.error || ''), /No worksheet has been generated/i);
  assert.ok('currentLevel' in res.json, 'the level is returned so a next paper can still be built');
});

test('hand-marked results are scored as marked, including questions with no stored answer', async () => {
  const id = await studentWithPaper();
  const res = await api('POST', `/api/students/${id}/diagnostic/results`, {
    results: { Q1: 'correct', Q2: 'correct', Q3: 'wrong', Q4: 'blank' },
  });

  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.report.score, 2, 'Q1 and Q2 were marked correct; Q2 has no stored answer');
  assert.equal(res.json.report.totalQuestions, 4);
  // Every question is on level 10, so any wrong answer places the child at 10.
  assert.equal(res.json.report.recommendedLevel, 10);
  assert.equal((await dbStore.getStudentById(id))!.currentLevel, 10);
});

test('results must mark every question', async () => {
  const id = await studentWithPaper();
  const res = await api('POST', `/api/students/${id}/diagnostic/results`, { results: { Q1: 'correct' } });

  assert.equal(res.status, 400);
  assert.match(String(res.json?.error || ''), /Missing result for Q2/);
});

test('a scanned sheet is graded against the printed paper, not a regenerated one', async () => {
  const id = await studentWithPaper();
  const res = await api('POST', `/api/students/${id}/diagnostic/submit`, { answers: { Q4: 'Pencil B' } });

  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.report.totalQuestions, 4, 'the printed 4-question paper, not a regenerated one');
  assert.equal(res.json.report.score, 1);
  assert.equal(res.json.report.recommendedLevel, 10);
});
