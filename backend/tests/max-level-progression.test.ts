import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Worksheet } from '../src/db';

// Regression tests for #706: the hardcoded cap of 59 is replaced by LEVEL_COUNT.
//
// Test 1: a Class 2 all-correct diagnostic places the student at level 70, not 59.
//         Route: POST /api/students/:id/diagnostic/submit
//
// Test 2: a student at level 59 who submits all-correct standard worksheet answers
//         advances to level 60 via the real evaluation route.
//         Route: POST /api/evaluation/submit
//
// Both tests use real HTTP routes with no mocks.

const originalCwd = process.cwd();
const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fln-706-progression-test-'));
fs.mkdirSync(path.join(scratchDir, 'data'), { recursive: true });
process.chdir(scratchDir);
delete process.env.MONGODB_URI;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'max-level-706-test-secret';
process.env.SEED_DEMO_PASSWORD = 'TestPass@123';

const { dbStore } = await import('../src/db');
const { JWT_SECRET } = await import('../src/auth');
const { registerStudentRoutes } = await import('../src/routes/students');
const { registerEvaluationRoutes } = await import('../src/routes/evaluation');
const express = (await import('express')).default;
const jwt = (await import('jsonwebtoken')).default;

await dbStore.init();

const app = express();
app.use(express.json());
registerStudentRoutes(app);
registerEvaluationRoutes(app);

const server: http.Server = await new Promise(resolve => {
  const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
});
const baseUrl = `http://127.0.0.1:${(server.address() as import('net').AddressInfo).port}`;
const teacherEmail = 'gps-mt-001.t01@fln.org';
const studentId = 's1';
const token = jwt.sign({ email: teacherEmail }, JWT_SECRET, { expiresIn: '1h' });

after(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close(err => (err ? reject(err) : resolve()))
  );
  process.chdir(originalCwd);
  fs.rmSync(scratchDir, { recursive: true, force: true });
});

// Class 2 paper: one question per level 60-69, matching the existing
// concept-mastery-diagnostic test fixture so this is a comparable scenario.
const diagQuestion = (level: number, conceptId: string, answer: string) => ({
  question_id: `Q706_${level}`,
  question: `Level ${level} question`,
  answer,
  answer_type: 'number',
  topic: `Topic ${level}`,
  subtopic: `Topic ${level}`,
  difficulty: 'medium',
  source_level: level,
  conceptId,
});
const diagQuestions = [
  diagQuestion(60, 'S4.15', '4'),
  diagQuestion(61, 'S5.1',  '345'),
  diagQuestion(62, 'S5.2',  '10'),
  diagQuestion(63, 'S5.3',  '25'),
  diagQuestion(64, 'S5.4',  '50'),
  diagQuestion(65, 'S5.5',  '15'),
  diagQuestion(66, 'S5.6',  '12'),
  diagQuestion(67, 'S5.7',  '4'),
  diagQuestion(68, 'S5.8',  '20'),
  diagQuestion(69, 'S5.10', '1/2'),
];

test('#706 all-correct Class 2 diagnostic places student above level 59', async () => {
  const answers = Object.fromEntries(diagQuestions.map(q => [q.question_id, q.answer]));

  const response = await fetch(`${baseUrl}/api/students/${studentId}/diagnostic/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ questions: diagQuestions, answers }),
  });
  assert.equal(response.status, 200, 'diagnostic/submit returned non-200');
  const body = await response.json() as any;

  // Highest assessed level is 69; placement must be 70, not capped at 59.
  assert.equal(body.report.recommendedLevel, 70,
    `expected recommendedLevel 70, got ${body.report.recommendedLevel} — cap not removed`);
  assert.equal(body.report.score, diagQuestions.length, 'all questions should score correct');

  const students = await dbStore.getStudents();
  const student = students.find(s => s.id === studentId);
  assert.ok(student, 'student not found in db');
  assert.equal(student!.currentLevel, 70,
    `expected currentLevel 70, got ${student!.currentLevel}`);
  assert.equal(student!.targetLevel, 71,
    `expected targetLevel 71, got ${student!.targetLevel}`);
});

test('#706 student at level 59 who submits all-correct standard worksheet advances to 60', async () => {
  // Reset student to level 59 (test 1 may have left them at 70).
  await dbStore.updateStudent(studentId, { currentLevel: 59, currentSubLevel: 0 });

  // Seed a worksheet with questions whose IDs start with the student's id prefix
  // so the route's studentQuestions filter includes them.
  const ws: Worksheet = {
    id:                 'ws-706-level59-advance',
    classId:            'c1',
    className:          'Class 2',
    section:            'A',
    schoolId:           'gps-mt-001',
    generatedByRole:    'teacher' as any,
    generatedByEmail:   teacherEmail,
    cycle:              'Baseline' as any,
    date:               '2026-10-01',
    questions: [
      { question_id: `${studentId}_706_q1`, question: '5+5', answer: '10', answer_type: 'number', topic: 'Addition', subtopic: 'Addition', difficulty: 'easy', source_level: 59 },
      { question_id: `${studentId}_706_q2`, question: '6+4', answer: '10', answer_type: 'number', topic: 'Addition', subtopic: 'Addition', difficulty: 'easy', source_level: 59 },
    ],
    locks: { locked: false, lockedByRole: null, lockedByEmail: null, timestamp: null },
    timing: {
      examDate:            '2026-10-01',
      printWindowStart:    '2026-10-01T00:00:00.000Z',
      printWindowEnd:      '2099-01-01T00:00:00.000Z',
      examWindowStart:     '2026-10-01T00:00:00.000Z',
      examWindowEnd:       '2099-01-01T00:00:00.000Z',
      submissionWindowEnd: '2099-01-01T00:00:00.000Z',
    },
    delayLogs: { delayedAttemptsCount: 0, submittingTeachers: [] },
  };
  (dbStore as any).data?.worksheets.push(ws);

  // Submit all answers correctly.
  const answers = { [`${studentId}_706_q1`]: '10', [`${studentId}_706_q2`]: '10' };
  const response = await fetch(`${baseUrl}/api/evaluation/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ worksheetId: ws.id, studentId, answers }),
  });
  assert.equal(response.status, 200, 'evaluation/submit returned non-200');
  const body = await response.json() as any;

  // 2/2 correct at level 59 → 100% ≥ 80% → calculateStandardAdvancement must
  // yield newLevel = Math.min(LEVEL_COUNT, 59+1) = 60, not capped at 59.
  assert.equal(body.report.recommendedLevel, 60,
    `expected recommendedLevel 60, got ${body.report.recommendedLevel} — cap not removed`);

  const students = await dbStore.getStudents();
  const student = students.find(s => s.id === studentId);
  assert.ok(student, 'student not found in db');
  assert.equal(student!.currentLevel, 60,
    `expected currentLevel 60, got ${student!.currentLevel}`);
});
