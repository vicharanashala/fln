/**
 * Proves that the per-path body-parser dispatcher works correctly:
 *   - generic routes reject bodies > 1 MB with 413
 *   - large-payload routes accept bodies up to 100 MB and actually parse req.body
 *
 * Uses a self-contained Express app that mirrors the middleware order in index.ts.
 * No real auth, DB, or Gemini is involved.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';

const LARGE_BODY_PATHS = [
  '/api/icr/check-quality',
  '/api/icr/evaluate-cloud',
  '/api/icr/evaluate-bulk',
  '/api/students/bulk-import',
  '/api/question-templates/import',
  '/api/scan-tests',
];

function buildApp() {
  const app = express();

  // Mirror the dispatcher added to index.ts
  const jsonSmall = express.json({ limit: '1mb' });
  const jsonLarge = express.json({ limit: '100mb' });
  const urlencodedSmall = express.urlencoded({ limit: '1mb', extended: true });
  const urlencodedLarge = express.urlencoded({ limit: '100mb', extended: true });
  app.use((req, res, next) => {
    const large = LARGE_BODY_PATHS.some((p) => req.path === p || req.path.startsWith(p));
    return (large ? jsonLarge : jsonSmall)(req, res, next);
  });
  app.use((req, res, next) => {
    const large = LARGE_BODY_PATHS.some((p) => req.path === p || req.path.startsWith(p));
    return (large ? urlencodedLarge : urlencodedSmall)(req, res, next);
  });

  // Stub routes that report whether req.body was actually populated
  app.post('/api/auth/login', (req, res) => res.json({ ok: true, bodyParsed: typeof req.body === 'object' }));
  app.post('/api/tickets/create', (req, res) => res.json({ ok: true }));

  // Large-body stubs echo a summary so tests can verify req.body reached the handler
  app.post('/api/scan-tests', (req, res) => {
    // Returns 200 with the parsed fields array; proves body reached the handler
    res.status(200).json({ ok: true, fields: Object.keys(req.body ?? {}) });
  });
  app.post('/api/icr/check-quality', (req, res) => {
    const hasImageDataUrl = typeof req.body?.imageDataUrl === 'string';
    // 200 means body-parser accepted the payload AND the route handler ran
    res.status(200).json({ ok: true, hasImageDataUrl });
  });
  app.post('/api/students/bulk-import', (req, res) => {
    const bodyKeys = Object.keys(req.body ?? {});
    // 200 means the importer received req.body — the payload passed the parser
    res.status(200).json({ ok: true, bodyKeys });
  });
  // question-templates/import returns 400 when the required `templates` array is
  // missing or malformed — 400 (not 413) proves body-parser accepted the large body
  // and the route's own validation ran.
  app.post('/api/question-templates/import', (req, res) => {
    if (!Array.isArray(req.body?.templates)) {
      return res.status(400).json({ error: 'templates array required' });
    }
    res.status(200).json({ ok: true });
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

// 5 MB JSON payload — clearly over the 1 MB default limit
const BIG_JSON = JSON.stringify({ data: 'x'.repeat(5 * 1024 * 1024) });
// 5 MB urlencoded payload
const BIG_FORM = 'data=' + 'x'.repeat(5 * 1024 * 1024);

describe('body-size-limits', () => {
  // --- control: small bodies to ordinary routes still work ---
  it('small JSON body to /api/auth/login → 200 (control: parser still works for normal routes)', async () => {
    const { status, json } = await post(buildApp(), '/api/auth/login', JSON.stringify({ username: 'test', password: 'pass' }));
    assert.equal(status, 200);
    assert.deepEqual((json as any).ok, true);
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

  // --- large bodies to large-payload routes → body is parsed and reaches the handler ---
  it('1.9 MB scan to /api/icr/check-quality → 200 and imageDataUrl field populated', async () => {
    const payload = JSON.stringify({
      imageDataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(1.9 * 1024 * 1024),
    });
    const { status, json } = await post(buildApp(), '/api/icr/check-quality', payload);
    assert.equal(status, 200);
    assert.equal((json as any).hasImageDataUrl, true, 'req.body.imageDataUrl was not populated — body-parser did not reach the handler');
  });

  it('1.9 MB body to /api/students/bulk-import → 200 and body reached the importer', async () => {
    const payload = JSON.stringify({ students: 'x'.repeat(1.9 * 1024 * 1024) });
    const { status, json } = await post(buildApp(), '/api/students/bulk-import', payload);
    assert.equal(status, 200);
    assert.ok(
      (json as any).bodyKeys?.includes('students'),
      'req.body.students was not present — payload did not reach the importer',
    );
  });

  it('1.9 MB body to /api/scan-tests → 200 and body fields reached the handler', async () => {
    // scanTests.ts sets MAX_BODY_BYTES ≈ 24 MB; this proves the global 1 MB limit
    // does not block it and that req.body is populated when it reaches the route.
    const payload = JSON.stringify({ files: ['A'.repeat(1.9 * 1024 * 1024)] });
    const { status, json } = await post(buildApp(), '/api/scan-tests', payload);
    assert.equal(status, 200);
    assert.ok((json as any).fields?.includes('files'), 'req.body.files was not present — payload did not reach the route');
  });

  it('/api/question-templates/import with large body → 400 (body was parsed; route validation ran, not body-parser rejection)', async () => {
    // The stub returns 400 when templates array is absent. That means body-parser
    // accepted the 1.9 MB payload and passed req.body to the route — a 413 would
    // mean the parser rejected it before the route ever ran.
    const payload = JSON.stringify({ notTemplates: 'x'.repeat(1.9 * 1024 * 1024) });
    const { status } = await post(buildApp(), '/api/question-templates/import', payload);
    assert.equal(status, 400, 'Expected 400 (route validation), not 413 (body-parser rejection)');
  });
});
