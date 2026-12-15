// Builds svg-library/manifest.json, the catalogue of worksheet pictures.
//
// svg-library/<category>/<drawing>.svg holds only drawings that a person has
// reviewed and approved. This script turns that folder into the manifest the
// backend reads (backend/src/svgAssetCatalog.ts), and refuses to write it if
// any drawing is unsafe or cannot be printed, so a bad file is caught when it
// is added, not when a teacher prints a sheet.
//
// Ids are the contract stored in templates: a category is its folder name
// ("fruits") and a drawing is "<category>/<file name without .svg>"
// ("fruits/apple"). Renaming a file or folder changes an id, so don't.
//
// Usage:
//   npm run build:svg-catalog            # (re)write svg-library/manifest.json
//   npm run build:svg-catalog -- --check # CI: exit 1 if the manifest is out of date
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { validateSvgMarkup } from '../backend/src/svgAssetCatalog';
import { drawSimpleSvg, parseSimpleSvg } from '../backend/src/svgPdf';
import { PDFDocument } from 'pdf-lib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LIBRARY = path.resolve(process.env.SVG_LIBRARY_DIR || path.join(__dirname, '..', 'svg-library'));
const MANIFEST = path.join(LIBRARY, 'manifest.json');
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Labels that title-casing the folder name would get wrong. */
const CATEGORY_LABELS: Record<string, string> = {
  'body-parts': 'Body parts',
  'flowers-plants': 'Flowers & plants',
  'nature-environment': 'Nature & environment',
  'numbers-counting': 'Numbers & counting',
  'shapes-colors': 'Shapes & colours',
};

const titleCase = (id: string) => id.split('-').map((w, i) => (i === 0 ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');

function labelFromTitle(svg: string): string | null {
  const m = /<title>([^<]*)<\/title>/.exec(svg);
  const t = m?.[1].trim();
  return t ? t : null;
}

export interface LibraryManifest {
  version: number;
  categories: { id: string; label: string; drawings: { id: string; label: string; file: string }[] }[];
}

async function build(): Promise<{ manifest: LibraryManifest; problems: string[] }> {
  const problems: string[] = [];
  const categories: LibraryManifest['categories'] = [];
  // One page is enough to prove every drawing draws; it is never saved.
  const page = (await PDFDocument.create()).addPage([100, 100]);

  const folders = fs.readdirSync(LIBRARY, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
  for (const category of folders) {
    if (!ID.test(category)) { problems.push(`${category}/: folder names must be lowercase-kebab-case`); continue; }
    const drawings: LibraryManifest['categories'][number]['drawings'] = [];
    const files = fs.readdirSync(path.join(LIBRARY, category)).sort();
    for (const name of files) {
      const rel = `${category}/${name}`;
      if (!name.endsWith('.svg')) { problems.push(`${rel}: only .svg files belong in the library`); continue; }
      const base = name.slice(0, -4);
      if (!ID.test(base)) { problems.push(`${rel}: file names must be lowercase-kebab-case`); continue; }
      const svg = fs.readFileSync(path.join(LIBRARY, category, name), 'utf8');
      const unsafe = validateSvgMarkup(svg);
      if (unsafe) { problems.push(`${rel}: ${unsafe}`); continue; }
      try {
        drawSimpleSvg(page, parseSimpleSvg(svg), 0, 100, 100);
      } catch (err: any) {
        problems.push(`${rel}: cannot be printed: ${err?.message ?? err}`);
        continue;
      }
      drawings.push({ id: `${category}/${base}`, label: labelFromTitle(svg) ?? titleCase(base), file: rel });
    }
    if (drawings.length === 0) { problems.push(`${category}/: has no drawings`); continue; }
    categories.push({ id: category, label: CATEGORY_LABELS[category] ?? titleCase(category), drawings });
  }
  return { manifest: { version: 1, categories }, problems };
}

async function main() {
  const check = process.argv.includes('--check');
  const { manifest, problems } = await build();
  if (problems.length) {
    console.error(`svg-library has ${problems.length} problem(s); the manifest was not written:`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  const text = JSON.stringify(manifest, null, 2) + '\n';
  const drawings = manifest.categories.reduce((n, c) => n + c.drawings.length, 0);
  if (check) {
    const current = fs.existsSync(MANIFEST) ? fs.readFileSync(MANIFEST, 'utf8').replace(/\r\n/g, '\n') : '';
    if (current !== text) {
      console.error('svg-library/manifest.json is out of date. Run `npm run build:svg-catalog` and commit the result.');
      process.exit(1);
    }
    console.log(`svg-library/manifest.json is up to date (${manifest.categories.length} categories, ${drawings} drawings).`);
    return;
  }
  fs.writeFileSync(MANIFEST, text);
  console.log(`Wrote svg-library/manifest.json: ${manifest.categories.length} categories, ${drawings} drawings.`);
}

main().catch(err => { console.error(err); process.exit(1); });
