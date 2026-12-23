/**
 * The catalogue of pictures a question can be drawn with.
 *
 * The database stores picture ids and nothing else. The artwork itself is the
 * approved SVG library in `svg-library/<category>/<drawing>.svg`, described by
 * the generated `svg-library/manifest.json` (scripts/build-svg-catalog.ts).
 * That split is deliberate: SVG markup already sits inside Mongo in two other
 * places (`questionBank.svgHtml` and `levelHtmlTemplates.htmlContent`), and
 * growing a third copy would mean the same drawing could disagree with itself
 * depending on which table you read.
 *
 * Ids are the contract. Three kinds are accepted wherever a picture choice is
 * stored (`svgThemeIds` on question templates, `themeIds` on layout-template
 * picture variables):
 *   - a category, the library folder name: `fruits`
 *   - one drawing: `fruits/apple`
 *   - an old theme id from before the library (`vehicles`, `pets`, ...), kept
 *     as an alias for a fixed set of library drawings so stored rows still work
 * A category may gain drawings without any stored row changing.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// ESM-safe replacement for CommonJS __dirname. The backend is ESM-only
// (see backend/package.json "type": "module" and the tsx dev runner);
// __dirname is not defined here. This was a runtime crash that surfaced
// as the misleading "You may not have superadmin access" message in the
// Question Intervention panel (see issue #670).
const __dirname_esm = path.dirname(fileURLToPath(import.meta.url));

export interface SvgThemeVariant {
  /** The drawing id, e.g. `fruits/apple`. */
  variantId: string;
  /** The drawing's file inside the library, e.g. `fruits/apple.svg`. */
  file: string;
}

/** A choosable group of drawings: a library category or an old theme alias. */
export interface SvgTheme {
  id: string;
  label: string;
  variants: SvgThemeVariant[];
  supportedAnswerShapes: string[];
  printSafe: boolean;
  viewBox: string;
  /** True for an old theme id kept for stored templates; new choices use categories. */
  legacy?: boolean;
}

export interface PictureDrawing { id: string; label: string; category: string; file: string }
export interface PictureCategory { id: string; label: string; drawings: PictureDrawing[] }

interface LibraryManifest {
  version: number;
  categories: { id: string; label: string; drawings: { id: string; label: string; file: string }[] }[];
}

/**
 * Old theme ids from the 51-drawing set this library replaced. Each maps to
 * library categories or drawings; nothing stored needs to change. `pets` and
 * `street-furniture` are best-effort: the library has no dog and no street
 * furniture yet.
 */
export const LEGACY_THEME_ALIASES: Record<string, { label: string; ids: string[] }> = {
  fruits: { label: 'Fruits', ids: ['fruits'] },
  vegetables: { label: 'Vegetables', ids: ['vegetables'] },
  animals: { label: 'Animals', ids: ['animals'] },
  clothing: { label: 'Clothing', ids: ['clothing'] },
  vehicles: { label: 'Vehicles (now Transport)', ids: ['transport'] },
  'flowers-trees': { label: 'Flowers & trees (now Flowers & plants)', ids: ['flowers-plants'] },
  mixed: { label: 'Mixed (now Shapes & colours)', ids: ['shapes-colors'] },
  'classroom-objects': { label: 'Classroom objects (now Stationery)', ids: ['stationery', 'school/book', 'school/slate'] },
  pets: { label: 'Pets', ids: ['animals/cat', 'animals/fish', 'birds/parrot', 'birds/hen'] },
  buildings: { label: 'Buildings', ids: ['household/house', 'household/hut', 'school/school-building', 'household/igloo', 'household/tent'] },
  'street-furniture': { label: 'Street furniture', ids: ['household/lamp', 'household/light-bulb', 'nature-environment/windmill', 'nature-environment/well'] },
};

/** What every library drawing supports; the same values the old themes declared. */
const SUPPORTED_ANSWER_SHAPES = ['single-number', 'fill-blanks', 'mcq-4'];
const LIBRARY_VIEWBOX = '0 0 512 512';

/** The library folder. `SVG_LIBRARY_DIR` moves it, e.g. in a deployment that copies it elsewhere. */
export function libraryDir(): string {
  return path.resolve(process.env.SVG_LIBRARY_DIR || path.resolve(__dirname_esm, '../../svg-library'));
}

interface Library {
  categories: PictureCategory[];
  categoryById: Map<string, PictureCategory>;
  drawingById: Map<string, PictureDrawing>;
  drawingByFile: Map<string, PictureDrawing>;
}

let cached: Library | null = null;

/**
 * Read the manifest once per process.
 *
 * A missing or unreadable manifest gives an empty library rather than
 * throwing. The authoring API must still answer when the library has not been
 * deployed; it will simply reject every picture id, which is a legible failure
 * rather than a crashed route.
 */
function library(): Library {
  if (cached) return cached;
  let manifest: LibraryManifest = { version: 0, categories: [] };
  const file = path.join(libraryDir(), 'manifest.json');
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as LibraryManifest;
    if (Array.isArray(parsed?.categories)) manifest = parsed;
  } catch {
    console.warn('[svgAssetCatalog] no readable manifest at', file);
  }
  const categories: PictureCategory[] = manifest.categories.map(c => ({
    id: c.id,
    label: c.label,
    drawings: c.drawings.map(d => ({ id: d.id, label: d.label, category: c.id, file: d.file })),
  }));
  const drawings = categories.flatMap(c => c.drawings);
  cached = {
    categories,
    categoryById: new Map(categories.map(c => [c.id, c])),
    drawingById: new Map(drawings.map(d => [d.id, d])),
    drawingByFile: new Map(drawings.map(d => [d.file, d])),
  };
  return cached;
}

