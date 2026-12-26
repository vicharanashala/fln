/**
 * The class diagnostic (a few questions, one per level, spread over the child's class)
 * and the next paper (new questions from the levels the child missed), both from the
 * Template Builder's approved templates and both assigned to the child so
 * "Enter Results" grades them.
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
const { registerDiagnosticBulkRoutes } = await import('../src/routes/diagnosticBulk');
const { paperLevels } = await import('../src/services/nextPaper');
const { applyResults } = await import('../src/services/pendingLevels');
const { classLevelRange, spreadLevels } = await import('../src/services/classDiagnostic');

await dbStore.init();

const express = (await import('express')).default;
const jwtLib = (await import('jsonwebtoken')).default;
const app = express();
app.use(express.json({ limit: '5mb' }));
registerStudentRoutes(app);
registerNextPaperRoutes(app);
registerDiagnosticBulkRoutes(app);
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

// Approved templates for levels 19, 22, 23, 33 and 46 only.
for (const level of [19, 22, 23, 33, 46]) await dbStore.addLayoutTemplate(layout(level, `LT-${level}`));

// ---------------------------------------------------------------- the pending list

const empty = { pending: [] as number[], records: {} };

test('pending: a missed level goes on the list, a level answered right does not', () => {
  const after = applyResults(empty, [21, 22, 24], [23, 25], '2026-12-15T10:00:00.000Z');
  assert.deepEqual(after.pending, [23, 25]);
});

test('pending: a level stays pending until a later paper has every question on it right', () => {
  const first = applyResults(empty, [21, 22, 24], [23, 25], '2026-12-15T10:00:00.000Z');
  // The next paper has 23 and 25 again: 23 is cleared, 25 fails again.
  const second = applyResults(first, [23], [25], '2026-12-16T10:00:00.000Z');
  assert.deepEqual(second.pending, [25]);
  // A paper that does not ask about 25 does not clear it.
  const third = applyResults(second, [30], [], '2026-12-17T10:00:00.000Z');
  assert.deepEqual(third.pending, [25]);
  const fourth = applyResults(third, [25], [], '2026-12-18T10:00:00.000Z');
  assert.deepEqual(fourth.pending, []);
});

test('pending: a level with one wrong question is failed even if the others were right', () => {
  const after = applyResults({ pending: [23], records: {} }, [23], [23], '2026-12-15T10:00:00.000Z');
  assert.deepEqual(after.pending, [23]);
});

test('pending: attempts are counted per level', () => {
  const first = applyResults(empty, [22], [23], '2026-12-15T10:00:00.000Z');
  const second = applyResults(first, [23], [], '2026-12-16T10:00:00.000Z');
  assert.deepEqual(second.records['23'], { attempts: 2, passes: 1, fails: 1, lastResult: 'passed', lastAt: '2026-12-16T10:00:00.000Z' });
  assert.equal(second.records['22'].attempts, 1);
});

test('paper levels: pending levels are mandatory, extra levels are added, everything lowest first', () => {
  assert.deepEqual(paperLevels([23, 25], [28, 26, 27], 21), { mandatory: [23, 25], extra: [26, 27, 28], levels: [23, 25, 26, 27, 28] });
});

test('paper levels: an extra level that is already pending is not counted twice', () => {
  assert.deepEqual(paperLevels([23, 25], [25, 30], 21).levels, [23, 25, 30]);
});

test('paper levels: nothing pending and nothing added is the level the child is on', () => {
  assert.deepEqual(paperLevels([], [], 30).levels, [30]);
});

// ---------------------------------------------------------------- the class and its levels

test('class levels: Balvatika is 19 to 46, Class 1 is 47 to 60, and classes the curriculum does not split are null', () => {
  assert.deepEqual(classLevelRange('Balvatika'), { first: 19, last: 46 });
  assert.deepEqual(classLevelRange('Class 1'), { first: 47, last: 60 });
  assert.deepEqual(classLevelRange('Class 2'), { first: 61, last: 77 });
  assert.equal(classLevelRange('Class 4'), null);
  assert.equal(classLevelRange('Nonsense'), null);
});

test('spread: levels evenly across the class, both ends included', () => {
  assert.deepEqual(spreadLevels(19, 46, 5), [19, 26, 33, 39, 46]);
  assert.deepEqual(spreadLevels(47, 60, 5), [47, 50, 54, 57, 60]);
});

test('spread: one question is the middle level, more questions than levels is every level', () => {
  assert.deepEqual(spreadLevels(47, 60, 1), [54]);
  assert.deepEqual(spreadLevels(47, 49, 5), [47, 48, 49]);
});

// ---------------------------------------------------------------- the route

let counter = 0;
/** A new child at the test school, so no test depends on another one's leftovers. */
async function child(opts: { level: number | null; classGroup?: string; prior?: { passed: number[]; failed: number[]; at?: string } }) {
  counter += 1;
  const template = (await dbStore.getStudents()).find(s => s.schoolId === 'gps-mt-001')!;
  const id = `NP_TEST_${counter}`;
  const { assignedDiagnosticQuestions, assignedPaperId, ...rest } = template as any;
  await dbStore.addStudent({
    ...rest, id, name: `Test Child ${counter}`, levelHistory: [],
    currentLevel: opts.level, currentSubLevel: 0, ...(opts.classGroup ? { classGroup: opts.classGroup } : {}),
  });
  if (opts.prior) {
    await dbStore.addEvaluationReport({
      id: `rep_prior_${counter}`, studentId: id, worksheetId: 'diagnostic', score: 3, totalQuestions: 6,
      conceptMastery: {}, narrative: 'baseline', recommendedLevel: Math.min(...opts.prior.failed), recommendedSubLevel: 1,
      timestamp: opts.prior.at ?? '2026-12-01T10:00:00.000Z', passedLevels: opts.prior.passed, failedLevels: opts.prior.failed,
    } as any);
  }
  return id;
}

