import express from 'express';
import { randomUUID } from 'crypto';
import { dbStore } from '../db';
import { renderAnswerKey, renderDiagnosticPaper } from '../diagnosticPaperPdf';
import { PaperError, checkPaper, drawItems, signItem, summarize } from '../services/diagnosticPaper';
import type { DiagnosticPaper } from '../types/diagnosticPaper';
import { requireSuperadmin } from './superadminGuard';

/** 40 questions are a few hundred KB; anything far beyond this is a mistake or abuse. */
const MAX_BODY_BYTES = 2_000_000;

type Superadmin = NonNullable<ReturnType<typeof requireSuperadmin>>;
type Handler = (req: express.Request, res: express.Response, user: Superadmin) => Promise<unknown>;

/** Superadmin check, size limit and error replies, the same for every route here and for scan tests. */
export function superadminRoute(
  handler: Handler,
  { subject = 'diagnostic papers', maxBytes = MAX_BODY_BYTES, tooLarge = 'The paper is too large.' } = {},
): express.RequestHandler {
  return async (req, res) => {
    const user = requireSuperadmin(req, res, subject);
    if (!user) return;
    if (req.body && JSON.stringify(req.body).length > maxBytes) {
      res.status(413).json({ error: tooLarge });
      return;
    }
    try {
      await handler(req, res, user);
    } catch (err: any) {
      if (err instanceof PaperError) {
        res.status(422).json({ errors: err.errors });
        return;
      }
      console.error(`[${subject}]`, err);
      res.status(500).json({ error: 'Something went wrong on the server. Try again.' });
    }
  };
}

/** A saved paper as the builder edits it: its items are signed again, so they can be saved back. */
const forBuilder = (p: DiagnosticPaper) => ({ id: p.id, name: p.name, updatedAt: p.updatedAt, items: p.items.map(signItem) });

async function sendPdf(res: express.Response, paper: Pick<DiagnosticPaper, 'name' | 'items'>, kind: unknown) {
  if (kind !== 'paper' && kind !== 'key') return res.status(400).json({ error: 'kind must be "paper" or "key".' });
  const bytes = await (kind === 'key' ? renderAnswerKey(paper) : renderDiagnosticPaper(paper));
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Cache-Control', 'no-store');
  return res.send(Buffer.from(bytes));
}

export function registerDiagnosticPaperRoutes(app: express.Express) {
  app.get('/api/diagnostic-papers', superadminRoute(async (_req, res) => {
    res.json((await dbStore.getDiagnosticPapers()).map(summarize));
  }));

  /** Draw questions for levels: to start a paper, add to it, or swap one question. */
  app.post('/api/diagnostic-papers/draw', superadminRoute(async (req, res) => {
    const levels: any[] = Array.isArray(req.body?.levels) ? req.body.levels : [];
    const keys: unknown[] = Array.isArray(req.body?.excludeKeys) ? req.body.excludeKeys : [];
    res.json(await drawItems(
      levels.map(l => ({ levelNumber: l?.levelNumber, count: l?.count })),
      keys.filter((k): k is string => typeof k === 'string'),
      { teacherTasks: true },
    ));
  }));

  /** PDF of a paper that may not be saved yet. */
  app.post('/api/diagnostic-papers/preview', superadminRoute(async (req, res) => {
    await sendPdf(res, checkPaper(req.body, { requireName: false }), req.body?.kind);
  }));

  app.get('/api/diagnostic-papers/:id', superadminRoute(async (req, res) => {
    const paper = await dbStore.getDiagnosticPaperById(req.params.id);
    if (!paper) return res.status(404).json({ error: 'Diagnostic paper not found.' });
    return res.json(forBuilder(paper));
  }));

  app.get('/api/diagnostic-papers/:id/pdf', superadminRoute(async (req, res) => {
    const paper = await dbStore.getDiagnosticPaperById(req.params.id);
    if (!paper) return res.status(404).json({ error: 'Diagnostic paper not found.' });
    return sendPdf(res, paper, req.query.kind);
  }));

  app.post('/api/diagnostic-papers', superadminRoute(async (req, res, user) => {
    const now = new Date().toISOString();
    const paper: DiagnosticPaper = {
      id: `DP-${randomUUID()}`,
      ...checkPaper(req.body, { requireName: true }),
      createdBy: user.id,
      createdByEmail: user.email,
      createdAt: now,
      updatedAt: now,
      updatedByEmail: user.email,
      deletedAt: null,
    };
    await dbStore.addDiagnosticPaper(paper);
    res.status(201).json(forBuilder(paper));
  }));

  app.patch('/api/diagnostic-papers/:id', superadminRoute(async (req, res, user) => {
    const paper = await dbStore.getDiagnosticPaperById(req.params.id);
    if (!paper) return res.status(404).json({ error: 'Diagnostic paper not found.' });
    const changes = { ...checkPaper(req.body, { requireName: true }), updatedAt: new Date().toISOString(), updatedByEmail: user.email };
    await dbStore.updateDiagnosticPaper(paper.id, changes);
    return res.json(forBuilder({ ...paper, ...changes }));
  }));

  /** Soft delete, like the other authored content. */
  app.delete('/api/diagnostic-papers/:id', superadminRoute(async (req, res, user) => {
    const paper = await dbStore.getDiagnosticPaperById(req.params.id);
    if (!paper) return res.status(404).json({ error: 'Diagnostic paper not found.' });
    const now = new Date().toISOString();
    await dbStore.updateDiagnosticPaper(paper.id, { deletedAt: now, updatedAt: now, updatedByEmail: user.email });
    return res.json({ ok: true });
  }));
}
