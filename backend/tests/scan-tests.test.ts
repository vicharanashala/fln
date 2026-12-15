import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { PNG } from 'pngjs';

const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fln-scan-tests-test-'));
fs.mkdirSync(path.join(scratchDir, 'data'), { recursive: true });
process.chdir(scratchDir);
delete process.env.MONGODB_URI;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'dev-insecure-secret-change-me';

// Stands in for Ollama.
let reply: { status: number; body: unknown } = { status: 200, body: {} };
const sent: any[] = [];
const ollama = http.createServer((req, res) => {
  let raw = '';
  req.on('data', d => { raw += d; });
  req.on('end', () => { sent.push({ ...JSON.parse(raw), url: req.url, googleKey: req.headers['x-goog-api-key'] }); if (busy > 0) { busy--; res.writeHead(503); res.end(JSON.stringify({ error: { message: 'This model is currently experiencing high demand.' } })); return; } res.writeHead(reply.status); res.end(JSON.stringify(reply.body)); });
});
await new Promise<void>(r => ollama.listen(0, '127.0.0.1', () => r()));
process.env.OLLAMA_API_URL = `http://127.0.0.1:${(ollama.address() as AddressInfo).port}`;
process.env.GEMINI_API_URL = `${process.env.OLLAMA_API_URL}/google`;
for (const k of ['GEMINI_API_KEY', 'GOOGLE_AI_API_KEY', 'GEMMA_MODEL', 'OLLAMA_MODEL', 'VISION_PROVIDER']) delete process.env[k];
process.env.VISION_RETRY_DELAY_MS = '5';
let busy = 0;

const { dbStore, UserRole } = await import('../src/db');
const { JWT_SECRET } = await import('../src/auth');
const { registerScanTestRoutes } = await import('../src/routes/scanTests');
const express = (await import('express')).default;
const jwtLib = (await import('jsonwebtoken')).default;

const photo = (seed: number, width = 700) => {
  const png = new PNG({ width, height: 900 });
  for (let i = 0; i < png.data.length; i += 4) { png.data[i] = png.data[i + 1] = png.data[i + 2] = ((i * 7919 + seed) >>> 3) % 11 === 0 ? 20 + (i % 37) : 200 + (i % 17); png.data[i + 3] = 255; }
  return `data:image/png;base64,${PNG.sync.write(png).toString('base64')}`;
};
const pages = [photo(1), photo(2)];
const item = (n: number, answer: string) => ({
  id: `i${n}`, source: 'layout', conceptId: 'S3.13', levelNumber: 30, levelName: 'Writes Numerals', templateId: 't', questionKey: `k${n}`,
  content: { templateId: 't', seed: 's', rows: [{ blocks: [{ type: 'answerBox', span: 12, label: '', boxes: 1 }] }], answers: [answer], values: {}, plainText: `Question ${n}`, answerType: 'number' },
}) as any;

let base = '';
let server: any;
let superadmin = '';
let teacher = '';
const call = async (method: string, url: string, email: string | null, body?: unknown) => {
  const res = await fetch(`${base}/api/scan-tests${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(email ? { Authorization: `Bearer ${jwtLib.sign({ email }, JWT_SECRET, { expiresIn: '1h' })}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() as any };
};
const says = (rows: unknown) => { reply = { status: 200, body: { message: { content: JSON.stringify(rows) } } }; };
const errorOf = (r: { body: any }) => (r.body.errors ?? [r.body.error]).join(' ');

before(async () => {
  await dbStore.init();
  const users = await dbStore.getUsers();
  superadmin = users.find(u => u.role === UserRole.SUPERADMIN)!.email;
  teacher = users.find(u => u.role === UserRole.TEACHER)!.email;
  await dbStore.addDiagnosticPaper({ id: 'DP-1', name: 'Paper', items: [item(1, '7'), item(2, '5'), item(3, '3')], createdBy: 'u', createdByEmail: 'u', createdAt: '1', updatedAt: '1', updatedByEmail: 'u', deletedAt: null });
  const app = express();
  app.use(express.json({ limit: '100mb' }));
  registerScanTestRoutes(app);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(r => server.once('listening', () => r()));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); ollama.close(); });

test('a missing key is explained', async () => {
  const r = await call('POST', '', superadmin, { paperId: 'DP-1', files: pages });
  assert.equal(r.status, 503);
  assert.match(errorOf(r), /OLLAMA_API_KEY/);
  process.env.OLLAMA_API_KEY = 'k';
});

test('every route refuses a teacher and a signed-out caller', async () => {
  for (const email of [teacher, null]) {
    for (const [method, url] of [['GET', ''], ['GET', '/readers'], ['POST', ''], ['GET', '/x'], ['PATCH', '/x'], ['DELETE', '/x']]) {
      assert.equal((await call(method, url, email, method === 'GET' ? undefined : {})).status, 403, `${method} ${url}`);
    }
  }
});

test('unusable uploads are refused before anything is sent to the model', async () => {
  const refuse = async (files: unknown, message: RegExp) => {
    const r = await call('POST', '', superadmin, { paperId: 'DP-1', files });
    assert.equal(r.status, 422);
    assert.match(errorOf(r), message);
  };
  await refuse([], /Add the scanned pages/);
  await refuse(['data:application/msword;base64,AAAA'], /File 1 cannot be used.*JPEG, PNG or WebP/);
  await refuse([pages[0], 'data:application/pdf;base64,AAAA'], /either one PDF or photos/);
  await refuse([pages[0], photo(3, 300)], /Page 2: .*300x900.*clearer photo/);
  await refuse(Array(26).fill(pages[0]), /at most 25 pages/);
  assert.equal((await call('POST', '', superadmin, { paperId: 'nope', files: pages })).status, 404);
  assert.equal((await call('POST', '', superadmin, { paperId: 'DP-1', files: ['x'.repeat(26_000_000)] })).status, 413);
  assert.equal(sent.length, 0);
});