const allCorrect = (n: number) => ({ results: Object.fromEntries(Array.from({ length: n }, (_, i) => [`Q${i + 1}`, 'correct'])) });
const isPdf = (base64: string) => Buffer.from(base64, 'base64').subarray(0, 5).toString() === '%PDF-';

// ---- the class diagnostic

test('class diagnostic: 5 questions, each from a different level, spread over the class', async () => {
  const id = await child({ level: null, classGroup: 'Balvatika' });
  const res = await api('POST', `/api/students/${id}/class-diagnostic`, TEACHER, {});

  assert.equal(res.status, 200, JSON.stringify(res.json).slice(0, 300));
  assert.equal(res.json.questionCount, 5);
  assert.deepEqual(res.json.levels.map((l: any) => l.levelNumber), [19, 22, 23, 33, 46], 'nearest levels that have approved questions, one each');
  assert.deepEqual(res.json.shortfalls, []);
  assert.ok(isPdf(res.json.paperPdfBase64) && isPdf(res.json.keyPdfBase64));
  assert.equal('pdfUrl' in res.json, false, 'the key must not be written to the public output folder');
  const stored = (await dbStore.getStudentById(id))!;
  assert.deepEqual(stored.assignedDiagnosticQuestions!.map(q => q.source_level), [19, 22, 23, 33, 46], 'every question carries its level');
  assert.ok(stored.assignedPaperId);
});

test('class diagnostic: the number of questions can be changed, within limits', async () => {
  const id = await child({ level: null, classGroup: 'Balvatika' });
  const three = await api('POST', `/api/students/${id}/class-diagnostic`, TEACHER, { questions: 3 });
  assert.equal(three.status, 200);
  assert.equal(three.json.questionCount, 3);
  for (const questions of [0, 11, 'five']) {
    const bad = await api('POST', `/api/students/${id}/class-diagnostic`, TEACHER, { questions });
    assert.equal(bad.status, 400, String(questions));
    assert.match(bad.json.error, /whole number/);
  }
});

test('class diagnostic: a class with no approved questions, or not covered, gets a clear message', async () => {
  const noTemplates = await api('POST', `/api/students/${await child({ level: null, classGroup: 'Class 1' })}/class-diagnostic`, TEACHER, {});
  assert.equal(noTemplates.status, 400);
  assert.match(noTemplates.json.error, /superadmin needs to approve templates/);

  const notCovered = await api('POST', `/api/students/${await child({ level: null, classGroup: 'Class 9' })}/class-diagnostic`, TEACHER, {});
  assert.equal(notCovered.status, 400);
  assert.match(notCovered.json.error, /no levels for Class 9/);
});

