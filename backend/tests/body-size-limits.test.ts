/**
 * Proves that the per-path body-parser dispatcher (src/bodyLimits.ts) works:
 *   - generic routes reject bodies > 1 MB with 413
 *   - large-payload routes accept bodies up to their configured limit and
 *     actually populate req.body before the route handler runs
 *
 * Uses a self-contained Express app that calls the REAL applyBodyParsers() from
 * src/bodyLimits.ts so the test exercises the same code that index.ts uses.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { applyBodyParsers, BODY_LIMIT_MAP } from '../src/bodyLimits.js';

function buildApp() {
  const app = express();

  // The real dispatcher — same function that index.ts calls
  applyBodyParsers(app);

  // Stub routes that report whether req.body reached the handler
  app.post('/api/auth/login', (req, res) =>
    res.json({ ok: true, bodyParsed: typeof req.body === 'object' }));
  app.post('/api/tickets/create', (_req, res) => res.json({ ok: true }));

  app.post('/api/icr/check-quality', (req, res) =>
    res.status(200).json({ ok: true, hasImageDataUrl: typeof req.body?.imageDataUrl === 'string' }));

  app.post('/api/students/bulk-import', (req, res) =>
    res.status(200).json({ ok: true, bodyKeys: Object.keys(req.body ?? {}) }));

  app.post('/api/scan-tests', (req, res) =>
    res.status(200).json({ ok: true, fields: Object.keys(req.body ?? {}) }));

  app.post('/api/diagnostic-papers', (req, res) =>
    res.status(200).json({ ok: true, fields: Object.keys(req.body ?? {}) }));

  // Returns 400 when `templates` array is absent — 400 means body-parser accepted
  // the payload and route validation ran; 413 would mean the parser rejected it.
  app.post('/api/question-templates/import', (req, res) => {
    if (!Array.isArray(req.body?.templates)) {
      return res.status(400).json({ error: 'templates array required' });
    }
    return res.status(200).json({ ok: true });
  });

  return app;
}

function post(
  app: express.Express,
  path: string,
  body: string,
  contentType = 'application/json',
): Promise<{ status: number; json: unknown }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: addr.port,
          path,
          method: 'POST',
          headers: { 'Content-Type': contentType, 'Content-Length': Buffer.byteLength(body) },
        },
        (res) => {
          let data = '';
          res.on('data', (c) => { data += c; });
          res.on('end', () => {
            server.close();
            let json: unknown;
            try { json = JSON.parse(data); } catch { json = data; }
            resolve({ status: res.statusCode!, json });
          });
        },
      );
      req.on('error', (e) => { server.close(); reject(e); });
      req.write(body);
      req.end();
    });
  });
}

// 5 MB JSON payload — clearly over the 1 MB default
const BIG_JSON = JSON.stringify({ data: 'x'.repeat(5 * 1024 * 1024) });
const BIG_FORM = 'data=' + 'x'.repeat(5 * 1024 * 1024);

describe('body-size-limits', () => {
  // --- control: small bodies to ordinary routes still work ---
  it('small JSON body to /api/auth/login → 200 (control)', async () => {
    const { status, json } = await post(
      buildApp(), '/api/auth/login',
      JSON.stringify({ username: 'test', password: 'pass' }),
    );
    assert.equal(status, 200);
    assert.equal((json as any).ok, true);
  });

  // --- large bodies to ordinary routes → 413 ---
  it('5 MB JSON body to /api/auth/login → 413', async () => {
    const { status } = await post(buildApp(), '/api/auth/login', BIG_JSON);
    assert.equal(status, 413);
  });

  it('5 MB JSON body to /api/tickets/create → 413', async () => {
    const { status } = await post(buildApp(), '/api/tickets/create', BIG_JSON);
    assert.equal(status, 413);
  });

  it('5 MB urlencoded form body to /api/auth/login → 413', async () => {
    const { status } = await post(buildApp(), '/api/auth/login', BIG_FORM, 'application/x-www-form-urlencoded');
    assert.equal(status, 413);
  });

  // --- large bodies to configured routes → body reaches the handler ---
  it('1.9 MB scan to /api/icr/check-quality → 200 and imageDataUrl populated', async () => {
    const payload = JSON.stringify({
      imageDataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(1.9 * 1024 * 1024),
    });
    const { status, json } = await post(buildApp(), '/api/icr/check-quality', payload);
    assert.equal(status, 200);
    assert.equal((json as any).hasImageDataUrl, true,
      'req.body.imageDataUrl was not populated — body-parser did not reach the handler');
  });

  it('1.9 MB body to /api/students/bulk-import → 200 and body reached the importer', async () => {
    const payload = JSON.stringify({ students: 'x'.repeat(1.9 * 1024 * 1024) });
    const { status, json } = await post(buildApp(), '/api/students/bulk-import', payload);
    assert.equal(status, 200);
    assert.ok((json as any).bodyKeys?.includes('students'),
      'req.body.students was not present — payload did not reach the importer');
  });

  it('1.9 MB body to /api/scan-tests → 200 and body fields reached the handler', async () => {
    // scanTests.ts caps at MAX_BODY_BYTES (about 24.1 MiB); BODY_LIMIT_MAP sets 25mb here
    const payload = JSON.stringify({ files: ['A'.repeat(1.9 * 1024 * 1024)] });
    const { status, json } = await post(buildApp(), '/api/scan-tests', payload);
    assert.equal(status, 200);
    assert.ok((json as any).fields?.includes('files'),
      'req.body.files was not present — payload did not reach the route');
  });

  it('/api/question-templates/import with large body → 400 (body was parsed; route validation ran)', async () => {
    // 400 = stub route validation; 413 would mean body-parser rejected before route ran
    const payload = JSON.stringify({ notTemplates: 'x'.repeat(1.9 * 1024 * 1024) });
    const { status } = await post(buildApp(), '/api/question-templates/import', payload);
    assert.equal(status, 400, 'Expected 400 (route validation), not 413 (body-parser rejection)');
  });

  // --- the parser must not refuse a body that the route itself would accept ---
  it('paper just under the 2,000,000 byte route cap reaches /api/diagnostic-papers', async () => {
    const payload = JSON.stringify({ questions: 'x'.repeat(1_999_000) });
    const { status } = await post(buildApp(), '/api/diagnostic-papers', payload);
    assert.equal(status, 200);
  });

  it('largest scan test upload (18 MiB of files as base64) reaches /api/scan-tests', async () => {
    // Same formula as MAX_BODY_BYTES in src/routes/scanTests.ts
    const routeCap = Math.ceil((18 * 1024 * 1024 * 4) / 3) + 100_000;
    const wrapper = JSON.stringify({ files: '' }).length;
    const payload = JSON.stringify({ files: 'A'.repeat(routeCap - wrapper) });
    assert.equal(Buffer.byteLength(payload), routeCap);
    const { status } = await post(buildApp(), '/api/scan-tests', payload);
    assert.equal(status, 200);
  });

  // --- BODY_LIMIT_MAP coverage: every configured path resolves to its own limit ---
  it('BODY_LIMIT_MAP contains all expected paths with correct limits', () => {
    assert.equal(BODY_LIMIT_MAP['/api/icr/check-quality'], '100mb');
    assert.equal(BODY_LIMIT_MAP['/api/icr/evaluate-cloud'], '100mb');
    assert.equal(BODY_LIMIT_MAP['/api/icr/evaluate-bulk'], '100mb');
    assert.equal(BODY_LIMIT_MAP['/api/students/bulk-import'], '100mb');
    assert.equal(BODY_LIMIT_MAP['/api/question-templates/import'], '100mb');
    assert.equal(BODY_LIMIT_MAP['/api/scan-tests'], '25mb');
    assert.equal(BODY_LIMIT_MAP['/api/diagnostic-papers'], '3mb');
  });
});
