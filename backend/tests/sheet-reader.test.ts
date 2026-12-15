// Pins what teacher scanning sends to the model and what it makes of the reply,
// so sharing the reader cannot change it unnoticed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { PNG } from 'pngjs';

const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fln-sheet-reader-test-'));
fs.mkdirSync(path.join(scratchDir, 'data'), { recursive: true });
process.chdir(scratchDir);
delete process.env.MONGODB_URI;
delete process.env.OLLAMA_MODEL;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'dev-insecure-secret-change-me';
process.env.OLLAMA_API_KEY = 'test-key';

const requests: { headers: http.IncomingHttpHeaders; body: any }[] = [];
let reply: { status: number; body: unknown } = { status: 200, body: {} };
const ollama = http.createServer((req, res) => {
  let raw = '';
  req.on('data', d => { raw += d; });
  req.on('end', () => {
    requests.push({ headers: req.headers, body: JSON.parse(raw) });
    res.writeHead(reply.status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(reply.body));
  });
});
await new Promise<void>(r => ollama.listen(0, '127.0.0.1', () => r()));
process.env.OLLAMA_API_URL = `http://127.0.0.1:${(ollama.address() as AddressInfo).port}/api/chat`;

const { dbStore, UserRole } = await import('../src/db');
const { JWT_SECRET } = await import('../src/auth');
const { registerEvaluationRoutes } = await import('../src/routes/evaluation');
const express = (await import('express')).default;
const jwtLib = (await import('jsonwebtoken')).default;

const png = new PNG({ width: 700, height: 900 });
for (let i = 0; i < png.data.length; i += 4) { const v = ((i * 7919) >>> 3) % 11 === 0 ? 20 + (i % 37) : 200 + (i % 17); png.data[i] = png.data[i + 1] = png.data[i + 2] = v; png.data[i + 3] = 255; }
const image = PNG.sync.write(png).toString('base64');

let base = '';
let server: any;
let email = '';
before(async () => {
  await dbStore.init();
  email = (await dbStore.getUsers()).find(u => u.role === UserRole.TEACHER)!.email;
  const app = express();
  app.use(express.json({ limit: '20mb' }));
  registerEvaluationRoutes(app);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(r => server.once('listening', () => r()));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); ollama.close(); });

const scan = async (extra: Record<string, unknown> = {}) => {
  const res = await fetch(`${base}/api/icr/evaluate-cloud`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtLib.sign({ email }, JWT_SECRET, { expiresIn: '1h' })}` },
    body: JSON.stringify({ provider: 'ollama-gemma4', imageDataUrl: `data:image/png;base64,${image}`, proceedDespiteQualityWarning: true, ...extra }),
  });
  return { status: res.status, body: await res.json() as any };
};
const says = (content: unknown) => { reply = { status: 200, body: { message: { content: typeof content === 'string' ? content : JSON.stringify(content) } } }; };

test('the request to the model: one message, the page as it was uploaded, and the same instructions', async () => {
  says({ row_1: { question: '1. A', answer: '7' } });
  await scan();
  await scan({ expectedCount: 3 });
  const [plain, counted] = requests.slice(-2);
  assert.equal(plain.headers.authorization, 'Bearer test-key');
  assert.equal(plain.body.model, 'gemma4:cloud');
  assert.equal(plain.body.format, 'json');
  assert.equal(plain.body.stream, false);
  assert.deepEqual(plain.body.messages[0].images, [image]);
  const prompt = (r: typeof plain) => createHash('sha256').update(r.body.messages[0].content).digest('hex');
  assert.equal(prompt(plain), '59c8b17b26bf702d8a1805bd50376da2812903f2eb89da7e48f27594e7469f7e');
  assert.equal(prompt(counted), 'a838613b9d34e4001e2998c92365ae6e673d2cca26836b96db952d739103af43');
});

test('the reply: answers and question texts in row order, blanks, errors and a count mismatch', async () => {
  says({ _meta: { page_errors: { page_2: 'Unreadable' } }, row_10: { question: 'J', answer: 'last' }, row_1: { question: 'Q1. A', answer: 7 }, row_2: { question: 'B', answer: null }, row_3: { error: 'x' }, row_4: 'old style', row_5: null });
  const { status, body } = await scan({ expectedCount: 5 });
  assert.equal(status, 200);
  assert.deepEqual(body.answers, ['7', '', 'unclear', 'old style', '', 'last']);
  assert.deepEqual(body.extractedQuestions, ['Q1. A', 'B', '', '', '', 'J']);
  assert.deepEqual(body.pageErrors, { page_2: 'Unreadable' });
  assert.equal(body.countMismatch, true);
  assert.equal(body.model, 'gemma4:cloud');
});

test('a fenced reply is still read, and one that is not JSON is reported', async () => {
  says('```json\n{"row_1":{"question":"A","answer":"5"}}\n```');
  assert.deepEqual((await scan()).body.answers, ['5']);
  says('I cannot read this');
  const { body } = await scan();
  assert.equal(body.structured, false);
  assert.match(body.structuredError, /JSON parse failed/);
});

test('a refusal from the model service is passed on', async () => {
  reply = { status: 401, body: { error: 'Unauthorized' } };
  assert.deepEqual(await scan().then(r => [r.status, r.body.error]), [502, 'Ollama Cloud: Unauthorized']);
});