test('the whole loop: 5-question diagnostic, the wrong answers name the missed levels, the next paper is built from those levels', async () => {
  const id = await child({ level: null, classGroup: 'Balvatika' });
  await api('POST', `/api/students/${id}/class-diagnostic`, TEACHER, {}); // levels 19, 22, 23, 33, 46

  // Q2 (level 22) and Q4 (level 33) are wrong.
  const marks = { results: { Q1: 'correct', Q2: 'wrong', Q3: 'correct', Q4: 'wrong', Q5: 'correct' } };
  const graded = await api('POST', `/api/students/${id}/diagnostic/results`, TEACHER, marks);
  assert.equal(graded.status, 200, JSON.stringify(graded.json).slice(0, 300));
  assert.deepEqual(graded.json.report.failedLevels, [22, 33]);
  assert.equal(graded.json.report.recommendedLevel, 22, 'placed at the lowest missed level');

  const next = await api('POST', `/api/students/${id}/next-paper`, TEACHER, {});
  assert.equal(next.status, 200, JSON.stringify(next.json).slice(0, 300));
  assert.deepEqual(next.json.levels.map((l: any) => [l.levelNumber, l.count]), [[22, 3], [33, 3]], 'only the missed levels, three new questions each');
  assert.equal(next.json.questionCount, 6);
  const stored = (await dbStore.getStudentById(id))!;
  assert.deepEqual(stored.assignedDiagnosticQuestions!.map(q => q.source_level), [22, 22, 22, 33, 33, 33]);

  assert.deepEqual((await dbStore.getStudentById(id))!.pendingLevels, [22, 33], 'the missed levels are on the pending list');

  // Passing it clears both levels, and nothing is mistaken for a repeat.
  const second = await api('POST', `/api/students/${id}/diagnostic/results`, TEACHER, allCorrect(6));
  assert.equal(second.status, 200, JSON.stringify(second.json).slice(0, 300));
  assert.equal(second.json.alreadySubmitted, undefined);
  assert.equal(second.json.report.score, 6);
  assert.deepEqual((await dbStore.getStudentById(id))!.pendingLevels, [], 'cleared');
});

test('Lakshya\'s example: pending levels stay mandatory, the teacher adds more, a level clears only when passed', async () => {
  const id = await child({ level: null, classGroup: 'Balvatika' });
  await api('POST', `/api/students/${id}/class-diagnostic`, TEACHER, {}); // 19, 22, 23, 33, 46
  // 22 and 33 wrong.
  await api('POST', `/api/students/${id}/diagnostic/results`, TEACHER, { results: { Q1: 'correct', Q2: 'wrong', Q3: 'correct', Q4: 'wrong', Q5: 'correct' } });

  // Next paper: pending 22 and 33, teacher adds 46. The teacher cannot drop a pending level.
  const next = await api('POST', `/api/students/${id}/next-paper`, TEACHER, { questionsPerLevel: 1, extraLevels: [46] });
  assert.equal(next.status, 200, JSON.stringify(next.json).slice(0, 300));
  assert.deepEqual(next.json.levels.map((l: any) => l.levelNumber), [22, 33, 46]);

  // 22 right, 33 wrong again, 46 right: 22 clears, 33 stays, 46 was never pending.
  const graded = await api('POST', `/api/students/${id}/diagnostic/results`, TEACHER, { results: { Q1: 'correct', Q2: 'wrong', Q3: 'correct' } });
  assert.equal(graded.status, 200, JSON.stringify(graded.json).slice(0, 300));
  const stored = (await dbStore.getStudentById(id))!;
  assert.deepEqual(stored.pendingLevels, [33]);
  assert.equal(stored.levelRecords!['33'].attempts, 2);
  assert.equal(stored.levelRecords!['33'].fails, 2);
  assert.equal(stored.levelRecords!['22'].passes, 1);

  // The pending level is still in the next paper even if the teacher asks for something else.
  const again = await api('POST', `/api/students/${id}/next-paper`, TEACHER, { questionsPerLevel: 1, extraLevels: [19] });
  assert.deepEqual(again.json.levels.map((l: any) => l.levelNumber), [19, 33]);
});

