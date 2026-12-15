import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import {
  LEGACY_THEME_ALIASES, expandPictureChoice, getDrawing, isKnownThemeId, libraryDir, listPictureCategories,
  listThemes, pickVariant, readDrawingSvg, readVariantSvg, validateSvgMarkup,
} from '../src/svgAssetCatalog';
import { drawSimpleSvg, parseSimpleSvg } from '../src/svgPdf';

// This checkout's real library, without booting or writing to a database.
const drawingsOnDisk = fs.readdirSync(libraryDir(), { withFileTypes: true })
  .filter(d => d.isDirectory())
  .flatMap(d => fs.readdirSync(path.join(libraryDir(), d.name)).filter(f => f.endsWith('.svg')).map(f => `${d.name}/${f.slice(0, -4)}`))
  .sort();

test('the catalogue lists every approved drawing in the library, by category', () => {
  const categories = listPictureCategories();
  const ids = categories.flatMap(c => c.drawings.map(d => d.id)).sort();
  assert.deepEqual(ids, drawingsOnDisk, 'manifest and folder agree (run npm run build:svg-catalog)');
  assert.equal(categories.length, 17);
  assert.equal(ids.length, 276);
  for (const c of categories) {
    assert.ok(c.label, `${c.id} has a label`);
    for (const d of c.drawings) {
      assert.equal(d.id, `${c.id}/${d.file.slice(c.id.length + 1, -4)}`);
      assert.equal(d.category, c.id);
      assert.ok(d.label, `${d.id} has a label`);
    }
  }
  assert.equal(getDrawing('animals/bee')?.label, 'Bee', 'labels come from the drawing title');
});

test('every id kind resolves: category, single drawing, and old theme alias', () => {
  assert.equal(expandPictureChoice('fruits')?.length, 11);
  assert.deepEqual(expandPictureChoice('vegetables/carrot')?.map(d => d.id), ['vegetables/carrot']);
  assert.deepEqual(expandPictureChoice('vehicles')?.map(d => d.id), expandPictureChoice('transport')?.map(d => d.id));
  assert.ok(isKnownThemeId('fruits') && isKnownThemeId('fruits/apple') && isKnownThemeId('mixed'));
  for (const unknown of ['fruits/dragonfruit', 'dinosaurs', '', '../manifest', 'fruits/../animals/bee']) {
    assert.equal(isKnownThemeId(unknown), false, unknown);
    assert.equal(expandPictureChoice(unknown), undefined, unknown);
  }
});

test('every old theme id still resolves to existing library drawings', () => {
  const old = ['fruits', 'vegetables', 'animals', 'pets', 'vehicles', 'street-furniture', 'buildings', 'clothing', 'flowers-trees', 'classroom-objects', 'mixed'];
  assert.deepEqual(Object.keys(LEGACY_THEME_ALIASES).sort(), [...old].sort());
  for (const id of old) {
    const drawings = expandPictureChoice(id);
    assert.ok(drawings && drawings.length > 0, `${id} has drawings`);
    for (const part of LEGACY_THEME_ALIASES[id].ids) assert.ok(expandPictureChoice(part), `${id} -> ${part} exists in the library`);
  }
});

test('themes are the categories, then the old ids that are not categories, marked legacy', () => {
  const themes = listThemes();
  const categoryIds = listPictureCategories().map(c => c.id);
  assert.deepEqual(themes.slice(0, categoryIds.length).map(t => t.id), categoryIds);
  const legacy = themes.slice(categoryIds.length);
  assert.ok(legacy.every(t => t.legacy === true));
  assert.deepEqual(legacy.map(t => t.id).sort(), ['buildings', 'classroom-objects', 'flowers-trees', 'mixed', 'pets', 'street-furniture', 'vehicles']);
  for (const t of themes) {
    assert.equal(t.printSafe, true);
    assert.equal(t.viewBox, '0 0 512 512');
    assert.deepEqual(t.supportedAnswerShapes, ['single-number', 'fill-blanks', 'mcq-4']);
  }
});

test('a picture is picked deterministically per seed, varies across seeds, and never picks an excluded drawing', () => {
  const seeds = Array.from({ length: 500 }, (_, i) => `student-${i}:paper-1`);
  for (const s of seeds.slice(0, 20)) assert.deepEqual(pickVariant('animals', s), pickVariant('animals', s));
  const used = new Set(seeds.map(s => pickVariant('animals', s)!.variantId));
  assert.equal(used.size, 23, 'every animal is reachable');
  const excluded = new Set(['animals/shark', 'animals/octopus']);
  const allowed = new Set(seeds.map(s => pickVariant('animals', s, excluded)!.variantId));
  assert.ok(!allowed.has('animals/shark') && !allowed.has('animals/octopus'));
  assert.equal(allowed.size, 21);
  assert.equal(pickVariant('vegetables/carrot', 'x')?.variantId, 'vegetables/carrot');
  assert.equal(pickVariant('vegetables/carrot', 'x', new Set(['vegetables/carrot'])), undefined);
  assert.equal(pickVariant('nonexistent-theme', 'x'), undefined);
});

test('only catalogued files are read, so a stored name can never leave the library', () => {
  assert.ok(readVariantSvg({ variantId: 'fruits/apple', file: 'fruits/apple.svg' })?.includes('<svg'));
  assert.ok(readDrawingSvg('school/slate')?.includes('<svg'));
  for (const file of ['../package.json', 'manifest.json', 'fruits/../animals/bee.svg', '/etc/passwd', 'fruits\\apple.svg', 'fruits/apple.SVG', 'fruits--apple.svg']) {
    assert.equal(readVariantSvg({ variantId: 'x', file }), null, file);
  }
  assert.equal(readDrawingSvg('fruits/dragonfruit'), null);
});

test('every library drawing is safe and prints into a PDF without falling back', async () => {
  const page = (await PDFDocument.create()).addPage([120, 120]);
  for (const c of listPictureCategories()) {
    for (const d of c.drawings) {
      const svg = readDrawingSvg(d.id);
      assert.ok(svg, `${d.id} is readable`);
      assert.equal(validateSvgMarkup(svg!), null, d.id);
      const parsed = parseSimpleSvg(svg!);
      assert.deepEqual(parsed.viewBox, { minX: 0, minY: 0, width: 512, height: 512 }, d.id);
      assert.ok(parsed.shapes.length > 0, `${d.id} has shapes`);
      assert.doesNotThrow(() => drawSimpleSvg(page, parsed, 0, 120, 120), d.id);
    }
  }
});
