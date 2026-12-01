import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { UnsupportedSvgError, drawSimpleSvg, multiply, normalizePathData, parseSimpleSvg, parseTransform, type Matrix } from '../src/svgPdf';
import { listThemes, readVariantSvg } from '../src/svgAssetCatalog';

const wrap = (inner: string, attrs = 'viewBox="0 0 64 64"') =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${inner}</svg>`;

test('every artwork file in the manifest can be read and has something to draw', () => {
  const variants = listThemes().flatMap(t => t.variants);
  assert.ok(variants.length >= 40, 'the manifest lists the artwork library');
  for (const v of variants) {
    const markup = readVariantSvg(v);
    assert.ok(markup, `${v.file} is readable`);
    const parsed = parseSimpleSvg(markup!);
    assert.ok(parsed.shapes.length > 0, `${v.file} has shapes`);
    assert.deepEqual(parsed.viewBox, { minX: 0, minY: 0, width: 64, height: 64 });
  }
});

test('inherited style from a group, and the shapes it turns into', () => {
  const p = parseSimpleSvg(wrap(
    '<g fill="none" stroke="#111" stroke-width="2.5"><circle cx="10" cy="10" r="5"/><rect x="1" y="2" width="8" height="6" rx="2"/>'
    + '<ellipse cx="30" cy="30" rx="6" ry="3"/><path d="M0 0h5v5z" fill="#111"/></g>'));
  assert.equal(p.shapes.length, 4);
  assert.deepEqual(p.shapes.map(s => [s.fill, s.stroke, s.strokeWidth]),
    [[null, 'ink', 2.5], [null, 'ink', 2.5], [null, 'ink', 2.5], ['ink', 'ink', 2.5]]);
  assert.equal(p.shapes[0].d, 'M 5 10 a 5 5 0 1 0 10 0 a 5 5 0 1 0 -10 0 z');
});

test('shapes with no style attributes follow the SVG defaults: filled, no outline', () => {
  const p = parseSimpleSvg(wrap('<rect x="0" y="0" width="4" height="4"/>'));
  assert.deepEqual([p.shapes[0].fill, p.shapes[0].stroke], ['ink', null]);
});

test('anything it does not understand is refused, never skipped', () => {
  const refused: [string, string][] = [
    ['text', wrap('<text x="1" y="1">hi</text>')],
    ['use', wrap('<use href="#a"/>')],
    ['image', wrap('<image width="4" height="4"/>')],
    ['text beside a valid shape (must not be skipped)', wrap('<path d="M0 0h5v5z"/><text x="1" y="1">hi</text>')],
    ['a gradient beside a valid shape', wrap('<defs><linearGradient id="g"/></defs><path d="M0 0h5v5z"/>')],
    ['a clip-path naming a clipPath that does not exist', wrap('<path d="M0 0h5v5z" clip-path="url(#nope)"/>')],
    ['a clipPath with two outlines', wrap('<clipPath id="c"><circle r="2"/><circle r="3"/></clipPath><path d="M0 0h5v5z" clip-path="url(#c)"/>')],
    ['a transform that is not SVG', wrap('<g transform="spin(5)"><path d="M0 0h1"/></g>')],
    ['a dash pattern that is not numbers', wrap('<path d="M0 0h1" stroke="#000" stroke-dasharray="a b"/>')],
    ['a mid grey', wrap('<path d="M0 0h1" fill="#808080"/>')],
    ['a style attribute', wrap('<path d="M0 0h1" style="fill:red"/>')],
    ['a colour that is not ink', wrap('<path d="M0 0h1" stroke="red"/>')],
    ['single quoted attributes', wrap("<path d='M0 0h1'/>")],
    ['a path command that does not exist', wrap('<path d="M0 0X5 5"/>')],
    ['no viewBox', '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1"/></svg>'],
    ['nothing to draw', wrap('<g></g>')],
    ['a script', wrap('<script>alert(1)</script><path d="M0 0h1"/>')],
    ['an event handler', wrap('<path d="M0 0h1" onclick="x()"/>')],
    ['an external reference', wrap('<path d="M0 0h1" href="https://example.org/x"/>')],
    ['not an svg', '<html></html>'],
  ];
  for (const [what, svg] of refused) {
    assert.throws(() => parseSimpleSvg(svg), UnsupportedSvgError, `${what} must be refused`);
  }
});

test('normalizePathData spells out compact arcs and implicit repeats', () => {
  assert.equal(normalizePathData('M32 34a14 14 0 100-28 14 14 0 000 28z'),
    'M 32 34 a 14 14 0 1 0 0 -28 a 14 14 0 0 0 0 28 z');
  assert.equal(normalizePathData('M10,10 20,20 30 30l1 2 3 4h5v-6H9V8Z'),
    'M 10 10 L 20 20 L 30 30 l 1 2 l 3 4 h 5 v -6 H 9 V 8 Z');
  assert.equal(normalizePathData('M0 0c1.5-2 .5.5 3 4'), 'M 0 0 c 1.5 -2 0.5 0.5 3 4');
  for (const bad of ['M0 0X1', 'M0', 'a1 1 0 2 0 5 5', 'M0 0 L']) {
    assert.throws(() => normalizePathData(bad), UnsupportedSvgError, bad);
  }
});

test('drawing puts vector content on the page', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 200]);
  const before = doc.context.enumerateIndirectObjects().length;
  const variant = listThemes()[0].variants[0];
  drawSimpleSvg(page, parseSimpleSvg(readVariantSvg(variant)!), 20, 180, 60);
  const bytes = await doc.save();
  assert.ok(bytes.length > 0);
  assert.ok(doc.context.enumerateIndirectObjects().length >= before);
});

test('readVariantSvg refuses names that could leave the artwork folder', () => {
  for (const file of ['../manifest.json', '../../package.json', 'sub/dir.svg', '/etc/passwd', 'a..svg.txt', 'x.png']) {
    assert.equal(readVariantSvg({ variantId: 'x', file }), null, file);
  }
  assert.equal(readVariantSvg({ variantId: 'x', file: 'does-not-exist.svg' }), null);
});

const close = (a: Matrix, b: Matrix) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);

test('near-black prints as ink and white as paper; other colours are refused', () => {
  const p = parseSimpleSvg(wrap(
    '<g fill="#FFFFFF" stroke="#1A1A1A"><circle r="4"/><circle r="2" fill="#1a1a1a" stroke="white"/><circle r="1" fill="#fff" stroke="none"/></g>'));
  assert.deepEqual(p.shapes.map(s => [s.fill, s.stroke]), [['paper', 'ink'], ['ink', 'paper'], ['paper', null]]);
  assert.throws(() => parseSimpleSvg(wrap('<path d="M0 0h1" fill="#FF0000"/>')), UnsupportedSvgError);
});

test('title, desc and their text are skipped', () => {
  const p = parseSimpleSvg(wrap('<title>Bee</title><desc>A bee, drawn in lines.</desc><path d="M0 0h1"/>'));
  assert.equal(p.shapes.length, 1);
});

test('transforms are read in SVG order and compose down the tree', () => {
  assert.ok(close(parseTransform('translate(10 20)'), [1, 0, 0, 1, 10, 20]));
  assert.ok(close(parseTransform('scale(2)'), [2, 0, 0, 2, 0, 0]));
  // rotate(90 about (10, 0)) sends (20, 0) to (10, 10).
  const r = parseTransform('rotate(90 10 0)');
  assert.ok(Math.abs(r[0] * 20 + r[2] * 0 + r[4] - 10) < 1e-9 && Math.abs(r[1] * 20 + r[3] * 0 + r[5] - 10) < 1e-9);
  assert.ok(close(parseTransform('translate(5 0) scale(2)'), multiply([1, 0, 0, 1, 5, 0], [2, 0, 0, 2, 0, 0])));
  assert.ok(close(parseTransform('matrix(1,2,3,4,5,6)'), [1, 2, 3, 4, 5, 6]));
  const p = parseSimpleSvg(wrap('<g transform="translate(10 0)"><g transform="scale(2)"><path d="M0 0h1" transform="rotate(90)"/></g></g>'));
  assert.ok(close(p.shapes[0].matrix, multiply(multiply([1, 0, 0, 1, 10, 0], [2, 0, 0, 2, 0, 0]), parseTransform('rotate(90)'))));
  for (const bad of ['rotate(1 2)', 'skew(3)', 'translate(a)', 'scale(1) junk']) {
    assert.throws(() => parseTransform(bad), UnsupportedSvgError, bad);
  }
});

test('clipPath shapes are not drawn, and a clip is read in the user space of the element that uses it', () => {
  const p = parseSimpleSvg(wrap(
    '<path d="M0 0h1" clip-path="url(#late)"/>'
    + '<defs><clipPath id="c"><circle cx="32" cy="32" r="20"/></clipPath></defs>'
    + '<g clip-path="url(#c)" transform="translate(5 0)"><rect x="0" y="0" width="64" height="8" transform="rotate(8 32 4)"/></g>'
    + '<clipPath id="late"><rect width="4" height="4"/></clipPath>'));
  assert.equal(p.shapes.length, 2, 'only the two real shapes are drawn');
  assert.equal(p.shapes[0].clips[0].parts[0].d, 'M 0 0 h 4 v 4 h -4 z', 'a clipPath defined after its use is found');
  const [clipRect] = p.shapes[1].clips[0].parts;
  assert.ok(close(clipRect.matrix, [1, 0, 0, 1, 5, 0]), 'the group transform moves the clip too, as in a browser');
  assert.ok(close(p.shapes[1].matrix, multiply([1, 0, 0, 1, 5, 0], parseTransform('rotate(8 32 4)'))));
});

test('dash patterns and line ends are kept, and an odd dash list is doubled', () => {
  const p = parseSimpleSvg(wrap('<g stroke="#000" stroke-linecap="round" stroke-linejoin="round"><path d="M0 0h9" stroke-dasharray="10 12"/><path d="M0 0h9" stroke-dasharray="4"/><path d="M0 0h9"/></g>'));
  assert.deepEqual(p.shapes.map(s => s.dash), [[10, 12], [4, 4], null]);
  assert.deepEqual([p.shapes[0].lineCap, p.shapes[0].lineJoin], ['round', 'round']);
});

test('drawing writes clip, transform, white paint and dash operators into the page', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 200]);
  drawSimpleSvg(page, parseSimpleSvg(wrap(
    '<clipPath id="c"><circle cx="32" cy="32" r="20"/></clipPath>'
    + '<g clip-path="url(#c)"><rect width="64" height="8" fill="#FFFFFF" stroke="#1A1A1A" stroke-dasharray="3 2" transform="rotate(8 32 4)"/></g>')), 0, 200, 64);
  // The page's own operator list, before compression.
  const ops: string[] = (page as any).getContentStream().operators.map((o: any) => o.toString().trim());
  const names = ops.map(o => o.split(/\s+/).pop());
  assert.ok(names.includes('W') && names.includes('n'), 'a clip is set');
  assert.ok(names.filter(n => n === 'cm').length >= 2, 'the viewBox and the shape are transformed');
  assert.ok(ops.some(o => /^1 1 1 rg$/.test(o)), 'white fill is painted');
  assert.ok(ops.some(o => /^\[3 2\] 0 d$/.test(o)), 'the dash pattern is set');
  assert.equal(names[names.length - 1], 'Q', 'the graphics state is restored');
});