test('assessment state: pending, cleared and the levels a teacher may add', async () => {
  const id = await child({ level: 22, prior: { passed: [20, 21], failed: [22, 23] } });
  const res = await api('GET', `/api/students/${id}/assessment-state`, TEACHER);

  assert.equal(res.status, 200);
  assert.deepEqual(res.json.pending.map((l: any) => l.levelNumber), [22, 23], 'seeded from the latest diagnostic for a child graded before the list was stored');
  assert.equal(res.json.pending[0].levelName, 'Seriation (Up to 5 Objects, by Size/Length/Weight)');
  assert.equal(res.json.addableLevels.some((l: any) => l.levelNumber === 22), false, 'a pending level is not offered as an extra');
  assert.equal(res.json.addableLevels.some((l: any) => l.levelNumber === 24), true);
  assert.equal(JSON.stringify(res.json).includes('"answer"'), false);

  assert.equal((await api('GET', `/api/students/${id}/assessment-state`, null)).status, 401);
  assert.equal((await api('GET', `/api/students/${id}/assessment-state`, otherSchoolTeacher)).status, 403);
  assert.equal((await api('GET', `/api/students/nope/assessment-state`, TEACHER)).status, 404);
});

test('next paper: more pending levels than a paper can hold is refused with a clear message', async () => {
  const failed = Array.from({ length: 21 }, (_, i) => 19 + i);
  const id = await child({ level: 19, prior: { passed: [], failed } });
  const res = await api('POST', `/api/students/${id}/next-paper`, TEACHER, {});
  assert.equal(res.status, 400);
  assert.match(res.json.error, /at most 20 levels/);
});

test('next paper: new questions from the missed levels only, assigned to the child, paper and key returned as PDFs', async () => {
  const id = await child({ level: 19, prior: { passed: [20, 21, 23], failed: [19, 22] } });
  const res = await api('POST', `/api/students/${id}/next-paper`, TEACHER, {});

  assert.equal(res.status, 200, JSON.stringify(res.json).slice(0, 300));
  assert.deepEqual(res.json.levels.map((l: any) => [l.levelNumber, l.count]), [[19, 3], [22, 3]]);
  assert.deepEqual(res.json.shortfalls, []);
  assert.equal(res.json.questionCount, 6);
  assert.ok(isPdf(res.json.paperPdfBase64) && isPdf(res.json.keyPdfBase64));
  assert.equal('pdfUrl' in res.json, false, 'the key must not be written to the public output folder');

  const stored = (await dbStore.getStudentById(id))!;
  assert.deepEqual(stored.assignedDiagnosticQuestions!.map(q => q.question_id), ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6']);
  assert.deepEqual(stored.assignedDiagnosticQuestions!.map(q => q.source_level), [19, 19, 19, 22, 22, 22]);
  assert.ok(stored.assignedPaperId, 'the paper is marked so its results are not mistaken for an earlier diagnostic');
});

test('next paper: the questions per missed level can be chosen', async () => {
  const id = await child({ level: 19, prior: { passed: [], failed: [19, 22] } });
  const res = await api('POST', `/api/students/${id}/next-paper`, TEACHER, { questionsPerLevel: 1 });
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.levels.map((l: any) => [l.levelNumber, l.count]), [[19, 1], [22, 1]]);
});

test('next paper: a missed level with no approved questions is reported, not hidden', async () => {
  const id = await child({ level: 19, prior: { passed: [], failed: [19, 24] } });
  const res = await api('POST', `/api/students/${id}/next-paper`, TEACHER, {});
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.levels.map((l: any) => l.levelNumber), [19]);
  assert.deepEqual(res.json.shortfalls.map((s: any) => s.levelNumber), [24]);
});

