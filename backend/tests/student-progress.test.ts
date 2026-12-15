/**
 * A child's progress for the teacher: every level they have been asked about (required or
 * cleared, with attempts) and each graded paper, built from their stored levels or, for a child
 * graded before levels were stored, by replaying their graded papers.
 *
 * Run: npm run test:student-progress
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fln-student-progress-test-'));
fs.mkdirSync(path.join(scratchDir, 'data'), { recursive: true });
process.chdir(scratchDir);
delete process.env.MONGODB_URI;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'dev-insecure-secret-change-me';

const { dbStore, UserRole } = await import('../src/db');
const { JWT_SECRET } = await import('../src/auth');
const { registerStudentRoutes } = await import('../src/routes/students');
const { registerNextPaperRoutes } = await import('../src/routes/nextPaper');
const { buildProgress } = await import('../src/services/studentProgress');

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

const report = (id: string, studentId: string, timestamp: string, passed: number[], failed: number[], score: number, total: number) => ({
  id, studentId, worksheetId: 'diagnostic', score, totalQuestions: total, conceptMastery: {}, narrative: '',
  recommendedLevel: 19, recommendedSubLevel: 0, timestamp, passedLevels: passed, failedLevels: failed,
}) as any;

const student = (over: Record<string, unknown> = {}) => ({ id: 'S1', name: 'Asha', currentLevel: 22, ...over }) as any;

// ---------------------------------------------------------------- the progress itself

test('a child with no graded paper has nothing to show yet', async () => {
  const p = await buildProgress(student(), []);
  assert.deepEqual(p.summary, { pendingCount: 0, clearedCount: 0, papersGraded: 0, lastAssessedAt: null });
  assert.deepEqual(p.levels, []);
  assert.deepEqual(p.papers, []);
});

test('a child graded before levels were stored: the history is replayed from their papers, oldest first', async () => {
  const reports = [
    report('r2', 'S1', '2026-12-02T10:00:00.000Z', [23], [25], 1, 2),
    report('r1', 'S1', '2026-12-01T10:00:00.000Z', [21, 22, 24], [23, 25], 3, 5),
  ];
  const p = await buildProgress(student(), reports);

  // Paper 1 missed 23 and 25; paper 2 cleared 23 and missed 25 again.
  assert.deepEqual(p.levels.map(l => [l.levelNumber, l.status, l.attempts, l.fails]), [
    [21, 'cleared', 1, 0], [22, 'cleared', 1, 0], [23, 'cleared', 2, 1], [24, 'cleared', 1, 0], [25, 'pending', 2, 2],
  ]);
  assert.deepEqual(p.summary, { pendingCount: 1, clearedCount: 4, papersGraded: 2, lastAssessedAt: '2026-12-02T10:00:00.000Z' });
  assert.deepEqual(p.papers.map(x => x.number), [2, 1], 'newest first, numbered in the order they were graded');
  assert.deepEqual(p.papers[1].levels.map(l => [l.levelNumber, l.result]), [[21, 'passed'], [22, 'passed'], [23, 'failed'], [24, 'passed'], [25, 'failed']]);
  assert.equal(p.papers[1].score, 3);
  assert.equal(p.papers[1].levels[0].levelName.length > 0, true);
});

test('a child with stored levels: the stored levels are used', async () => {
  const p = await buildProgress(student({
    pendingLevels: [30],
    levelRecords: {
      '30': { attempts: 3, passes: 0, fails: 3, lastResult: 'failed', lastAt: '2026-12-03T10:00:00.000Z' },
      '29': { attempts: 1, passes: 1, fails: 0, lastResult: 'passed', lastAt: '2026-12-01T10:00:00.000Z' },
    },
  }), []);
  assert.deepEqual(p.levels.map(l => [l.levelNumber, l.status, l.attempts]), [[29, 'cleared', 1], [30, 'pending', 3]]);
});

test('a pending level with no record yet (seeded from an old diagnostic) still shows next to recorded levels', async () => {
  const p = await buildProgress(student({
    pendingLevels: [27],
    levelRecords: { '29': { attempts: 1, passes: 1, fails: 0, lastResult: 'passed', lastAt: '2026-12-01T10:00:00.000Z' } },
  }), []);
  assert.deepEqual(p.levels.map(l => [l.levelNumber, l.status, l.attempts]), [[27, 'pending', 0], [29, 'cleared', 1]]);
});

test('only graded diagnostic papers count: a worksheet report is not a graded paper, even with level data', async () => {
  const worksheet = { ...report('w1', 'S1', '2026-12-01T10:00:00.000Z', [19], [20], 3, 5), worksheetId: 'ws_1' };
  const bare = { ...report('w2', 'S1', '2026-12-02T10:00:00.000Z', [], [], 3, 5), passedLevels: undefined, failedLevels: undefined };
  const p = await buildProgress(student(), [worksheet, bare]);
  assert.equal(p.summary.papersGraded, 0);
  assert.deepEqual(p.levels, []);
});

// ---------------------------------------------------------------- the route

test('the route: progress of a real child, with login and access rules', async () => {
  const kid = (await dbStore.getStudents()).find(s => s.schoolId === 'gps-mt-001')!;
  await dbStore.addEvaluationReport(report('rep_a', kid.id, '2026-12-01T10:00:00.000Z', [21], [22], 1, 2));
  await dbStore.addEvaluationReport(report('rep_b', kid.id, '2026-12-02T10:00:00.000Z', [22], [], 1, 1));

  const res = await api('GET', `/api/students/${kid.id}/progress`, TEACHER);
  assert.equal(res.status, 200, JSON.stringify(res.json).slice(0, 200));
  assert.deepEqual(res.json.levels.map((l: any) => [l.levelNumber, l.status]), [[21, 'cleared'], [22, 'cleared']]);
  assert.equal(res.json.papers.length, 2);
  assert.equal(JSON.stringify(res.json).includes('"answer"'), false, 'no answers or keys');

  assert.equal((await api('GET', `/api/students/${kid.id}/progress`, null)).status, 401);
  assert.equal((await api('GET', `/api/students/${kid.id}/progress`, otherSchoolTeacher)).status, 403);
  assert.equal((await api('GET', `/api/students/nope/progress`, TEACHER)).status, 404);
});

test('the class summary: replayed per child, skips children the caller cannot see, refuses bad lists', async () => {
  const kids = (await dbStore.getStudents()).filter(s => s.schoolId === 'gps-mt-001');
  const [a, b] = [kids[1], kids[2]];
  await dbStore.addEvaluationReport(report('rep_c1', a.id, '2026-12-01T10:00:00.000Z', [19, 20], [21], 2, 3));
  const outsider = (await dbStore.getStudents()).find(s => s.schoolId !== 'gps-mt-001')!;

  const res = await api('POST', '/api/students/progress-summary', TEACHER, { studentIds: [a.id, b.id, outsider.id, 'nope'] });
  assert.equal(res.status, 200, JSON.stringify(res.json).slice(0, 200));
  assert.deepEqual(res.json.summaries[a.id], { pending: [21], clearedCount: 2, lastAssessedAt: '2026-12-01T10:00:00.000Z' });
  assert.deepEqual(res.json.summaries[b.id], { pending: [], clearedCount: 0, lastAssessedAt: null });
  assert.equal(outsider.id in res.json.summaries, false, 'a child from another school is left out');
  assert.equal('nope' in res.json.summaries, false);

  assert.equal((await api('POST', '/api/students/progress-summary', null, { studentIds: [a.id] })).status, 401);
  for (const studentIds of [undefined, [], 'x', [1], Array.from({ length: 501 }, (_, i) => `s${i}`)]) {
    assert.equal((await api('POST', '/api/students/progress-summary', TEACHER, { studentIds })).status, 400, JSON.stringify(studentIds)?.slice(0, 30));
  }
});
