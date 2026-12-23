// Run: npm run test:vision-model
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { callVisionModel, visionProvider, visionModelName, visionModelCandidates, visionLabel, visionEnvKey } from './visionModel';

const realFetch = globalThis.fetch;
const saved = { ...process.env };
afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = { ...saved };
});

type Call = { url: string; init: any };
function mockFetch(status: number, body: unknown): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: any, init: any) => {
    calls.push({ url: String(url), init });
    return { ok: status >= 200 && status < 300, status, json: async () => body } as any;
  }) as any;
  return calls;
}

test('defaults to Ollama and keeps the Ollama request unchanged', async () => {
  delete process.env.VISION_PROVIDER;
  delete process.env.OLLAMA_API_URL;
  delete process.env.OLLAMA_MODEL;
  assert.equal(visionProvider(), 'ollama');
  assert.equal(visionModelName(), 'gemma4:cloud');
  const calls = mockFetch(200, { message: { content: '{"row_1":{"answer":"3"}}' } });

  const r = await callVisionModel({ prompt: 'read', imagesBase64: ['AAA', 'BBB'], apiKey: 'k1' });

  assert.equal(r.ok, true);
  assert.equal(r.text, '{"row_1":{"answer":"3"}}');
  assert.equal(calls[0].url, 'https://ollama.com/api/chat');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer k1');
  const body = JSON.parse(calls[0].init.body);
  assert.deepEqual(body.messages, [{ role: 'user', content: 'read', images: ['AAA', 'BBB'] }]);
  assert.equal(body.format, 'json');
  assert.equal(body.stream, false);
});

test('Ollama failure surfaces the upstream message', async () => {
  delete process.env.VISION_PROVIDER;
  mockFetch(402, { error: 'Add usage credits' });
  const r = await callVisionModel({ prompt: 'p', imagesBase64: ['A'], apiKey: 'k' });
  assert.equal(r.ok, false);
  assert.equal(r.status, 402);
  assert.equal(r.error, 'Add usage credits');
});

test('VISION_PROVIDER=google selects Gemma on the Gemini API and reads GEMINI_API_KEY', () => {
  process.env.VISION_PROVIDER = 'google';
  process.env.GEMINI_API_KEY = 'g-key';
  delete process.env.GEMMA_MODEL;
  assert.equal(visionProvider(), 'google');
  assert.equal(visionModelName(), 'gemma-4-31b-it');
  assert.equal(visionLabel(), 'Google Gemini API');
  assert.equal(visionEnvKey(), 'g-key');
  delete process.env.GEMINI_API_KEY;
  assert.equal(visionEnvKey(), undefined);
});

test('Google request: model URL, key header, text then inline images', async () => {
  process.env.VISION_PROVIDER = 'google';
  process.env.GEMMA_MODEL = 'gemma-4-26b-a4b-it';
  const calls = mockFetch(200, { candidates: [{ content: { parts: [{ text: '{"row_1":{"answer":"7"}}' }] } }] });

  const r = await callVisionModel({ prompt: 'read the sheet', imagesBase64: ['PAGE1', 'PAGE2'], mimeType: 'image/png', apiKey: 'g-key' });

  assert.equal(calls[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/gemma-4-26b-a4b-it:generateContent');
  assert.equal(calls[0].init.headers['x-goog-api-key'], 'g-key');
  const body = JSON.parse(calls[0].init.body);
  assert.deepEqual(body.contents[0].parts, [
    { text: 'read the sheet' },
    { inline_data: { mime_type: 'image/png', data: 'PAGE1' } },
    { inline_data: { mime_type: 'image/png', data: 'PAGE2' } },
  ]);
  assert.equal(body.generationConfig.temperature, 0);
  assert.equal(r.ok, true);
  assert.equal(r.text, '{"row_1":{"answer":"7"}}');
});

test('Google response: thought parts are skipped and answer parts are joined', async () => {
  process.env.VISION_PROVIDER = 'google';
  mockFetch(200, { candidates: [{ content: { parts: [{ text: 'thinking...', thought: true }, { text: '{"a":' }, { text: '1}' }] } }] });
  const r = await callVisionModel({ prompt: 'p', imagesBase64: ['A'], apiKey: 'k' });
  assert.equal(r.text, '{"a":1}');
});

test('Google errors: API error message and blocked prompts', async () => {
  process.env.VISION_PROVIDER = 'google';
  mockFetch(400, { error: { message: 'API key not valid' } });
  const bad = await callVisionModel({ prompt: 'p', imagesBase64: ['A'], apiKey: 'k' });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'API key not valid');

  mockFetch(200, { promptFeedback: { blockReason: 'SAFETY' } });
  const blocked = await callVisionModel({ prompt: 'p', imagesBase64: ['A'], apiKey: 'k' });
  assert.equal(blocked.ok, false);
  assert.match(String(blocked.error), /blocked: SAFETY/);
});

test('Google: a temporary "high demand" error is retried and then succeeds', async () => {
  process.env.VISION_PROVIDER = 'google';
  process.env.VISION_RETRY_DELAY_MS = '1';
  let n = 0;
  globalThis.fetch = (async () => {
    n += 1;
    return n < 3
      ? ({ ok: false, status: 503, json: async () => ({ error: { message: 'This model is currently experiencing high demand.' } }) } as any)
      : ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"ok":1}' }] } }] }) } as any);
  }) as any;

  const r = await callVisionModel({ prompt: 'p', imagesBase64: ['A'], apiKey: 'k' });

  assert.equal(n, 3, 'two retries, then success');
  assert.equal(r.ok, true);
  assert.equal(r.text, '{"ok":1}');
});

