import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { registerSvgLibraryRoutes } from '../src/routes/svgLibrary';

test('drawings are served by id, and nothing outside the manifest is reachable', async () => {
  const app = express();
  registerSvgLibraryRoutes(app);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/svg-library`;
  try {
    const ok = await fetch(`${base}/school/slate.svg`);
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get('content-type') ?? '', /^image\/svg\+xml/);
    assert.match(ok.headers.get('content-security-policy') ?? '', /sandbox/);
    assert.match(await ok.text(), /^<svg[\s>]/);
    for (const bad of [
      'fruits/dragonfruit.svg', 'dinosaurs/rex.svg', 'school/slate', 'school/slate.png', 'School/slate.svg',
      '..%2F..%2Fpackage.json/x.svg', 'fruits/..%2F..%2F..%2Fpackage.json', 'fruits/%2E%2E%2Fanimals%2Fbee.svg', 'manifest.json/x.svg',
    ]) {
      const r = await fetch(`${base}/${bad}`);
      assert.equal(r.status, 404, bad);
    }
  } finally {
    server.close();
  }
});
