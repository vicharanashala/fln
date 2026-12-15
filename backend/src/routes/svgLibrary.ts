import express from 'express';
import { readDrawingSvg } from '../svgAssetCatalog';

/**
 * Serves the approved worksheet drawings so authoring screens can show them.
 *
 * Public on purpose: the authoring UI loads these as plain <img> thumbnails,
 * which cannot carry the login header, and a drawing is printed worksheet art
 * with nothing private in it. Only drawings listed in the library manifest are
 * served, looked up by id, so no request can reach any other file.
 */
export function registerSvgLibraryRoutes(app: express.Express) {
  app.get('/api/svg-library/:category/:file', (req, res) => {
    const m = /^([a-z0-9-]+)\.svg$/.exec(req.params.file ?? '');
    const svg = m && /^[a-z0-9-]+$/.test(req.params.category ?? '') ? readDrawingSvg(`${req.params.category}/${m[1]}`) : null;
    if (!svg) return res.status(404).json({ error: 'Drawing not found.' });
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    // A drawing does not change under its id once approved; a day's cache keeps thumbnail grids fast.
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // The markup is checked when the manifest is built; this stops it from ever running script if opened directly.
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.send(svg);
  });
}
