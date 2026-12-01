/**
 * Issue #754 load-check helper.
 *
 * Run once with a teacher token and again with a state-admin token. This
 * intentionally streams/discards response bytes: it measures the real large
 * payload without retaining 30 full rosters in memory.
 *
 * BASE_URL=http://localhost:3001 AUTH_TOKEN=... ROLE_LABEL=teacher npm run benchmark:roster --workspace @fln/backend
 */
import http from 'node:http';
import https from 'node:https';
import { performance } from 'node:perf_hooks';

const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:3001';
const token = process.env.AUTH_TOKEN;
const roleLabel = process.env.ROLE_LABEL || 'configured role';
const maxMedianMs = Number(process.env.MAX_MEDIAN_MS || 1000);

if (!Number.isFinite(maxMedianMs) || maxMedianMs <= 0) {
  console.error('MAX_MEDIAN_MS must be a positive number.');
  process.exit(1);
}

if (!token) {
  console.error('Set AUTH_TOKEN to a valid access token for the role being tested.');
  process.exit(1);
}

const target = new URL('/api/students?all=1', baseUrl);
const request = () => new Promise((resolve, reject) => {
  const started = performance.now();
  const client = target.protocol === 'https:' ? https : http;
  const req = client.get(target, {
    headers: {
      Authorization: 'Bearer ' + token,
      'Accept-Encoding': 'gzip',
    },
  }, response => {
    let bytes = 0;
    response.on('data', chunk => { bytes += chunk.length; });
    response.on('end', () => resolve({
      status: response.statusCode || 0,
      encoding: String(response.headers['content-encoding'] || 'identity'),
      bytes,
      elapsedMs: performance.now() - started,
    }));
    response.on('error', reject);
  });
  req.setTimeout(30_000, () => req.destroy(new Error('Student roster request timed out after 30 seconds.')));
  req.on('error', reject);
});

const percentile = (values, p) => values[Math.min(values.length - 1, Math.ceil(values.length * p) - 1)];
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

for (const concurrency of [10, 30]) {
  const results = await Promise.all(Array.from({ length: concurrency }, request));
  const durations = results.map(result => result.elapsedMs).sort((a, b) => a - b);
  const statuses = [...new Set(results.map(result => result.status))];
  const encodings = [...new Set(results.map(result => result.encoding))];
  const medianBytes = median(results.map(result => result.bytes));
  const medianElapsedMs = median(durations);
  const allSuccessful = results.every(result => result.status === 200);
  const allCompressed = results.every(result => result.encoding === 'gzip');
  console.log(JSON.stringify({
    role: roleLabel,
    concurrency,
    statuses,
    encodings,
    medianMs: Math.round(medianElapsedMs),
    medianUnderTarget: medianElapsedMs < maxMedianMs,
    allResponsesGzipped: allCompressed,
    p95Ms: Math.round(percentile(durations, 0.95)),
    medianResponseBytes: Math.round(medianBytes),
  }));
  if (!allSuccessful) process.exitCode = 1;
  if (!allCompressed) process.exitCode = 1;
  if (medianElapsedMs >= maxMedianMs) {
    console.error(`FAIL: ${roleLabel} median at concurrency ${concurrency} was ${Math.round(medianElapsedMs)} ms; target is under ${maxMedianMs} ms.`);
    process.exitCode = 1;
  }
}
