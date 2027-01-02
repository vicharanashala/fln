import express from 'express';

// Per-path body-size limits. Each cap is set to the minimum that covers the
// actual payload:
//   - ICR scan/import routes: base64-encoded images/PDFs can reach ~24 MB raw
//   - scan-tests: the route enforces MAX_BODY_BYTES (about 24.1 MiB), so allow 25mb
//   - diagnostic-papers: the route allows 2,000,000 bytes, so allow 3mb
//   - everything else: 1mb default
export const BODY_LIMIT_MAP: Record<string, string> = {
  '/api/icr/check-quality': '100mb',
  '/api/icr/evaluate-cloud': '100mb',
  '/api/icr/evaluate-bulk': '100mb',
  '/api/students/bulk-import': '100mb',
  '/api/question-templates/import': '100mb',
  '/api/scan-tests': '25mb',
  '/api/diagnostic-papers': '3mb',
};

const DEFAULT_LIMIT = '1mb';

function limitFor(path: string): string {
  for (const [p, limit] of Object.entries(BODY_LIMIT_MAP)) {
    if (path === p || path.startsWith(p + '/')) return limit;
  }
  return DEFAULT_LIMIT;
}

// One parser instance per distinct limit — not recreated per request.
const jsonParsers = new Map<string, express.RequestHandler>();
const urlencodedParsers = new Map<string, express.RequestHandler>();

function getJsonParser(limit: string): express.RequestHandler {
  if (!jsonParsers.has(limit)) jsonParsers.set(limit, express.json({ limit }));
  return jsonParsers.get(limit)!;
}

function getUrlencodedParser(limit: string): express.RequestHandler {
  if (!urlencodedParsers.has(limit)) {
    urlencodedParsers.set(limit, express.urlencoded({ limit, extended: true }));
  }
  return urlencodedParsers.get(limit)!;
}

export function applyBodyParsers(app: express.Express): void {
  app.use((req, res, next) => getJsonParser(limitFor(req.path))(req, res, next));
  app.use((req, res, next) => getUrlencodedParser(limitFor(req.path))(req, res, next));
}