test('next paper: the assigned paper shows in "Enter Results" without any answers', async () => {
  const id = await child({ level: 19, prior: { passed: [20, 21], failed: [19, 22] } });
  await api('POST', `/api/students/${id}/next-paper`, TEACHER, {});
  const res = await api('GET', `/api/students/${id}/diagnostic/paper`, TEACHER);

  assert.equal(res.status, 200);
  assert.equal(res.json.questions.length, 6);
  assert.equal(JSON.stringify(res.json).includes('"answer"'), false);
});

test('next paper: results are graded, move the child on, and are not blocked by an earlier diagnostic the same day', async () => {
  const today = new Date().toISOString();
  const id = await child({ level: 19, prior: { passed: [20, 21], failed: [19, 22], at: today } });
  await api('POST', `/api/students/${id}/next-paper`, TEACHER, {});
  const res = await api('POST', `/api/students/${id}/diagnostic/results`, TEACHER, allCorrect(6));

  assert.equal(res.status, 200, JSON.stringify(res.json).slice(0, 300));
  assert.equal(res.json.alreadySubmitted, undefined, 'a new paper is not a retry of the earlier diagnostic');
  assert.equal(res.json.report.score, 6);
  assert.equal(res.json.report.recommendedLevel, 23, 'passed levels 19 and 22, so the next level that was not known');
  assert.ok(res.json.report.paperId);
});

test('next paper: submitting the same results again is still treated as a retry', async () => {
  const id = await child({ level: 19, prior: { passed: [20, 21], failed: [19, 22] } });
  await api('POST', `/api/students/${id}/next-paper`, TEACHER, {});
  await api('POST', `/api/students/${id}/diagnostic/results`, TEACHER, allCorrect(6));
  const again = await api('POST', `/api/students/${id}/diagnostic/results`, TEACHER, allCorrect(6));

  assert.equal(again.status, 200);
  assert.equal(again.json.alreadySubmitted, true);
});

// ---- both routes

// ---- scanning: the answer key and grading for papers made by the new buttons

test('a multiple-choice question is stored the way grading expects: the option text, as a choice question', async () => {
  const id = await child({ level: null, classGroup: 'Balvatika' });
  await api('POST', `/api/students/${id}/class-diagnostic`, TEACHER, {});
  const stored = (await dbStore.getStudentById(id))!.assignedDiagnosticQuestions!;
  for (const q of stored) {
    assert.equal(q.answer_type, 'choice', q.question_id);
    assert.equal(q.choices!.length, 4);
    assert.ok(q.choices!.includes(q.answer), 'the answer is one of the options, not a letter');
    assert.equal(/^[A-D]$/.test(q.answer), false);
    // The option kept is the one the layout's own key points at (its letter), not just any option.
    const letter = q.layout!.answers[0];
    assert.equal(q.answer, q.layout!.choices![letter.charCodeAt(0) - 65], `Q: ${q.question_id}`);
  }
});

test('the scanner can read the answer key of a paper built by the new buttons', async () => {
  const id = await child({ level: null, classGroup: 'Balvatika' });
  const none = await api('GET', `/api/diagnostic/student/${id}/answer-key`, TEACHER);
  assert.equal(none.status, 404, 'no paper yet: the existing endpoint finds no key');

  await api('POST', `/api/students/${id}/class-diagnostic`, TEACHER, {});
  const res = await api('GET', `/api/diagnostic/student/${id}/answer-key`, TEACHER);
  assert.equal(res.status, 200, JSON.stringify(res.json).slice(0, 200));
  assert.equal(res.json.questions.length, 5);
  assert.deepEqual(res.json.questions.map((q: any) => q.question_id), ['Q1', 'Q2', 'Q3', 'Q4', 'Q5']);
  assert.ok(res.json.questions.every((q: any) => typeof q.answer === 'string' && q.answer !== '' && q.question.length > 0), 'every row has its prompt and its right answer');
  assert.ok(res.json.answerKey.every((q: any) => typeof q.answer === 'string' && q.answer !== ''));
  assert.deepEqual(res.json.answerKey.map((q: any) => q.qid), ['Q1', 'Q2', 'Q3', 'Q4', 'Q5']);

  assert.equal((await api('GET', `/api/diagnostic/student/${id}/answer-key`, null)).status, 401);
  assert.equal((await api('GET', `/api/diagnostic/student/${id}/answer-key`, otherSchoolTeacher)).status, 403);
});

