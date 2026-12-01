/**
 * Issue #754 production-shaped roster benchmark.
 *
 * Preferred: run all four acceptance scenarios in one invocation:
 *   TEACHER_AUTH_TOKEN=... STATE_ADMIN_AUTH_TOKEN=... \
 *   BASE_URL=https://your-test-host npm run benchmark:roster --workspace @fln/backend
 *
 * Legacy single-role invocation is also supported:
 *   AUTH_TOKEN=... ROLE_LABEL=teacher npm run benchmark:roster --workspace @fln/backend
 *
 * Tokens are read only from environment variables and are never printed.
 * Each run streams/discards the response body, so the benchmark measures the
 * complete response without retaining 30 full rosters in memory.
 */
import http from 'node:http';
import https from 'node:https';
import { performance } from 'node:perf_hooks';

const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:3001';
const maxMedianMs = Number(process.env.MAX_MEDIAN_MS || 1000);
const timeoutMs = Number(process.env.REQUEST_TIMEOUT_MS || 30_000);

if (!Number.isFinite(maxMedianMs) || maxMedianMs <= 0) {
  console.error('MAX_MEDIAN_MS must be a positive number.');
  process.exit(1);
}
if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
  console.error('REQUEST_TIMEOUT_MS must be a positive number.');
  process.exit(1);
}

const target = new URL('/api/students?all=1', baseUrl);
const percentile = (values, p) =>
  values[Math.min(values.length - 1, Math.ceil(values.length * p) - 1)];
const median = values => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};

const request = token => new Promise(resolve => {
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
      encoding: String(response.headers['content-encoding'] || 'identity').toLowerCase(),
      bytes,
      elapsedMs: performance.now() - started,
    }));
    response.on('error', error => resolve({
      status: response.statusCode || 0,
      encoding: String(response.headers['content-encoding'] || 'identity').toLowerCase(),
      bytes,
      elapsedMs: performance.now() - started,
      error: error.message,
    }));
  });
  req.setTimeout(timeoutMs, () => req.destroy(new Error(
    `Student roster request timed out after ${timeoutMs} ms.`
  )));
  req.on('error', error => resolve({
    status: 0,
    encoding: 'identity',
    bytes: 0,
    elapsedMs: performance.now() - started,
    error: error.message,
  }));
});

async function benchmarkScenario(role, token, concurrency) {
  const results = await Promise.all(
    Array.from({ length: concurrency }, () => request(token))
  );
  const durations = results.map(result => result.elapsedMs).sort((a, b) => a - b);
  const medianElapsedMs = median(durations);
  const allSuccessful = results.every(result => result.status === 200);
  const allCompressed = results.every(result => result.encoding === 'gzip');
  const medianUnderTarget = medianElapsedMs !== null && medianElapsedMs < maxMedianMs;
  const report = {
    role,
    concurrency,
    requests: results.length,
    successfulRequests: results.filter(result => result.status === 200).length,
    failedRequests: results.filter(result => result.status !== 200).length,
    statuses: [...new Set(results.map(result => result.status))].sort(),
    encodings: [...new Set(results.map(result => result.encoding))],
    medianMs: medianElapsedMs === null ? null : Math.round(medianElapsedMs),
    medianUnderTarget,
    allResponsesGzipped: allCompressed,
    p95Ms: durations.length ? Math.round(percentile(durations, 0.95)) : null,
    medianResponseBytes: Math.round(median(results.map(result => result.bytes)) || 0),
    errors: results.filter(result => result.error).map(result => result.error).slice(0, 3),
  };
  console.log(JSON.stringify(report));
  return allSuccessful && allCompressed && medianUnderTarget;
}

const teacherToken = process.env.TEACHER_AUTH_TOKEN;
const stateAdminToken = process.env.STATE_ADMIN_AUTH_TOKEN;
const roleRuns = [];

if (teacherToken || stateAdminToken) {
  if (!teacherToken || !stateAdminToken) {
    console.error('For the full acceptance run, set both TEACHER_AUTH_TOKEN and STATE_ADMIN_AUTH_TOKEN.');
    process.exitCode = 1;
  }
  if (teacherToken) roleRuns.push({ role: 'teacher', token: teacherToken });
  if (stateAdminToken) roleRuns.push({ role: 'state-admin', token: stateAdminToken });
} else if (process.env.AUTH_TOKEN) {
  roleRuns.push({
    role: process.env.ROLE_LABEL || 'configured-role',
    token: process.env.AUTH_TOKEN,
  });
} else {
  console.error('Set TEACHER_AUTH_TOKEN and STATE_ADMIN_AUTH_TOKEN (or AUTH_TOKEN for a single-role run).');
  process.exit(1);
}

let allScenariosPassed = true;
for (const { role, token } of roleRuns) {
  for (const concurrency of [10, 30]) {
    const passed = await benchmarkScenario(role, token, concurrency);
    if (!passed) allScenariosPassed = false;
  }
}

if (!allScenariosPassed) {
  console.error(
    `FAIL: every scenario must return HTTP 200, use GZIP for every response, ` +
    `and have median latency below ${maxMedianMs} ms.`
  );
  process.exitCode = 1;
} else {
  console.log('PASS: all executed roster benchmark scenarios meet the configured acceptance criteria.');
}