test('problems at the model are explained and save nothing', async () => {
  reply = { status: 401, body: { error: 'Unauthorized' } };
  assert.match(errorOf(await call('POST', '', superadmin, { paperId: 'DP-1', files: pages })), /saved API key was refused.*OLLAMA_API_KEY/);
  reply = { status: 200, body: { message: { content: 'sorry' } } };
  assert.match(errorOf(await call('POST', '', superadmin, { paperId: 'DP-1', files: pages })), /not in a form that can be used/);
  assert.deepEqual((await call('GET', '', superadmin)).body, []);
});

test('Google can be chosen as the reader, once it has a key', async () => {
  const ask = () => call('POST', '', superadmin, { paperId: 'DP-1', files: pages, reader: 'google' });
  assert.match(errorOf(await ask()), /GEMINI_API_KEY/);
  process.env.GEMINI_API_KEY = 'g';
  assert.deepEqual((await call('GET', '/readers', superadmin)).body.map((r: any) => [r.id, r.ready, r.usedByTeachers]), [['ollama', true, true], ['google', true, false]]);
  assert.equal((await call('POST', '', superadmin, { paperId: 'DP-1', files: pages, reader: 'other' })).status, 400);

  reply = { status: 429, body: { error: { message: 'You exceeded your current quota' } } };
  assert.match(errorOf(await ask()), /free limit was reached/);

  busy = 99;
  assert.match(errorOf(await ask()), /too busy right now/);
  busy = 2; // Busy twice, then answers.

  sent.length = 0;
  const rows = { row_1: { question: 'Q1.', answer: '7' }, row_2: { question: 'Q2.', answer: '5' }, row_3: { question: 'Q3.', answer: null } };
  reply = { status: 200, body: { candidates: [{ content: { parts: [{ text: '{"not":"this"}', thought: true }, { text: 'Here it is:\n```json\n' }, { text: `${JSON.stringify(rows)}\n\`\`\`` }] } }] } };
  const made = await ask();
  assert.equal(made.status, 201, errorOf(made));
  assert.deepEqual(made.body.rows.map((r: any) => r.result), ['correct', 'correct', 'blank']);
  assert.equal(made.body.model, 'gemma-4-31b-it (Google)');
  assert.equal(sent[0].url, '/google/v1beta/models/gemma-4-31b-it:generateContent', 'the key is not in the address');
  assert.equal(sent[0].googleKey, 'g');
  const parts = sent[0].contents[0].parts;
  assert.deepEqual(parts.slice(1).map((p: any) => [p.inline_data.mime_type, p.inline_data.data]), pages.map(p => ['image/png', p.split(',')[1]]));
  assert.match(parts[0].text, /EXACTLY 3 questions/);
  assert.equal((await call('DELETE', `/${made.body.id}`, superadmin, {})).status, 200);
});

test('read, check, correct, reopen and delete, without touching student data', async () => {
  const studentData = async () => JSON.stringify([
    await dbStore.getStudents(), await dbStore.getStudentCycleLocks(), (await dbStore.getUsers()).length,
    ((dbStore as any).data.evaluationReports ?? []).length, ((dbStore as any).data.worksheets ?? []).length,
    Object.keys((dbStore as any).data).filter(k => /scan|answer/i.test(k) && k !== 'scanTests').map(k => (dbStore as any).data[k]?.length ?? 0),
  ]);
  const before = await studentData();
  sent.length = 0;
  says({ row_1: { question: 'Q1. Question 1', answer: '1' }, row_2: { question: 'Q3. Question 3', answer: '4' } });
  const made = await call('POST', '', superadmin, { paperId: 'DP-1', files: pages });
  assert.equal(made.status, 201);
  assert.deepEqual(sent[0].messages[0].images, pages.map(p => p.split(',')[1]), 'all pages in one request, in order');
  assert.match(sent[0].messages[0].content, /EXACTLY 3 questions/);
  assert.equal(made.body.model, 'gemma4:cloud');
  assert.equal(made.body.pageCount, 2);
  assert.deepEqual(made.body.rows.map((r: any) => [r.reading, r.answer, r.result]), [['1', '7', 'wrong'], [null, '5', 'blank'], ['4', '3', 'wrong']]);
  assert.ok(made.body.warnings.some((w: string) => /nothing for question 2/.test(w)));

  // The 1 was really a 7; the 4 was written on purpose and read correctly.
  const url = `/${made.body.id}`;
  const checked = await call('PATCH', url, superadmin, { rows: [
    { itemId: 'i1', checked: 'misread', written: '7', reading: 'hacked' }, { itemId: 'i3', checked: 'right' },
  ] });
  assert.deepEqual(checked.body.rows.map((r: any) => [r.reading, r.written, r.result]), [['1', '7', 'correct'], [null, null, 'blank'], ['4', null, 'wrong']]);
  assert.deepEqual(checked.body.scores.reading, { right: 1, checked: 2, unchecked: 1 });

  // Changing the paper does not change the old result.
  await dbStore.updateDiagnosticPaper('DP-1', { items: [item(9, '9')] });
  assert.deepEqual((await call('GET', url, superadmin)).body, checked.body);
  const list = (await call('GET', '', superadmin)).body;
  assert.equal(list.length, 1);
  assert.equal(list[0].scores.marks.correct, 1);
  assert.ok(!JSON.stringify((dbStore as any).data.scanTests).includes('base64'), 'images are not stored');

  assert.equal((await call('DELETE', url, superadmin, {})).status, 200);
  assert.equal((await call('GET', url, superadmin)).status, 404);
  assert.equal(await studentData(), before);
});