test('Google: gives up after 3 attempts and reports Google\'s message', async () => {
  process.env.VISION_PROVIDER = 'google';
  process.env.VISION_RETRY_DELAY_MS = '1';
  let n = 0;
  globalThis.fetch = (async () => {
    n += 1;
    return { ok: false, status: 503, json: async () => ({ error: { message: 'high demand' } }) } as any;
  }) as any;

  const r = await callVisionModel({ prompt: 'p', imagesBase64: ['A'], apiKey: 'k' });

  assert.equal(n, 3);
  assert.equal(r.ok, false);
  assert.equal(r.error, 'high demand');
});

test('Google: a permanent error (bad key) is not retried', async () => {
  process.env.VISION_PROVIDER = 'google';
  process.env.VISION_RETRY_DELAY_MS = '1';
  let n = 0;
  globalThis.fetch = (async () => {
    n += 1;
    return { ok: false, status: 400, json: async () => ({ error: { message: 'API key not valid' } }) } as any;
  }) as any;

  const r = await callVisionModel({ prompt: 'p', imagesBase64: ['A'], apiKey: 'k' });

  assert.equal(n, 1, 'no retry for a 400');
  assert.equal(r.error, 'API key not valid');
});

test('Google: a call that never answers is cut off with a clear message', async () => {
  process.env.VISION_PROVIDER = 'google';
  process.env.VISION_TIMEOUT_MS = '40';
  // Like a real fetch: stays pending until its abort signal fires.
  globalThis.fetch = ((_url: any, init: any) => new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason));
  })) as any;

  // AbortSignal.timeout does not keep Node alive by itself (the real server is
  // kept alive by its HTTP listener), so hold the test process open while waiting.
  const keepAlive = setTimeout(() => {}, 5000);
  const t0 = Date.now();
  const r = await callVisionModel({ prompt: 'p', imagesBase64: ['A'], apiKey: 'k' });
  clearTimeout(keepAlive);

  assert.equal(r.ok, false);
  assert.equal(r.status, 504);
  assert.match(String(r.error), /took too long/);
  assert.ok(Date.now() - t0 < 2000, 'returns promptly, not after the proxy gives up');
});

test('Google: retries stop when the time budget is used up', async () => {
  process.env.VISION_PROVIDER = 'google';
  process.env.VISION_TIMEOUT_MS = '30';
  process.env.VISION_RETRY_DELAY_MS = '1000'; // longer than the whole budget
  let n = 0;
  globalThis.fetch = (async () => {
    n += 1;
    return { ok: false, status: 503, json: async () => ({ error: { message: 'high demand' } }) } as any;
  }) as any;

  const r = await callVisionModel({ prompt: 'p', imagesBase64: ['A'], apiKey: 'k' });

  assert.equal(n, 1, 'no second attempt when the wait would exceed the budget');
  assert.equal(r.error, 'high demand');
});

test('Google: retries alternate between the two Gemma 4 models', async () => {
  process.env.VISION_PROVIDER = 'google';
  process.env.VISION_RETRY_DELAY_MS = '1';
  delete process.env.GEMMA_MODEL;
  delete process.env.GEMMA_FALLBACK_MODEL;
  const urls: string[] = [];
  globalThis.fetch = (async (url: any) => {
    urls.push(String(url));
    return urls.length < 3
      ? ({ ok: false, status: 503, json: async () => ({ error: { message: 'high demand' } }) } as any)
      : ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) } as any);
  }) as any;

  const r = await callVisionModel({ prompt: 'p', imagesBase64: ['A'], apiKey: 'k' });

  assert.equal(r.ok, true);
  assert.deepEqual(urls.map(u => u.match(/models\/([^:]+):/)![1]), ['gemma-4-31b-it', 'gemma-4-26b-a4b-it', 'gemma-4-31b-it']);
});

test('model candidates: default pair, custom primary and fallback, and no duplicate', () => {
  process.env.VISION_PROVIDER = 'google';
  delete process.env.GEMMA_MODEL;
  delete process.env.GEMMA_FALLBACK_MODEL;
  assert.deepEqual(visionModelCandidates(), ['gemma-4-31b-it', 'gemma-4-26b-a4b-it']);

  process.env.GEMMA_MODEL = 'gemma-4-26b-a4b-it';
  assert.deepEqual(visionModelCandidates(), ['gemma-4-26b-a4b-it', 'gemma-4-31b-it']);

  process.env.GEMMA_FALLBACK_MODEL = 'gemma-4-26b-a4b-it'; // same as primary: no second model
  assert.deepEqual(visionModelCandidates(), ['gemma-4-26b-a4b-it']);

  process.env.VISION_PROVIDER = 'ollama';
  assert.deepEqual(visionModelCandidates(), [visionModelName()]);
});

test('a scan test can pick Google while the server default is Ollama: Gemma 4 names are used, alternating', async () => {
  process.env.VISION_PROVIDER = 'ollama';
  process.env.VISION_RETRY_DELAY_MS = '1';
  delete process.env.GEMMA_MODEL;
  delete process.env.GEMMA_FALLBACK_MODEL;
  assert.deepEqual(visionModelCandidates('google'), ['gemma-4-31b-it', 'gemma-4-26b-a4b-it']);
  const urls: string[] = [];
  globalThis.fetch = (async (url: any) => {
    urls.push(String(url));
    return urls.length < 2
      ? ({ ok: false, status: 503, json: async () => ({ error: { message: 'high demand' } }) } as any)
      : ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) } as any);
  }) as any;

  const r = await callVisionModel({ prompt: 'p', imagesBase64: ['A'], apiKey: 'k', provider: 'google' });

  assert.equal(r.ok, true);
  assert.deepEqual(urls.map(u => u.match(/models\/([^:]+):/)![1]), ['gemma-4-31b-it', 'gemma-4-26b-a4b-it']);
});
