import { Router } from 'express';
import { requireRole } from '../auth';
import { HttpError, handler, requireString } from '../http';
import type { Repos } from '../repos';
import type { LadderSheet } from '../types';

/** A small JPEG made in the browser; anything else, or anything large, is refused. */
const IMAGE_URI = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_CHARS = 200_000;
const MAX_SKILL = 40;

function skillOf(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || value.trim().length > MAX_SKILL) throw new HttpError(400, `skill must be text of at most ${MAX_SKILL} characters.`);
  return value.trim();
}

/** Worksheet ladder builder (superadmin): tracks of ordered worksheet pictures, each tagged with a skill. */
export function ladderRoutes(repos: Repos): Router {
  const router = Router();
  router.use('/ladder', requireRole('superadmin'));

  router.get('/ladder/tracks', handler(async (_req, res) => {
    res.json({ tracks: await repos.ladder.tracks() });
  }));

  router.post('/ladder/tracks', handler(async (req, res) => {
    res.status(201).json({ track: await repos.ladder.addTrack(requireString(req.body?.name, 'name', 80)) });
  }));

  router.patch('/ladder/tracks/:id', handler(async (req, res) => {
    const id = String(req.params.id);
    const patch: { name?: string; order?: string[]; rank?: number } = {};
    if (req.body?.rank !== undefined) {
      const rank = req.body.rank;
      if (!Number.isInteger(rank) || rank < 0 || rank > 10_000) throw new HttpError(400, 'rank must be a whole number from 0 to 10000.');
      patch.rank = rank;
    }
    if (req.body?.name !== undefined) patch.name = requireString(req.body.name, 'name', 80);
    if (req.body?.order !== undefined) {
      const order = req.body.order;
      if (!Array.isArray(order) || order.some(x => typeof x !== 'string')) throw new HttpError(400, 'order must be a list of sheet ids.');
      // A new order may only rearrange the sheets the track already has, so a bad request cannot drop or invent a sheet.
      const current = (await repos.ladder.tracks()).find(t => t.id === id);
      if (!current) throw new HttpError(404, 'Track not found.');
      const same = order.length === current.order.length && new Set(order).size === order.length && order.every(x => current.order.includes(x));
      if (!same) throw new HttpError(400, 'order must list every sheet of the track exactly once.');
      patch.order = order;
    }
    const track = await repos.ladder.updateTrack(id, patch);
    if (!track) throw new HttpError(404, 'Track not found.');
    res.json({ track });
  }));

  router.delete('/ladder/tracks/:id', handler(async (req, res) => {
    if (!(await repos.ladder.removeTrack(String(req.params.id)))) throw new HttpError(404, 'Track not found.');
    res.status(204).end();
  }));

  router.get('/ladder/tracks/:id/sheets', handler(async (req, res) => {
    const id = String(req.params.id);
    const track = (await repos.ladder.tracks()).find(t => t.id === id);
    if (!track) throw new HttpError(404, 'Track not found.');
    const byId = new Map((await repos.ladder.sheets(id)).map(s => [s.id, s]));
    // In the track's own order; a sheet missing from the order (an interrupted save) goes last rather than vanishing.
    const ordered = track.order.map(x => byId.get(x)).filter((s): s is LadderSheet => !!s);
    const listed = new Set(ordered.map(s => s.id));
    res.json({ sheets: [...ordered, ...[...byId.values()].filter(s => !listed.has(s.id))] });
  }));

  router.post('/ladder/tracks/:id/sheets', handler(async (req, res) => {
    const image = req.body?.image;
    if (typeof image !== 'string' || !IMAGE_URI.test(image) || image.length > MAX_IMAGE_CHARS) throw new HttpError(400, 'image must be a small JPEG, PNG or WebP picture.');
    const sheet = await repos.ladder.addSheet({ trackId: String(req.params.id), name: requireString(req.body?.name, 'name', 200), skill: skillOf(req.body?.skill), image });
    if (!sheet) throw new HttpError(404, 'Track not found.');
    res.status(201).json({ sheet });
  }));

  router.patch('/ladder/sheets/:id', handler(async (req, res) => {
    const sheet = await repos.ladder.updateSheet(String(req.params.id), { skill: skillOf(req.body?.skill) });
    if (!sheet) throw new HttpError(404, 'Sheet not found.');
    res.json({ sheet });
  }));

  router.delete('/ladder/sheets/:id', handler(async (req, res) => {
    if (!(await repos.ladder.removeSheet(String(req.params.id)))) throw new HttpError(404, 'Sheet not found.');
    res.status(204).end();
  }));

  return router;
}