test('a child whose paper came from an older generator gets no key from this lookup', async () => {
  const id = await child({ level: null, classGroup: 'Balvatika' });
  await api('POST', `/api/students/${id}/class-diagnostic`, TEACHER, {});
  // An older generator assigns questions without a paper id, which clears it.
  await dbStore.assignDiagnosticPaperToStudent(id, [{ question_id: 'Q1', question: 'Old paper', answer: '3', answer_type: 'text', topic: 't', subtopic: '', difficulty: 'easy', source_level: 10 }] as any);
  const res = await api('GET', `/api/diagnostic/student/${id}/answer-key`, TEACHER);
  assert.equal(res.status, 404, 'the old paper has its own stored key; this lookup must not answer for it');
});

test('a scanned sheet for a new paper is graded right: the letter, the option text, and a wrong answer', async () => {
  const id = await child({ level: null, classGroup: 'Balvatika' });
  await api('POST', `/api/students/${id}/class-diagnostic`, TEACHER, {});
  const stored = (await dbStore.getStudentById(id))!.assignedDiagnosticQuestions!;
  const letterOf = (q: any) => 'ABCD'[q.choices.indexOf(q.answer)];
  const wrongOf = (q: any) => q.choices.find((c: string) => c !== q.answer);

  // Q1 by letter, Q2 by option text, Q3 wrong, Q4 blank, Q5 by letter.
  const answers = { Q1: letterOf(stored[0]), Q2: stored[1].answer, Q3: wrongOf(stored[2]), Q4: '', Q5: letterOf(stored[4]) };
  const res = await api('POST', `/api/students/${id}/diagnostic/submit`, TEACHER, { answers });
  assert.equal(res.status, 200, JSON.stringify(res.json).slice(0, 300));
  assert.equal(res.json.report.score, 3, 'Q1, Q2 and Q5 are right');
  assert.deepEqual(res.json.report.failedLevels, [stored[2].source_level, stored[3].source_level].sort((a, b) => a - b));
});

test('who may build a paper: needs a login and access to the child', async () => {
  const id = await child({ level: 19, classGroup: 'Balvatika' });
  for (const route of ['next-paper', 'class-diagnostic']) {
    assert.equal((await api('POST', `/api/students/${id}/${route}`, null, {})).status, 401, route);
    assert.equal((await api('POST', `/api/students/${id}/${route}`, otherSchoolTeacher, {})).status, 403, route);
    assert.equal((await api('POST', `/api/students/does-not-exist/${route}`, TEACHER, {})).status, 404, route);
  }
});

test('next paper: bad options are refused with a clear message', async () => {
  const id = await child({ level: 19 });
  for (const body of [{ questionsPerLevel: 0 }, { questionsPerLevel: 99 }, { questionsPerLevel: 'two' }]) {
    const res = await api('POST', `/api/students/${id}/next-paper`, TEACHER, body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.match(res.json.error, /whole number/);
  }
  for (const extraLevels of ['22', [0], [110], [22.5], ['22'], [null]]) {
    const res = await api('POST', `/api/students/${id}/next-paper`, TEACHER, { extraLevels });
    assert.equal(res.status, 400, JSON.stringify(extraLevels));
    assert.match(res.json.error, /^Extra levels must be level numbers from 1 to 109/);
  }
});

test('next paper: a child with no level, or a level with no approved template, gets a clear message', async () => {
  const none = await api('POST', `/api/students/${await child({ level: null })}/next-paper`, TEACHER, {});
  assert.equal(none.status, 400);
  assert.match(none.json.error, /no level yet/);

  const low = await api('POST', `/api/students/${await child({ level: 10 })}/next-paper`, TEACHER, {});
  assert.equal(low.status, 400);
  assert.match(low.json.error, /superadmin needs to approve templates/);
});

test('next paper: when no pending level has an approved template the teacher is told what to do', async () => {
  const res = await api('POST', `/api/students/${await child({ level: 40 })}/next-paper`, TEACHER, {});
  assert.equal(res.status, 400);
  assert.match(res.json.error, /superadmin needs to approve templates/);
});
