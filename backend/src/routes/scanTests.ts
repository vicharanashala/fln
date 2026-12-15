import express from 'express';
import { randomUUID } from 'crypto';
import { dbStore } from '../db';
import { analyzeScanQuality } from '../scanQuality';
import { PaperError, answerForKey, questionText } from '../services/diagnosticPaper';
import { answerKind, matchRows, rowResult, scanScores, type ScanRow } from '../services/scanMarking';
import { getCloudKey, runCloudOcrOnImage } from '../services/sheetReader';
import { visionProvider, type VisionProvider } from '../services/visionModel';
import type { ScanTest } from '../types/scanTest';
import { superadminRoute } from './diagnosticPapers';

/** 18 MB of files, as base64. The same limit as a teacher's upload. */
const MAX_UPLOAD_BYTES = 18 * 1024 * 1024;
const MAX_BODY_BYTES = Math.ceil(MAX_UPLOAD_BYTES * 4 / 3) + 100_000;
const MAX_PAGES = 25;
const READ_TIMEOUT_MS = 5 * 60_000;

const PROVIDER = 'ollama-gemma4';

/** Who can run the model. Teachers get the one named by VISION_PROVIDER; a scan test can also try the other. */
const READERS: { id: VisionProvider; label: string; key: string }[] = [
  { id: 'ollama', label: 'Ollama', key: 'OLLAMA_API_KEY' },
  { id: 'google', label: 'Google AI Studio', key: 'GEMINI_API_KEY' },
];

const FILE = /^data:(application\/pdf|image\/jpeg|image\/png|image\/webp);base64,/;

const route = (handler: Parameters<typeof superadminRoute>[0]) =>
  superadminRoute(handler, { subject: 'scan tests', maxBytes: MAX_BODY_BYTES, tooLarge: 'The files are too large. Use at most 18 MB in total.' });

/** The uploaded files, checked. Throws PaperError with every problem. */
function checkFiles(value: unknown): { files: string[]; warnings: string[] } {
  const files = Array.isArray(value) ? value : [];
  if (files.length === 0) throw new PaperError(['Add the scanned pages.']);
  if (files.length > MAX_PAGES) throw new PaperError([`Use at most ${MAX_PAGES} pages.`]);
  const types = files.map(f => (typeof f === 'string' ? FILE.exec(f)?.[1] : undefined));
  const errors = types.flatMap((t, i) => (t ? [] : [`File ${i + 1} cannot be used. Add photos (JPEG, PNG or WebP) or one PDF.`]));
  if (types.includes('application/pdf') && files.length > 1) errors.push('Use either one PDF or photos, not both.');
  if (errors.length) throw new PaperError(errors);
  const warnings: string[] = [];
  if (types[0] !== 'application/pdf') {
    files.forEach((f: string, i) => {
      const quality = analyzeScanQuality(Buffer.from(f.slice(f.indexOf(',') + 1), 'base64'), types[i]);
      if (quality.status === 'reject') errors.push(`Page ${i + 1}: ${quality.reasons.join(' ')} Take a clearer photo.`);
      else if (quality.status === 'warning') warnings.push(`Page ${i + 1}: ${quality.reasons.join(' ')}`);
    });
  }
  if (errors.length) throw new PaperError(errors);
  return { files, warnings };
}

/** The reader's technical errors, with what to do about them. */
function explain(error: string, key: string): string {
  if (/unauthorized|forbidden|api key|401|403/i.test(error)) return `The saved API key was refused. Set a working ${key} in backend/.env and restart the server.`;
  if (/usage credits/i.test(error)) return 'The Ollama account has no credit left. Add credit at ollama.com, or choose another reader.';
  if (/high demand|overloaded|unavailable|503/i.test(error)) return 'Google’s free service is too busy right now. Your pages are still here: try again in a few minutes.';
  if (/quota|rate limit|resource.?exhausted|429/i.test(error)) return `The free limit was reached. Wait a minute and try again, or use fewer pages. (${error.slice(0, 200)})`;
  if (/pymupdf|rasteriz/i.test(error)) return 'This server cannot read PDFs yet. Upload photos of the pages instead.';
  if (/abort|timeout/i.test(error)) return 'Gemma took longer than 5 minutes. Try again, or try with fewer pages.';
  return `The sheet could not be read: ${error}`;
}

/** A test as the screen shows it: results are worked out here, never stored. */
function forScreen(t: ScanTest) {
  const byItem = new Map(t.rows.map(r => [r.itemId, r]));
  return {
    id: t.id, paperId: t.paperId, paperName: t.paperName, model: t.model, pageCount: t.pageCount,
    processingTimeMs: t.processingTimeMs, warnings: t.warnings, createdAt: t.createdAt,
    scores: scanScores(t.items, t.rows),
    rows: t.items.map((item, i) => {
      const row = byItem.get(item.id)!;
      return {
        ...row, number: i + 1, levelNumber: item.levelNumber, levelName: item.levelName, kind: answerKind(item),
        question: questionText(item), answer: answerForKey(item), result: rowResult(item, row), autoResult: rowResult(item, { ...row, manualResult: null }),
      };
    }),
  };
}

