// Pins exactly what a concept worksheet prints, so sharing its drawing code
// with other papers cannot change it unnoticed. To accept an intended change,
// run with UPDATE_BASELINE=1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { renderConceptWorksheet } from '../src/paperGenerator';
import { listThemes } from '../src/svgAssetCatalog';
import { readPdf } from './helpers/pdfText';

const FILE = fileURLToPath(new URL('./fixtures/concept-worksheet-baseline.json', import.meta.url));
const variant = listThemes().find(t => t.id === 'fruits')!.variants[0];
const q = (n: number, conceptId: string, over: Record<string, unknown>) => ({ questionId: `${conceptId}_Q${n}`, conceptId, templateId: 't', answer: '1', answer_type: 'text', ...over }) as any;

test('a concept worksheet prints the same text, positions and drawings as before', async () => {
  const r = await renderConceptWorksheet({
    worksheetId: 'BASE', className: 'Balvatika', section: 'A', conceptIds: ['S3.4', 'S3.5'],
    resolvedQuestions: [
      q(1, 'S3.4', { question: 'Which group has more objects? Look at both groups with care before you write the answer.' }),
      q(2, 'S3.4', { question: 'Which number comes next?', choices: ['4', '5', '6', '7'], answer_type: 'choice', answerType: 'mcq-4' }),
      q(3, 'S3.4', { question: 'Count the apples: * * * * * * *. How many apples are there?', answer: '7', svgVariant: variant, svgCount: 7, answerType: 'single-number' }),
      q(1, 'S3.5', { question: 'Circle the fruit.', svgVariant: variant, svgCount: 12, circleAnswer: true, answerType: 'mcq-4' }),
      q(2, 'S3.5', { question: '5 is more than 3 ✓', answerType: 'true-false' }),
      q(3, 'S3.5', { question: '3, 4, __, 6', answerType: 'fill-blanks' }),
      q(4, 'S3.5', { question: 'Trace the number.', answerType: 'trace' }),
    ],
  });
  const bytes = fs.readFileSync(r.filePath);
  fs.rmSync(r.filePath);
  const today = new Date().toISOString().slice(0, 10);
  const todayHex = Buffer.from(today).toString('hex').toUpperCase();
  const actual = (await readPdf(bytes)).map(p => ({
    texts: p.texts.map(t => `${t.x},${t.y} ${t.size}pt ${t.text.replace(today, 'DATE')}`),
    drawing: createHash('sha256').update(p.ops.replaceAll(todayHex, 'DATE')).digest('hex'),
  }));
  if (process.env.UPDATE_BASELINE) {
    fs.mkdirSync(fileURLToPath(new URL('./fixtures/', import.meta.url)), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(actual, null, 2) + '\n');
  }
  assert.deepEqual(actual, JSON.parse(fs.readFileSync(FILE, 'utf8')));
});
