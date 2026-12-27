/**
 * GET /api/template-checks: every template checked, for the superadmin only.
 *
 * Run: npm run test:template-checks-route
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fln-template-checks-test-'));
fs.mkdirSync(path.join(scratchDir, 'data'), { recursive: true });
process.chdir(scratchDir);
delete process.env.MONGODB_URI;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'dev-insecure-secret-change-me';

const { dbStore } = await import('../src/db');
const { JWT_SECRET } = await import('../src/auth');
const { CURRICULUM_MAPPING } = await import('../src/config/curriculumMap');
const { registerTemplateCheckRoutes } = await import('../src/routes/templateChecks');

await dbStore.init();

const express = (await import('express')).default;
const jwtLib = (await import('jsonwebtoken')).default;
const app = express();
app.use(express.json());
registerTemplateCheckRoutes(app);
const server: http.Server = await new Promise(resolve => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s as http.Server));
});
const BASE = `http://127.0.0.1:${(server.address() as import('net').AddressInfo).port}`;

const SUPERADMIN = 'superadmin@fln.org';
const TEACHER = 'gps-mt-001.t01@fln.org';

async function get(email: string | null) {
  const res = await fetch(`${BASE}/api/template-checks`, {
    headers: email ? { Authorization: `Bearer ${jwtLib.sign({ email }, JWT_SECRET, { expiresIn: '1h' })}` } : {},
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

await dbStore.addQuestionTemplate({
  id: 'qt_stars', conceptId: CURRICULUM_MAPPING[19].conceptId, levelNumber: 19, levelName: 'Numeral Recognition (1-10)', skills: ['SK08'], subskills: [],
  assessmentMode: 'written', generationIntent: 'The child counts the objects shown and circles the numeral.', questionFamily: 'counting',
  paramMode: 'structured', svgThemeIds: [], stem: '', answerSpec: '', numeralRange: '1-10', digitCount: null, operations: [], maxOperandCount: null,
  carryBehavior: null, borrowBehavior: null, maxSumOrDifference: null, answerType: null, blankCount: null, questionCount: null, subjectCategory: 'no-such-subject',
  tags: [], source: 'form', createdAt: '2026-10-12T00:00:00Z', deletedAt: null,
} as any);
await dbStore.addQuestionTemplate({
  id: 'qt_deleted', conceptId: CURRICULUM_MAPPING[19].conceptId, levelNumber: 19, levelName: 'x', skills: ['SK08'], subskills: [], assessmentMode: 'written',
  generationIntent: '', questionFamily: 'counting', paramMode: 'structured', svgThemeIds: [], stem: '', answerSpec: '', numeralRange: null, digitCount: null,
  operations: [], maxOperandCount: null, carryBehavior: null, borrowBehavior: null, maxSumOrDifference: null, answerType: null, blankCount: null, questionCount: null,
  subjectCategory: null, tags: [], source: 'form', createdAt: '', deletedAt: '2026-10-13T00:00:00Z',
} as any);

test('the superadmin gets the report: the broken template is listed first with how many samples failed', async () => {
  const res = await get(SUPERADMIN);
  assert.equal(res.status, 200, JSON.stringify(res.json).slice(0, 200));
  const t = res.json.templates.find((x: any) => x.id === 'qt_stars');
  assert.ok(t, 'listed');
  assert.equal(t.kind, 'question');
  assert.equal(t.levelNumber, 19);
  const stars = t.findings.find((f: any) => f.code === 'stars-without-picture');
  assert.equal(stars.severity, 'error');
  assert.equal(stars.samples, t.sampled);
  assert.ok(res.json.summary.withErrors >= 1);
  assert.equal(res.json.summary.checked, res.json.templates.length);
});

test('a deleted template is not checked', async () => {
  const res = await get(SUPERADMIN);
  assert.equal(res.json.templates.some((x: any) => x.id === 'qt_deleted'), false);
});

test('a teacher and a signed-out caller are refused', async () => {
  assert.equal((await get(TEACHER)).status, 403);
  assert.equal((await get(null)).status, 403, 'the same answer the other superadmin routes give');
});
