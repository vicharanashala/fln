import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';

// Isolate DB from the real repository data.
const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fln-diagnostic-papers-test-'));
fs.mkdirSync(path.join(scratchDir, 'data'), { recursive: true });
process.chdir(scratchDir);
delete process.env.MONGODB_URI;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'dev-insecure-secret-change-me';

const { dbStore, UserRole } = await import('../src/db');
const { JWT_SECRET } = await import('../src/auth');
const { CURRICULUM_MAPPING } = await import('../src/config/curriculumMap');
const { PaperError, answerForKey, checkPaper, drawItems, signItem } = await import('../src/services/diagnosticPaper');
const { renderAnswerKey, renderDiagnosticPaper } = await import('../src/diagnosticPaperPdf');
const { listThemes } = await import('../src/svgAssetCatalog');
const { registerDiagnosticPaperRoutes } = await import('../src/routes/diagnosticPapers');
const { readPdf } = await import('./helpers/pdfText');
const express = (await import('express')).default;
const jwtLib = (await import('jsonwebtoken')).default;

// Levels used here, by what they have to offer.
const LAYOUT = 19, BANK = 20, FEW = 21, OBSERVED = 22, DRAFT = 23, EMPTY = 24;
const concept = (level: number) => CURRICULUM_MAPPING[level].conceptId;

const layout = (level: number, id: string, over: Record<string, unknown> = {}) => ({
  id, name: id, conceptId: concept(level), levelNumber: level, levelName: CURRICULUM_MAPPING[level].levelTitle,
  questionFamily: 'operation', answerFormat: 'mcq-4', constraints: [],
  variables: [{ name: 'a', kind: 'int', min: 1, max: 9 }, { name: 'b', kind: 'int', min: 1, max: 9 }, { name: 'pic', kind: 'svg', themeIds: ['fruits'] }],
  rows: [
    { id: 'r1', blocks: [{ id: 'b1', type: 'text', span: 12, props: { text: 'Add {{a}} and {{b}}.', size: 'md', bold: false, align: 'left' } }] },
    { id: 'r2', blocks: [{ id: 'b2', type: 'picture', span: 12, props: { svgVar: 'pic', count: '{{a}}', size: 'sm', perRow: 5 } }] },
    { id: 'r3', blocks: [{ id: 'b3', type: 'mcq', span: 12, props: { answer: '{{a + b}}', distractors: [], optionCount: 4, layout: 'inline' } }] },
  ],
  status: 'approved', createdBy: 'u', createdByEmail: 'u@x', createdAt: '', updatedAt: '', updatedByEmail: 'u@x', deletedAt: null, ...over,
}) as any;

const bank = (level: number, id: string, over: Record<string, unknown> = {}) => ({
  id, conceptId: concept(level), skills: ['SK03'], subskills: [], paramMode: 'structured',
  generationIntent: 'The child looks at two groups of pictures and says which group has more objects, then marks it.',
  questionFamily: 'comparison', svgThemeIds: ['fruits'], assessmentMode: 'written',
  tags: [], source: 'form', createdAt: '2026-10-12T00:00:00Z', deletedAt: null, ...over,
}) as any;

const one = (level: number, count = 1) => [{ levelNumber: level, count }];
const problems = (body: unknown) => {
  try { checkPaper(body, { requireName: true }); return []; } catch (e) { assert.ok(e instanceof PaperError); return e.errors; }
};

