import assert from 'node:assert';
import { describe, it } from 'node:test';
import { buildPdf, fit, jpegSize, paginate, pdfText, selectSheets, skillsInUse, type PdfItem } from './ladderPdf';
import type { LadderModel } from './ladder';

/** The smallest JPEG header with a start-of-frame marker: 2 wide, 3 high. */
const tinyJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x03, 0x00, 0x02, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9]);
const item = (caption: string): PdfItem => ({ jpeg: tinyJpeg, width: 2, height: 3, caption });
const model: LadderModel = {
  tracks: [{ id: 'A', name: 'Dots', order: ['a1', 'a2'] }, { id: 'B', name: 'Lines', order: ['b1'] }],
  sheets: { a1: { id: 'a1', name: 'a1', skill: 'shapes' }, a2: { id: 'a2', name: 'a2', skill: '' }, b1: { id: 'b1', name: 'b1', skill: 'shapes' } },
};

describe('jpegSize and text', () => {
  it('reads the size and refuses non-JPEG', () => {
    assert.deepStrictEqual(jpegSize(tinyJpeg), { width: 2, height: 3 });
    assert.strictEqual(jpegSize(new Uint8Array([1, 2, 3, 4, 5])), null);
  });
  it('escapes brackets and replaces non-Latin-1 letters', () => {
    assert.strictEqual(pdfText('a(b)\\c'), 'a\\(b\\)\\\\c');
    assert.strictEqual(pdfText('अ'), '?');
  });
  it('shortens long captions', () => { assert.ok(fit('x'.repeat(100), 100, 8).endsWith('...')); assert.strictEqual(fit('ok', 100, 8), 'ok'); });
});

describe('paginate and selectSheets', () => {
  it('puts one sheet on each page and starts each section on a new page', () => {
    const pages = paginate([{ title: 'A', items: Array.from({ length: 13 }, (_, i) => item(`${i}`)) }, { title: 'B', items: [item('x')] }]);
    assert.ok(pages.every(p => p.cells.length === 1));
    assert.strictEqual(pages.length, 14);
    assert.strictEqual(pages[0].title, 'A');
  });
  it('selects by track, by skill across tracks, and all', () => {
    assert.deepStrictEqual(selectSheets(model, { kind: 'track', trackId: 'A' })[0].entries.map(e => e.id), ['a1', 'a2']);
    assert.deepStrictEqual(selectSheets(model, { kind: 'skill', skill: 'shapes' })[0].entries.map(e => e.caption), ['Dots #1', 'Lines #1']);
    assert.deepStrictEqual(selectSheets(model, { kind: 'skill', skill: '' })[0].entries.map(e => e.id), ['a2']);
    assert.strictEqual(selectSheets(model, { kind: 'all' }).length, 2);
    assert.deepStrictEqual(skillsInUse(model), ['shapes']);
  });
});

describe('buildPdf', () => {
  it('writes a well-formed file whose cross-reference offsets point at the objects', () => {
    const bytes = buildPdf([{ title: 'Dots', items: [item('Dots #1 · shapes'), item('Dots #2')] }, { title: 'Lines', items: [item('Lines #1')] }], 'test');
    const text = new TextDecoder('latin1').decode(bytes);
    assert.ok(text.startsWith('%PDF-1.4'));
    assert.ok(text.trimEnd().endsWith('%%EOF'));
    assert.match(text, /\/Count 3 /);
    const start = Number(/startxref\n(\d+)/.exec(text)![1]);
    assert.ok(text.slice(start).startsWith('xref'));
    const offsets = [...text.slice(start).matchAll(/(\d{10}) 00000 n /g)].map(m => Number(m[1]));
    offsets.forEach((o, i) => assert.ok(text.slice(o).startsWith(`${i + 1} 0 obj`), `object ${i + 1}`));
  });
  it('still makes a page when there are no sheets', () => {
    assert.match(new TextDecoder('latin1').decode(buildPdf([], 'x')), /\/Count 1 /);
  });
});