/** Forget the cached manifest (tests that point SVG_LIBRARY_DIR somewhere else). */
export function resetCatalogCache(): void {
  cached = null;
}

export function listPictureCategories(): PictureCategory[] {
  return library().categories;
}

export function getDrawing(id: string): PictureDrawing | undefined {
  return library().drawingById.get(id);
}

/**
 * The drawings a stored picture choice stands for, in library order: a whole
 * category, one drawing, or an alias's set. Undefined when the id is unknown.
 */
export function expandPictureChoice(id: string): PictureDrawing[] | undefined {
  const lib = library();
  const category = lib.categoryById.get(id);
  if (category) return category.drawings;
  const drawing = lib.drawingById.get(id);
  if (drawing) return [drawing];
  const alias = LEGACY_THEME_ALIASES[id];
  if (alias) {
    const seen = new Set<string>();
    const out: PictureDrawing[] = [];
    for (const part of alias.ids) {
      for (const d of lib.categoryById.get(part)?.drawings ?? (lib.drawingById.get(part) ? [lib.drawingById.get(part)!] : [])) {
        if (!seen.has(d.id)) { seen.add(d.id); out.push(d); }
      }
    }
    return out.length ? out : undefined;
  }
  return undefined;
}

const toVariant = (d: PictureDrawing): SvgThemeVariant => ({ variantId: d.id, file: d.file });

/**
 * Every choosable group as a theme: the library categories, then the old
 * aliases (marked `legacy`). Single drawings are not themes; they are reached
 * through their category.
 */
export function listThemes(): SvgTheme[] {
  const theme = (id: string, label: string, drawings: PictureDrawing[], legacy?: boolean): SvgTheme => ({
    id, label, variants: drawings.map(toVariant),
    supportedAnswerShapes: SUPPORTED_ANSWER_SHAPES, printSafe: true, viewBox: LIBRARY_VIEWBOX,
    ...(legacy ? { legacy: true } : {}),
  });
  const categories = library().categories.map(c => theme(c.id, c.label, c.drawings));
  const aliases = Object.entries(LEGACY_THEME_ALIASES)
    .filter(([id]) => !library().categoryById.has(id))
    .map(([id, a]) => theme(id, a.label, expandPictureChoice(id) ?? [], true))
    .filter(t => t.variants.length > 0);
  return [...categories, ...aliases];
}

export function isKnownThemeId(id: string): boolean {
  return typeof id === 'string' && (expandPictureChoice(id)?.length ?? 0) > 0;
}

function hashSeed(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return hash;
}

/**
 * Pick one drawing for a picture choice, deterministically from a seed (a
 * student id, a paper id). `excluded` drawing ids are never picked.
 *
 * Deterministic rather than random so that regenerating a paper produces the
 * same artwork: a child who is re-issued their sheet should not receive a
 * visually different one, and a mismatch would confuse ICR scanning.
 */
export function pickVariant(themeId: string, seed: string, excluded?: ReadonlySet<string>): SvgThemeVariant | undefined {
  const candidates = (expandPictureChoice(themeId) ?? []).filter(d => !excluded?.has(d.id));
  if (candidates.length === 0) return undefined;
  return toVariant(candidates[hashSeed(seed) % candidates.length]);
}

/**
 * The markup of one drawing, or null when it cannot be read.
 *
 * Only files listed in the manifest are read, looked up by their exact name,
 * so a stored or edited file name can never reach outside the library.
 */
export function readVariantSvg(variant: SvgThemeVariant): string | null {
  const drawing = library().drawingByFile.get(variant?.file);
  if (!drawing) return null;
  try {
    return fs.readFileSync(path.join(libraryDir(), ...drawing.file.split('/')), 'utf-8');
  } catch {
    return null;
  }
}

/** The markup of a drawing by id, or null. */
export function readDrawingSvg(id: string): string | null {
  const d = getDrawing(id);
  return d ? readVariantSvg(toVariant(d)) : null;
}

/**
 * Reject anything that is not a plain, self-contained drawing.
 *
 * Applied when the library manifest is built, never at render time. An SVG is
 * executable markup: a script tag or an external reference inside one would
 * run in the browser of whoever opened the worksheet, so the safe move is to
 * refuse it on the way in.
 */
export function validateSvgMarkup(svg: string): string | null {
  if (!/^\s*<svg[\s>]/i.test(svg)) return 'Not an SVG document.';
  if (!/viewBox\s*=/.test(svg)) return 'SVG must declare a viewBox so it scales on a printed page.';
  if (/<script/i.test(svg)) return 'SVG must not contain a script.';
  if (/\son\w+\s*=/i.test(svg)) return 'SVG must not contain event handler attributes.';
  if (/(href|xlink:href|src)\s*=\s*["']?\s*(https?:)?\/\//i.test(svg)) return 'SVG must not reference an external URL.';
  if (/<foreignObject/i.test(svg)) return 'SVG must not contain a foreignObject.';
  if (svg.length > 200_000) return 'SVG is too large.';
  return null;
}