/** Only the fields a person may change. The reading itself is never one of them. */
function applyChecks(rows: ScanRow[], changes: unknown): ScanRow[] {
  const byId = new Map((Array.isArray(changes) ? changes : []).map((c: any) => [c?.itemId, c]));
  return rows.map(row => {
    const c = byId.get(row.itemId);
    if (!c) return row;
    const checked = c.checked === 'right' || c.checked === 'misread' ? c.checked : null;
    return {
      ...row,
      checked,
      written: checked === 'misread' ? String(c.written ?? '').slice(0, 300) : null,
      manualResult: c.manualResult === 'correct' || c.manualResult === 'wrong' ? c.manualResult : null,
    };
  });
}

export function registerScanTestRoutes(app: express.Express) {
  app.get('/api/scan-tests', route(async (_req, res) => {
    res.json((await dbStore.getScanTests()).map(t => ({
      id: t.id, paperName: t.paperName, model: t.model, pageCount: t.pageCount, createdAt: t.createdAt, scores: scanScores(t.items, t.rows),
    })));
  }));

  /** Which readers have a key on this server. */
  app.get('/api/scan-tests/readers', route(async (_req, res) => {
    res.json(await Promise.all(READERS.map(async r => ({ id: r.id, label: r.label, ready: Boolean(await getCloudKey(PROVIDER, r.id)), usedByTeachers: r.id === visionProvider() }))));
  }));

  /** Read a filled-in paper and save the result. Touches no student data. */
  app.post('/api/scan-tests', route(async (req, res, user) => {
    const paper = await dbStore.getDiagnosticPaperById(String(req.body?.paperId ?? ''));
    if (!paper) return res.status(404).json({ error: 'Choose a saved diagnostic paper.' });
    const { files, warnings } = checkFiles(req.body?.files);
    const reader = READERS.find(r => r.id === (req.body?.reader ?? visionProvider()));
    if (!reader) return res.status(400).json({ error: 'Choose a reader from the list.' });
    const apiKey = await getCloudKey(PROVIDER, reader.id);
    if (!apiKey) return res.status(503).json({ error: `No key is set for this reader. Add ${reader.key} to backend/.env and restart the server.` });

    const isPdf = files[0].startsWith('data:application/pdf');
    const { status, body } = await runCloudOcrOnImage(isPdf ? files[0] : files, PROVIDER, apiKey, paper.items.length, { service: reader.id, signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
    if (status !== 200) return res.status(502).json({ error: explain(String(body?.error ?? `HTTP ${status}`), reader.key) });
    if (!body.structured) return res.status(502).json({ error: `Gemma replied, but not in a form that can be used (${body.structuredError}). Try again.` });

    const { rows, extra } = matchRows(paper.items.length, body.answers, body.extractedQuestions);
    const missing = rows.flatMap((r, i) => (r ? [] : [i + 1]));
    if (missing.length) warnings.push(`Gemma returned nothing for question${missing.length > 1 ? 's' : ''} ${missing.join(', ')}.`);
    if (extra) warnings.push(`Gemma returned ${extra} extra answer${extra > 1 ? 's' : ''} that belong to no question.`);
    for (const [page, problem] of Object.entries(body.pageErrors ?? {})) warnings.push(`${page}: ${problem}`);

    const test: ScanTest = {
      id: `ST-${randomUUID()}`,
      paperId: paper.id,
      paperName: paper.name,
      items: paper.items,
      rows: paper.items.map((item, i) => ({
        itemId: item.id, reading: rows[i]?.reading ?? null, readQuestion: rows[i]?.readQuestion ?? '', checked: null, written: null, manualResult: null,
      })),
      warnings,
      model: reader.id === 'google' ? `${body.model} (Google)` : body.model,
      pageCount: isPdf ? null : files.length,
      processingTimeMs: body.processingTimeMs,
      createdAt: new Date().toISOString(),
      createdByEmail: user.email,
      deletedAt: null,
    };
    await dbStore.addScanTest(test);
    return res.status(201).json(forScreen(test));
  }));

  app.get('/api/scan-tests/:id', route(async (req, res) => {
    const test = await dbStore.getScanTestById(req.params.id);
    if (!test) return res.status(404).json({ error: 'Scan test not found.' });
    return res.json(forScreen(test));
  }));

  /** Record what the person checking decided: `{ rows: [{ itemId, checked, written, manualResult }] }`. */
  app.patch('/api/scan-tests/:id', route(async (req, res) => {
    const test = await dbStore.getScanTestById(req.params.id);
    if (!test) return res.status(404).json({ error: 'Scan test not found.' });
    const rows = applyChecks(test.rows, req.body?.rows);
    await dbStore.updateScanTest(test.id, { rows });
    return res.json(forScreen({ ...test, rows }));
  }));

  app.delete('/api/scan-tests/:id', route(async (req, res) => {
    const test = await dbStore.getScanTestById(req.params.id);
    if (!test) return res.status(404).json({ error: 'Scan test not found.' });
    await dbStore.updateScanTest(test.id, { deletedAt: new Date().toISOString() });
    return res.json({ ok: true });
  }));
}
