/**
 * The class paper: one short paper for every Balvatika child in the list, each child's name on
 * their own copy, one answer key, the same questions assigned to every child.
 *
 * Run: npm run test:class-paper
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';

const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fln-class-paper-test-'));
fs.mkdirSync(path.join(scratchDir, 'data'), { recursive: true });
process.chdir(scratchDir);
delete process.env.MONGODB_URI;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'dev-insecure-secret-change-me';

const { dbStore, UserRole } = await import('../src/db');
const { JWT_SECRET } = await import('../src/auth');
const { registerStudentRoutes } = await import('../src/routes/students');
const { registerClassPaperRoutes } = await import('../src/routes/classPaper');
const { CURRICULUM_MAPPING } = await import('../src/config/curriculumMap');

await dbStore.init();

const express = (await import('express')).default;
const jwtLib = (await import('jsonwebtoken')).default;
const app = express();
app.use(express.json({ limit: '5mb' }));
registerStudentRoutes(app);
registerClassPaperRoutes(app);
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


const layout = (level: number, id: string) => ({
  id, name: id, conceptId: CURRICULUM_MAPPING[level].conceptId, levelNumber: level, levelName: CURRICULUM_MAPPING[level].levelTitle,
  questionFamily: 'operation', answerFormat: 'mcq-4', constraints: [],
  variables: [{ name: 'a', kind: 'int', min: 1, max: 9 }, { name: 'b', kind: 'int', min: 1, max: 9 }],
  rows: [
    { id: 'r1', blocks: [{ id: 'b1', type: 'text', span: 12, props: { text: `L${level}: add {{a}} and {{b}}.`, size: 'md', bold: false, align: 'left' } }] },
    { id: 'r3', blocks: [{ id: 'b3', type: 'mcq', span: 12, props: { answer: '{{a + b}}', distractors: [], optionCount: 4, layout: 'inline' } }] },
  ],
  status: 'approved', createdBy: 'u', createdByEmail: 'u@x', createdAt: '', updatedAt: '', updatedByEmail: 'u@x', deletedAt: null,
}) as any;
for (const level of [19, 22, 23, 33, 46]) await dbStore.addLayoutTemplate(layout(level, `LT-${level}`));

const pdfPages = async (base64: string) => (await PDFDocument.load(Buffer.from(base64, 'base64'))).getPageCount();

async function balvatikaChildren(n: number) {
  const all = (await dbStore.getStudents()).filter(s => s.schoolId === 'gps-mt-001').slice(0, n);
  for (const s of all) await dbStore.updateStudent(s.id, { classGroup: 'Balvatika', currentLevel: null } as any);
  return all;
}

test('a class paper: one copy per child, the same questions for all, one answer key', async () => {
  const kids = await balvatikaChildren(3);
  const res = await api('POST', '/api/diagnostic/class-paper', TEACHER, { classGroup: 'Balvatika', studentIds: kids.map(k => k.id) });

  assert.equal(res.status, 200, JSON.stringify(res.json).slice(0, 300));
  assert.equal(res.json.childCount, 3);
  assert.equal(res.json.questionCount, 5);
  assert.deepEqual(res.json.levels.map((l: any) => l.levelNumber), [19, 22, 23, 33, 46]);
  assert.equal(await pdfPages(res.json.paperPdfBase64) % 3, 0, 'the same number of pages for each of the 3 children');
  assert.ok(await pdfPages(res.json.paperPdfBase64) >= 3);
  assert.equal('pdfUrl' in res.json, false, 'nothing written to the public output folder');

  const stored = await Promise.all(kids.map(k => dbStore.getStudentById(k.id)));
  const first = stored[0]!.assignedDiagnosticQuestions!;
  assert.deepEqual(first.map(q => q.source_level), [19, 22, 23, 33, 46]);
  for (const s of stored) {
    assert.deepEqual(s!.assignedDiagnosticQuestions!.map(q => q.question), first.map(q => q.question), 'every child has the same questions');
    assert.equal(s!.assignedPaperId, stored[0]!.assignedPaperId);
  }
});

test('a class paper leaves out children of another class or school, and unknown ids', async () => {
  const kids = await balvatikaChildren(2);
  const notBalvatika = (await dbStore.getStudents()).filter(s => s.schoolId === 'gps-mt-001')[3];
  await dbStore.updateStudent(notBalvatika.id, { classGroup: 'Class 2' } as any);
  const outsider = (await dbStore.getStudents()).find(s => s.schoolId !== 'gps-mt-001')!;
  await dbStore.updateStudent(outsider.id, { classGroup: 'Balvatika' } as any);

  const res = await api('POST', '/api/diagnostic/class-paper', TEACHER, { classGroup: 'Balvatika', studentIds: [...kids.map(k => k.id), notBalvatika.id, outsider.id, 'nope'] });
  assert.equal(res.status, 200);
  assert.equal(res.json.childCount, 2);
  assert.equal((await dbStore.getStudentById(outsider.id))!.assignedDiagnosticQuestions, undefined, 'another school\'s child is not given the paper');
  assert.equal((await dbStore.getStudentById(notBalvatika.id))!.assignedDiagnosticQuestions, undefined);

  const none = await api('POST', '/api/diagnostic/class-paper', TEACHER, { classGroup: 'Balvatika', studentIds: [notBalvatika.id, outsider.id] });
  assert.equal(none.status, 404);
});

test('a class paper: login needed, bad requests refused with a clear message', async () => {
  const kids = await balvatikaChildren(1);
  assert.equal((await api('POST', '/api/diagnostic/class-paper', null, { classGroup: 'Balvatika', studentIds: [kids[0].id] })).status, 401);
  for (const body of [{}, { classGroup: 'Class 2', studentIds: [kids[0].id] }, { classGroup: 'Balvatika' }, { classGroup: 'Balvatika', studentIds: [] }, { classGroup: 'Balvatika', studentIds: [1] }, { classGroup: 'Balvatika', studentIds: Array.from({ length: 301 }, (_, i) => `s${i}`) }]) {
    const res = await api('POST', '/api/diagnostic/class-paper', TEACHER, body);
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 50));
    assert.ok(res.json.error.length > 10);
  }
});

test('a class paper with no approved questions says what to do and assigns nothing', async () => {
  const kids = await balvatikaChildren(1);
  const before = (await dbStore.getStudentById(kids[0].id))!.assignedPaperId;
  for (const t of await dbStore.getLayoutTemplates()) await dbStore.updateLayoutTemplate(t.id, { status: 'draft' } as any);
  const res = await api('POST', '/api/diagnostic/class-paper', TEACHER, { classGroup: 'Balvatika', studentIds: [kids[0].id] });
  assert.equal(res.status, 400);
  assert.match(res.json.error, /superadmin needs to approve templates/);
  assert.equal((await dbStore.getStudentById(kids[0].id))!.assignedPaperId, before, 'the child keeps the paper they had');
});