let base = '';
let server: any;
let superadmin = '';
let teacher = '';
const call = (method: string, url: string, email: string | null, body?: unknown) => fetch(`${base}${url}`, {
  method,
  headers: { 'Content-Type': 'application/json', ...(email ? { Authorization: `Bearer ${jwtLib.sign({ email }, JWT_SECRET, { expiresIn: '1h' })}` } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});

before(async () => {
  await dbStore.init();
  await dbStore.addLayoutTemplate(layout(LAYOUT, 'LT-1'));
  await dbStore.addQuestionTemplate(bank(LAYOUT, 'qt_also'));
  await dbStore.addQuestionTemplate(bank(BANK, 'qt_a'));
  await dbStore.addQuestionTemplate(bank(BANK, 'qt_b'));
  // Can only ever make one question, so the bank has to supply the rest.
  await dbStore.addLayoutTemplate(layout(FEW, 'LT-fixed', { variables: [{ name: 'a', kind: 'int', min: 2, max: 2 }, { name: 'b', kind: 'int', min: 3, max: 3 }, { name: 'pic', kind: 'svg', themeIds: ['fruits'] }] }));
  await dbStore.addQuestionTemplate(bank(FEW, 'qt_few'));
  await dbStore.addLayoutTemplate(layout(OBSERVED, 'LT-observed', { answerFormat: 'observed' }));
  await dbStore.addQuestionTemplate(bank(OBSERVED, 'qt_observed', { assessmentMode: 'observed' }));
  await dbStore.addLayoutTemplate(layout(DRAFT, 'LT-draft', { status: 'draft' }));
  await dbStore.addQuestionTemplate(bank(DRAFT, 'qt_pending', { status: 'pending' }));
  await dbStore.addQuestionTemplate(bank(DRAFT, 'qt_deleted', { deletedAt: '2026-10-01T00:00:00Z' }));

  const users = await dbStore.getUsers();
  superadmin = users.find(u => u.role === UserRole.SUPERADMIN)!.email;
  teacher = users.find(u => u.role === UserRole.TEACHER)!.email;
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  registerDiagnosticPaperRoutes(app);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(r => server.once('listening', () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

// ---------------------------------------------------------------- storage

test('a paper can be added, read, updated and soft-deleted', async () => {
  const { items } = await drawItems(one(LAYOUT));
  const { signature: _s, ...item } = items[0];
  await dbStore.addDiagnosticPaper({ id: 'DP-store', name: 'Store', items: [item as any], createdBy: 'u', createdByEmail: 'u', createdAt: '1', updatedAt: '1', updatedByEmail: 'u', deletedAt: null });
  assert.equal((await dbStore.getDiagnosticPaperById('DP-store'))?.name, 'Store');
  await dbStore.updateDiagnosticPaper('DP-store', { name: 'Renamed' });
  assert.equal((await dbStore.getDiagnosticPaperById('DP-store'))?.name, 'Renamed');
  await dbStore.updateDiagnosticPaper('DP-store', { deletedAt: '2' });
  assert.equal(await dbStore.getDiagnosticPaperById('DP-store'), undefined);
  assert.ok(!(await dbStore.getDiagnosticPapers()).some(p => p.id === 'DP-store'));
});

// ---------------------------------------------------------------- drawing

test('a level with an approved layout uses it; a level without one uses the question bank', async () => {
  const { items, shortfalls } = await drawItems([{ levelNumber: BANK, count: 2 }, { levelNumber: LAYOUT, count: 3 }]);
  assert.deepEqual(items.map(i => [i.levelNumber, i.source]), [[LAYOUT, 'layout'], [LAYOUT, 'layout'], [LAYOUT, 'layout'], [BANK, 'bank'], [BANK, 'bank']]);
  assert.deepEqual(new Set(items.slice(3).map(i => i.templateId)), new Set(['qt_a', 'qt_b']), 'spread over the templates');
  assert.equal(new Set(items.map(i => i.questionKey)).size, 5);
  assert.deepEqual(shortfalls, []);
});

test('a layout that runs out is topped up from the bank', async () => {
  const { items } = await drawItems(one(FEW, 3));
  assert.deepEqual(items.map(i => i.source), ['layout', 'bank', 'bank']);
});

test('observed, draft, pending and deleted content is never used, and the shortfall is reported', async () => {
  const { items, shortfalls } = await drawItems([OBSERVED, DRAFT, EMPTY].map(levelNumber => ({ levelNumber, count: 2 })));
  assert.deepEqual(items, []);
  assert.deepEqual(shortfalls.map(s => [s.levelNumber, s.requested, s.added]), [[OBSERVED, 2, 0], [DRAFT, 2, 0], [EMPTY, 2, 0]]);
});

test('a question already in the paper is not drawn again', async () => {
  const first = (await drawItems(one(FEW))).items[0];
  assert.equal(first.source, 'layout');
  const swapped = (await drawItems(one(FEW), [first.questionKey])).items[0];
  assert.equal(swapped.source, 'bank');
});

test('levels outside 19-60, repeats, bad counts and too many questions are refused', async () => {
  await assert.rejects(() => drawItems(one(61)), /Level 61 cannot be used/);
  await assert.rejects(() => drawItems(one('constructor' as any)), /cannot be used/);
  await assert.rejects(() => drawItems([...one(19), ...one(19)]), /listed twice/);
  await assert.rejects(() => drawItems(one(19, 0)), /1 or more/);
  await assert.rejects(() => drawItems(one(19, 42)), /at most 40/);
  await assert.rejects(() => drawItems([]), /at least one level/);
});

// ---------------------------------------------------------------- checking

test('a paper is checked: name, 1 to 40 questions, no repeats, nothing edited', async () => {
  const { items } = await drawItems([{ levelNumber: LAYOUT, count: 2 }, { levelNumber: BANK, count: 1 }]);
  // What a browser sends back: the same data after a JSON round trip.
  const sent = JSON.parse(JSON.stringify(items));
  assert.deepEqual(problems({ name: 'Paper', items: sent }), []);
  assert.match(problems({ name: ' ', items: sent })[0], /name/);
  assert.match(problems({ name: 'P', items: [] })[0], /at least one question/);
  assert.match(problems({ name: 'P', items: Array(41).fill(sent[0]) })[0], /at most 40/);
  assert.match(problems({ name: 'P', items: [sent[0], sent[1], sent[0]] })[0], /Question 3 repeats question 1/);
  const edited = JSON.parse(JSON.stringify(sent));
  edited[1].content.answers = ['A'.concat('!')];
  edited[2].content.answer = 'changed';
  assert.deepEqual(problems({ name: 'P', items: edited }).map(e => e.slice(0, 22)), ['Question 2 was changed', 'Question 3 was changed']);
  assert.match(problems({ name: 'P', items: [null] })[0], /was changed/);
});

// ---------------------------------------------------------------- printing

const bankItem = (n: number, content: Record<string, unknown>) => ({
  id: `i${n}`, source: 'bank', conceptId: concept(BANK), levelNumber: BANK, levelName: 'Secret level name', templateId: 't', questionKey: `k${n}`,
  content: { questionId: `Q${n}`, conceptId: concept(BANK), templateId: 't', answer_type: 'text', answerType: 'single-number', ...content },
}) as any;
const layoutItem = (n: number, blocks: any[], answers: string[]) => ({
  id: `i${n}`, source: 'layout', conceptId: concept(LAYOUT), levelNumber: LAYOUT, levelName: 'Secret level name', templateId: 't', questionKey: `k${n}`,
  content: { templateId: 't', seed: 's', rows: blocks.map(b => ({ blocks: Array.isArray(b) ? b : [b] })), answers, values: {}, plainText: 'Plain question', answerType: 'text' },
}) as any;
const textOf = (pages: Awaited<ReturnType<typeof readPdf>>) => pages.map(p => p.texts.map(t => t.text).join('\n')).join('\n');

test('the paper has blank student lines and page numbers on every page, and no answers, levels or concept codes', async () => {
  const items = [
    ...Array.from({ length: 5 }, (_, i) => bankItem(i, { question: `Write number ${i}.`, answer: 'SECRETANSWER' })),
    layoutItem(9, [{ type: 'text', span: 12, text: 'How many?', size: 'sm', bold: false, align: 'left' }, { type: 'answerBox', span: 12, label: '', boxes: 1 }], ['SECRETANSWER']),
  ];
  const pages = await readPdf(await renderDiagnosticPaper({ name: 'Baseline paper', items }));
  pages.forEach((p, i) => {
    const texts = p.texts.map(t => t.text);
    for (const expected of ['Baseline paper', 'Name:', 'Class:', 'Section:', 'Date:', `Page ${i + 1} of ${pages.length}`]) assert.ok(texts.includes(expected), expected);
    assert.ok(texts.filter(t => /^Q\d+\./.test(t)).length <= 4);
  });
  const all = textOf(pages);
  for (let n = 1; n <= 6; n++) assert.match(all, new RegExp(`^Q${n}\\.`, 'm'));
  assert.doesNotMatch(all, /SECRET|Secret|Level/);
  assert.ok(!all.includes(concept(BANK)) && !all.includes(concept(LAYOUT)));
});

test('a paper built for a child prints their name, class and section on every page; a blank paper stays blank', async () => {
  const items = Array.from({ length: 6 }, (_, i) => bankItem(i, { question: `Write number ${i}.`, answer: 'X' }));
  const child = { name: 'Asha Verma', classGroup: 'Balvatika', section: 'B' };
  const pages = await readPdf(await renderDiagnosticPaper({ name: 'Diagnostic: Asha Verma (Balvatika)', items, child }));
  assert.ok(pages.length >= 2, 'a paper long enough to need two pages');
  for (const p of pages) {
    const texts = p.texts.map(t => t.text);
    for (const expected of ['Asha Verma', 'Balvatika', 'B']) assert.ok(texts.includes(expected), `${expected} printed on every page`);
  }

  const blank = textOf(await readPdf(await renderDiagnosticPaper({ name: 'Baseline paper', items })));
  assert.doesNotMatch(blank, /Asha|Verma/);
});

test('a paper with no name is called "Diagnostic paper", not "Untitled paper"', async () => {
  const items = [bankItem(0, { question: 'Write number 0.', answer: 'X' })];
  assert.match(textOf(await readPdf(await renderDiagnosticPaper({ name: '', items }))), /Diagnostic paper/);
  assert.doesNotMatch(textOf(await readPdf(await renderDiagnosticPaper({ name: '', items }))), /Untitled/);
});

test('picture placeholders read as what is drawn, on the answer key and in the marking text', async () => {
  const { readablePictures, questionText } = await import('../src/services/diagnosticPaper');
  assert.equal(readablePictures('Which group? 1. [5 × animals] 2. [8 × animals]'), 'Which group? 1. [5 animals] 2. [8 animals]');
  assert.equal(readablePictures('Next? [1 × shapes-colors/triangle] [1 × shapes-colors/star] [1 × household/table]'), 'Next? [triangle] [star] [table]');
  assert.equal(readablePictures('Plain question with no pictures. A) 3 B) 4'), 'Plain question with no pictures. A) 3 B) 4');
  assert.equal(readablePictures('Count: [12 × toys]'), 'Count: [12 toys]');
  assert.equal(readablePictures('Point: [2 × body-parts/left-hand] [1 × flowers-plants]'), 'Point: [2 left hand] [flowers plants]');

  const item = layoutItem(3, [{ type: 'text', span: 12, text: 'How many?', size: 'sm', bold: false, align: 'left' }], ['3']);
  (item as any).content.plainText = 'How many? [3 × fruits/mango] ____';
  assert.equal(questionText(item as any), 'How many? [3 mango] ____');
  const key = textOf(await readPdf(await renderAnswerKey({ name: 'K', items: [item as any] })));
  assert.match(key, /\[3 mango\]/);
  assert.doesNotMatch(key, /×/);
});

test('a layout is enlarged so that its smallest text prints at 18 pt', async () => {
  const [page] = await readPdf(await renderDiagnosticPaper({ name: 'P', items: [layoutItem(1, [{ type: 'text', span: 12, text: 'Tiny', size: 'sm', bold: false, align: 'left' }], [])] }));
  assert.match(page.ops, /\n2 0 0 2 50 [\d.]+ cm/);
  assert.equal(page.texts.find(t => t.text === 'Tiny')!.size * 2, 18);
});

test('the True and False boxes of a question-bank question are labelled at 18 pt', async () => {
  const [page] = await readPdf(await renderDiagnosticPaper({ name: 'P', items: [bankItem(1, { question: '5 is more than 3', answer: 'True', answerType: 'true-false' })] }));
  assert.deepEqual(page.texts.filter(t => ['True', 'False'].includes(t.text)).map(t => t.size), [18, 18]);
});

test('a counting question prints one picture for each object', async () => {
  const variant = listThemes().find(t => t.id === 'fruits')!.variants[0];
  const pictures = async (svgCount: number) => {
    const [page] = await readPdf(await renderDiagnosticPaper({ name: 'P', items: [bankItem(1, { question: 'Count the apples: * * *. How many?', answer: '7', svgVariant: variant, svgCount })] }));
    return page.ops.length;
  };
  const [one_, two, seven] = [await pictures(1), await pictures(2), await pictures(7)];
  assert.ok(Math.abs((seven - one_) - 6 * (two - one_)) < (two - one_), 'content grows by one picture per object');
});

test('choices that would overlap on one line are stacked, and blocks too wide for a shared row get their own', async () => {
  const options = ['a long answer one', 'a long answer two', 'a long answer three', 'a long answer four'];
  const [page] = await readPdf(await renderDiagnosticPaper({ name: 'P', items: [layoutItem(1, [
    { type: 'mcq', span: 12, options, layout: 'inline' },
    [{ type: 'answerBox', span: 3, label: 'Left label', boxes: 3 }, { type: 'answerBox', span: 3, label: 'Right label', boxes: 3 }],
  ], ['A', '1', '2'])] }));
  const at = (text: string) => page.texts.find(t => t.text.includes(text))!;
  assert.equal(new Set(options.map(o => at(o).y)).size, 4);
  assert.notEqual(at('Left label').y, at('Right label').y);
});

test('a question that cannot fit on a page is named instead of being cut', async () => {
  const tall = layoutItem(2, [{ type: 'picture', span: 12, themeId: null, variant: null, svg: null, count: 30, size: 'lg', perRow: 1 }], []);
  await assert.rejects(() => renderDiagnosticPaper({ name: 'P', items: [bankItem(1, { question: 'Fine', answer: '1' }), tall] }), /Question 2 is too tall/);
  const wide = layoutItem(1, [{ type: 'text', span: 12, text: 'W'.repeat(60), size: 'lg', bold: true, align: 'left' }], []);
  await assert.rejects(() => renderDiagnosticPaper({ name: 'P', items: [wide] }), /Question 1 is too wide/);
});

test('mixed Hindi and English prints in both fonts, in the name, bank questions and layouts', async () => {
  const hindi = 'राम';
  const items = [
    bankItem(1, { question: `${hindi} has 5 apples`, answer: hindi }),
    layoutItem(2, [{ type: 'text', span: 12, text: `${hindi} gets more`, size: 'md', bold: false, align: 'left' }], [hindi]),
  ];
  for (const render of [renderDiagnosticPaper, renderAnswerKey]) {
    const pages = await readPdf(await render({ name: `${hindi} paper`, items }));
    assert.match(pages[0].ops, /NotoSansDevanagari/);
    assert.ok(!textOf(pages).includes('?'), 'nothing replaced by a question mark');
  }
  const english = textOf(await readPdf(await renderDiagnosticPaper({ name: `${hindi} paper`, items })));
  assert.match(english, /has 5 apples/);
  assert.match(english, /gets more/);
});

test('a minus sign is printed as a dash, never as a question mark', async () => {
  const items = [
    layoutItem(1, [{ type: 'fillBlank', span: 12, parts: ['11 \u2212 8 = ', ''] }], ['3']),
    bankItem(2, { question: 'What is 9 \u2212 4', answer: '5' }),
  ];
  for (const render of [renderDiagnosticPaper, renderAnswerKey]) {
    const text = textOf(await readPdf(await render({ name: 'P', items })));
    assert.ok(!text.includes('?'), text);
  }
});

test('characters no font can draw do not stop the paper', async () => {
  const items = [layoutItem(1, [{ type: 'text', span: 12, text: 'Tick ✓ it', size: 'md', bold: false, align: 'left' }], []), bankItem(2, { question: '\u{1F34E} apple', answer: '1' })];
  assert.match(textOf(await readPdf(await renderDiagnosticPaper({ name: 'P', items }))), /Tick \? it/);
});

test('the key numbers questions like the paper and shows a choice as letter and value', async () => {
  const items = [
    bankItem(1, { question: 'Pick', answer: '12', choices: ['10', '11', '12', '13'] }),
    bankItem(2, { question: 'Pick by letter', answer: 'B', choices: ['cat', 'dog'] }),
    bankItem(3, { question: 'Which group?', answer: 'B', choices: ['A', 'B'] }),
    layoutItem(4, [{ type: 'answerBox', span: 12, label: '', boxes: 1 }, { type: 'mcq', span: 12, options: ['3', '9'], layout: 'inline' }], ['5', 'B']),
    bankItem(5, { question: 'Write', answer: '8' }),
  ];
  assert.deepEqual(items.map(answerForKey), ['C (12)', 'B (dog)', 'B (B)', '5 | B (9)', '8']);
  const key = textOf(await readPdf(await renderAnswerKey({ name: 'P', items })));
  items.forEach((item, i) => {
    assert.match(key, new RegExp(`Q${i + 1}\\. Level ${item.levelNumber}`));
    assert.ok(key.includes(`Answer: ${answerForKey(item)}`));
  });
});

// ---------------------------------------------------------------- routes

test('every route refuses a teacher and a signed-out caller', async () => {
  for (const email of [teacher, null]) {
    for (const [method, url] of [
      ['GET', ''], ['POST', ''], ['POST', '/draw'], ['POST', '/preview'],
      ['GET', '/DP-x'], ['PATCH', '/DP-x'], ['DELETE', '/DP-x'], ['GET', '/DP-x/pdf?kind=key'],
    ]) {
      const res = await call(method, `/api/diagnostic-papers${url}`, email, method === 'GET' ? undefined : {});
      assert.equal(res.status, 403, `${method} ${url} as ${email}`);
    }
  }
});

test('draw, preview, save, reopen, change, download and delete', async () => {
  const outputDir = fileURLToPath(new URL('../output', import.meta.url));
  const filesBefore = fs.existsSync(outputDir) ? fs.readdirSync(outputDir).length : 0;

  const drawn = await (await call('POST', '/api/diagnostic-papers/draw', superadmin, { levels: [...one(LAYOUT, 2), ...one(BANK, 2)] })).json();
  assert.equal(drawn.items.length, 4);

  const preview = await call('POST', '/api/diagnostic-papers/preview', superadmin, { items: drawn.items, kind: 'paper' });
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get('content-type'), 'application/pdf');
  assert.equal(preview.headers.get('cache-control'), 'no-store');

  const created = await call('POST', '/api/diagnostic-papers', superadmin, { name: ' Term 1 ', items: drawn.items });
  assert.equal(created.status, 201);
  const { id } = await created.json();

  const list = await (await call('GET', '/api/diagnostic-papers', superadmin)).json();
  const { updatedAt: _u, ...listed } = list.find((p: any) => p.id === id);
  assert.deepEqual(listed, { id, name: 'Term 1', questionCount: 4, levelNumbers: [LAYOUT, BANK] });

  // Editing the template must not change the saved paper.
  await dbStore.updateLayoutTemplate('LT-1', { rows: [] });
  const opened = await (await call('GET', `/api/diagnostic-papers/${id}`, superadmin)).json();
  assert.deepEqual(opened.items, drawn.items);

  const reordered = [...opened.items].reverse();
  const patched = await call('PATCH', `/api/diagnostic-papers/${id}`, superadmin, { name: 'Term 1', items: reordered });
  assert.equal(patched.status, 200);

  for (const kind of ['paper', 'key']) {
    const saved = await readPdf(new Uint8Array(await (await call('GET', `/api/diagnostic-papers/${id}/pdf?kind=${kind}`, superadmin)).arrayBuffer()));
    const previewed = await readPdf(new Uint8Array(await (await call('POST', '/api/diagnostic-papers/preview', superadmin, { name: 'Term 1', items: reordered, kind })).arrayBuffer()));
    assert.deepEqual(saved, previewed, `${kind}: the download is the preview`);
  }
  assert.equal((await call('GET', `/api/diagnostic-papers/${id}/pdf?kind=other`, superadmin)).status, 400);

  const tampered = JSON.parse(JSON.stringify(reordered));
  tampered[0].content.answer = 'x';
  const refused = await call('PATCH', `/api/diagnostic-papers/${id}`, superadmin, { name: 'Term 1', items: tampered });
  assert.equal(refused.status, 422);
  assert.match((await refused.json()).errors[0], /Question 1 was changed/);

  assert.equal((await call('DELETE', `/api/diagnostic-papers/${id}`, superadmin, {})).status, 200);
  assert.equal((await call('GET', `/api/diagnostic-papers/${id}`, superadmin)).status, 404);
  assert.equal((await call('GET', `/api/diagnostic-papers/${id}/pdf?kind=paper`, superadmin)).status, 404);

  assert.equal(fs.existsSync(outputDir) ? fs.readdirSync(outputDir).length : 0, filesBefore, 'nothing is written to the public output folder');
});

test('signing an item again gives the same signature', async () => {
  const { items } = await drawItems(one(BANK));
  const { signature, ...item } = items[0];
  assert.equal(signItem(item as any).signature, signature);
});
