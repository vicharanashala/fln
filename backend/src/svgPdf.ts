// Draws the printable question artwork straight into a PDF page.
//
// The artwork in svg-library/ is deliberately plain (validateSvgMarkup rejects
// scripts, external references and foreignObject). So instead of opening a
// headless browser to rasterise it, this reads the shapes it uses and draws
// them as PDF vector paths: nothing is executed, the result is sharp at any
// print size, and it is fast.
//
// It follows the browser's reading of the same markup, because the drawings
// were approved from a browser render: transforms compose down the tree, a
// clip-path is read in the user space of the element that references it, and
// white paint covers what was drawn before it.
//
// It is strict on purpose. A shape, attribute or colour it does not understand
// throws UnsupportedSvgError, so a new kind of artwork fails loudly the day
// someone adds it, instead of printing a worksheet with a missing or wrong
// picture.

import {
  PDFPage, PDFOperator, LineCapStyle, LineJoinStyle, rgb,
  clip, concatTransformationMatrix, drawSvgPath, endPath, fill, fillAndStroke, popGraphicsState,
  pushGraphicsState, setDashPattern, setFillingColor, setLineCap, setLineJoin, setLineWidth,
  setStrokingColor, stroke,
} from 'pdf-lib';
import { validateSvgMarkup } from './svgAssetCatalog';

export class UnsupportedSvgError extends Error {}

/** `ink` prints black; `paper` prints opaque white, hiding whatever is underneath. */
export type Paint = 'ink' | 'paper';

/** A 2D affine matrix [a, b, c, d, e, f], as in SVG and PDF. */
export type Matrix = [number, number, number, number, number, number];

export interface SvgClip {
  /** Clip outlines, each in its own coordinate system given by `matrix` (viewBox units). */
  parts: { d: string; matrix: Matrix }[];
}

export interface SvgShape {
  /** Path data in the shape's own coordinate system (y down), already spelled out by normalizePathData. */
  d: string;
  fill: Paint | null;
  stroke: Paint | null;
  /** In the shape's own units: the matrix scales it like the outline. */
  strokeWidth: number;
  /** From the shape's own coordinates to viewBox coordinates. */
  matrix: Matrix;
  /** Every clip that applies, outermost first; the visible area is their intersection. */
  clips: SvgClip[];
  dash: number[] | null;
  lineCap: 'butt' | 'round' | 'square';
  lineJoin: 'miter' | 'round' | 'bevel';
}

export interface ParsedSvg {
  viewBox: { minX: number; minY: number; width: number; height: number };
  shapes: SvgShape[];
}

interface Style {
  fill: Paint | null;
  stroke: Paint | null;
  strokeWidth: number;
  matrix: Matrix;
  /** Clip references collected so far: the id and the user space it is read in. */
  clipRefs: { id: string; matrix: Matrix }[];
  dash: number[] | null;
  lineCap: SvgShape['lineCap'];
  lineJoin: SvgShape['lineJoin'];
  /** Inside <defs> nothing is drawn; inside <clipPath> shapes become clip outlines. */
  context: 'draw' | 'defs' | 'clip';
  clipId: string | null;
}

const GRAPHICS = new Set(['path', 'circle', 'ellipse', 'rect']);
/** Elements whose text content is a label, not drawing; they are passed over. */
const LABELS = new Set(['title', 'desc']);
const KNOWN_TAGS = new Set(['svg', 'g', 'defs', 'clipPath', ...LABELS, ...GRAPHICS]);
const KNOWN_ATTRS = new Set([
  'xmlns', 'viewBox', 'width', 'height', 'role', 'aria-label', 'class', 'id',
  'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray',
  'transform', 'clip-path',
  'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y',
]);

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** The matrix that applies `inner` first, then `outer` (SVG's "outer inner" order). */
export function multiply(outer: Matrix, inner: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = outer;
  const [a2, b2, c2, d2, e2, f2] = inner;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

function invert(m: Matrix): Matrix | null {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-12) return null;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

/** Read an SVG transform list such as "translate(10 20) rotate(30 5 5) scale(2)". */
export function parseTransform(value: string): Matrix {
  const re = /\s*([a-zA-Z]+)\s*\(([^)]*)\)\s*,?/g;
  let m: RegExpExecArray | null;
  let result: Matrix = IDENTITY;
  let consumed = 0;
  while ((m = re.exec(value))) {
    if (m.index !== consumed) break;
    consumed = re.lastIndex;
    const name = m[1];
    const args = m[2].trim() === '' ? [] : m[2].trim().split(/[\s,]+/).map(Number);
    if (args.some(n => !Number.isFinite(n))) throw new UnsupportedSvgError(`transform has a bad number: ${value}`);
    const count = (...allowed: number[]) => {
      if (!allowed.includes(args.length)) throw new UnsupportedSvgError(`${name}() takes ${allowed.join(' or ')} numbers: ${value}`);
    };
    let t: Matrix;
    if (name === 'matrix') {
      count(6);
      t = args as Matrix;
    } else if (name === 'translate') {
      count(1, 2);
      t = [1, 0, 0, 1, args[0], args[1] ?? 0];
    } else if (name === 'scale') {
      count(1, 2);
      t = [args[0], 0, 0, args[1] ?? args[0], 0, 0];
    } else if (name === 'rotate') {
      count(1, 3);
      const rad = (args[0] * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      t = [cos, sin, -sin, cos, 0, 0];
      if (args.length === 3) {
        const [, cx, cy] = args;
        t = multiply(multiply([1, 0, 0, 1, cx, cy], t), [1, 0, 0, 1, -cx, -cy]);
      }
    } else if (name === 'skewX') {
      count(1);
      t = [1, 0, Math.tan((args[0] * Math.PI) / 180), 1, 0, 0];
    } else if (name === 'skewY') {
      count(1);
      t = [1, Math.tan((args[0] * Math.PI) / 180), 0, 1, 0, 0];
    } else {
      throw new UnsupportedSvgError(`transform not supported: ${name}()`);
    }
    result = multiply(result, t);
  }
  if (value.slice(consumed).trim() !== '') throw new UnsupportedSvgError(`transform could not be read: ${value}`);
  return result;
}

function num(value: string | undefined, what: string, fallback?: number): number {
  if (value === undefined) {
    if (fallback !== undefined) return fallback;
    throw new UnsupportedSvgError(`missing ${what}`);
  }
  const n = Number(value);
  if (!Number.isFinite(n)) throw new UnsupportedSvgError(`${what} is not a number: ${value}`);
  return n;
}

function attrsOf(source: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([A-Za-z_:][\w:.-]*)\s*=\s*"([^"]*)"/g;
  let m: RegExpExecArray | null;
  let consumed = '';
  while ((m = re.exec(source))) {
    out[m[1]] = m[2];
    consumed += m[0];
  }
  // Anything left that is not whitespace was an attribute we could not read
  // (single quotes, no quotes, a bare flag).
  if (source.replace(re, '').replace(/[\s/]/g, '').length > 0) {
    throw new UnsupportedSvgError(`unreadable attributes: ${source.trim().slice(0, 60)}`);
  }
  for (const name of Object.keys(out)) {
    if (!KNOWN_ATTRS.has(name)) throw new UnsupportedSvgError(`attribute not supported: ${name}`);
  }
  return out;
}

function circleToPath(cx: number, cy: number, rx: number, ry: number): string {
  return `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0z`;
}

function rectToPath(x: number, y: number, w: number, h: number, rx: number, ry: number): string {
  rx = Math.min(rx, w / 2);
  ry = Math.min(ry, h / 2);
  if (rx <= 0 || ry <= 0) return `M${x} ${y}h${w}v${h}h${-w}z`;
  return `M${x + rx} ${y}h${w - 2 * rx}a${rx} ${ry} 0 0 1 ${rx} ${ry}v${h - 2 * ry}`
    + `a${rx} ${ry} 0 0 1 ${-rx} ${ry}h${-(w - 2 * rx)}a${rx} ${ry} 0 0 1 ${-rx} ${-ry}`
    + `v${-(h - 2 * ry)}a${rx} ${ry} 0 0 1 ${rx} ${-ry}z`;
}

/**
 * Black, near-black greys (the library draws in #1A1A1A) and white are the only
 * printable colours. Anything else is refused: the sheets are printed in one ink.
 */
function paintOf(value: string, what: string): Paint | null {
  const v = value.trim().toLowerCase();
  if (v === 'none') return null;
  if (v === 'black' || v === 'currentcolor') return 'ink';
  if (v === 'white') return 'paper';
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].split('').map(ch => ch + ch).join('') : hex[1];
    const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (luma < 0.2) return 'ink';
    if (luma > 0.98) return 'paper';
  }
  throw new UnsupportedSvgError(`${what} colour not supported: ${value}`);
}

function dashOf(value: string): number[] | null {
  const v = value.trim();
  if (v === 'none') return null;
  const parts = v.split(/[\s,]+/).map(Number);
  if (parts.length === 0 || parts.some(n => !Number.isFinite(n) || n < 0)) {
    throw new UnsupportedSvgError(`stroke-dasharray could not be read: ${value}`);
  }
  if (parts.every(n => n === 0)) return null;
  // SVG repeats an odd-length list to make it even.
  return parts.length % 2 === 1 ? [...parts, ...parts] : parts;
}

function oneOf<T extends string>(value: string, allowed: readonly T[], what: string): T {
  const v = value.trim() as T;
  if (!allowed.includes(v)) throw new UnsupportedSvgError(`${what} not supported: ${value}`);
  return v;
}

const ROOT_STYLE: Style = {
  fill: 'ink', stroke: null, strokeWidth: 1, matrix: IDENTITY, clipRefs: [], dash: null,
  lineCap: 'butt', lineJoin: 'miter', context: 'draw', clipId: null,
};

export function parseSimpleSvg(svg: string): ParsedSvg {
  const invalid = validateSvgMarkup(svg);
  if (invalid) throw new UnsupportedSvgError(invalid);

  const body = svg.replace(/<!--[\s\S]*?-->/g, '');
  const tagRe = /<(\/?)([A-Za-z][\w:-]*)([^>]*)>/g;
  // Shapes keep the ids of their clips until the end, because a clipPath may be defined after its first use.
  const drawn: { shape: Omit<SvgShape, 'clips'>; clipRefs: Style['clipRefs'] }[] = [];
  const clipParts = new Map<string, { d: string; matrix: Matrix }[]>();
  const stack: Style[] = [];
  let viewBox: ParsedSvg['viewBox'] | null = null;
  let m: RegExpExecArray | null;

  while ((m = tagRe.exec(body))) {
    const closing = m[1] === '/';
    const tag = m[2];
    if (!KNOWN_TAGS.has(tag)) throw new UnsupportedSvgError(`element not supported: <${tag}>`);
    if (closing) {
      stack.pop();
      continue;
    }
    const selfClosing = /\/\s*$/.test(m[3]);
    const attrs = attrsOf(m[3]);
    const parent = stack[stack.length - 1] ?? ROOT_STYLE;
    const own = attrs.transform !== undefined ? parseTransform(attrs.transform) : IDENTITY;
    const matrix = multiply(parent.matrix, own);
    const style: Style = {
      fill: attrs.fill !== undefined ? paintOf(attrs.fill, 'fill') : parent.fill,
      stroke: attrs.stroke !== undefined ? paintOf(attrs.stroke, 'stroke') : parent.stroke,
      strokeWidth: attrs['stroke-width'] !== undefined ? num(attrs['stroke-width'], 'stroke-width') : parent.strokeWidth,
      matrix,
      clipRefs: parent.clipRefs,
      dash: attrs['stroke-dasharray'] !== undefined ? dashOf(attrs['stroke-dasharray']) : parent.dash,
      lineCap: attrs['stroke-linecap'] !== undefined ? oneOf(attrs['stroke-linecap'], ['butt', 'round', 'square'] as const, 'stroke-linecap') : parent.lineCap,
      lineJoin: attrs['stroke-linejoin'] !== undefined ? oneOf(attrs['stroke-linejoin'], ['miter', 'round', 'bevel'] as const, 'stroke-linejoin') : parent.lineJoin,
      context: parent.context,
      clipId: parent.clipId,
    };
    if (attrs['clip-path'] !== undefined) {
      if (parent.context === 'clip') throw new UnsupportedSvgError('a clip-path inside a clipPath is not supported');
      const ref = /^\s*url\(\s*#([\w.-]+)\s*\)\s*$/.exec(attrs['clip-path']);
      if (!ref) throw new UnsupportedSvgError(`clip-path could not be read: ${attrs['clip-path']}`);
      // Read in the referencing element's own user space, its transform included, as a browser does.
      style.clipRefs = [...parent.clipRefs, { id: ref[1], matrix }];
    }

    if (LABELS.has(tag)) {
      // Label text is skipped by the tag scanner; nothing inside a label is drawn.
      style.context = 'defs';
    } else if (tag === 'defs') {
      style.context = 'defs';
    } else if (tag === 'clipPath') {
      if (!attrs.id) throw new UnsupportedSvgError('clipPath without an id');
      if (attrs.transform !== undefined) throw new UnsupportedSvgError('a transform on a clipPath is not supported');
      style.context = 'clip';
      style.clipId = attrs.id;
      // Clip outlines are measured from the user space of the referencing element, not from here.
      style.matrix = IDENTITY;
      if (!clipParts.has(attrs.id)) clipParts.set(attrs.id, []);
    } else if (tag === 'svg') {
      const vb = (attrs.viewBox ?? '').trim().split(/[\s,]+/).map(Number);
      if (vb.length !== 4 || vb.some(v => !Number.isFinite(v)) || vb[2] <= 0 || vb[3] <= 0) {
        throw new UnsupportedSvgError('svg needs a usable viewBox');
      }
      viewBox = { minX: vb[0], minY: vb[1], width: vb[2], height: vb[3] };
    } else if (GRAPHICS.has(tag)) {
      let d: string;
      if (tag === 'path') {
        if (!attrs.d) throw new UnsupportedSvgError('path without d');
        d = attrs.d;
      } else if (tag === 'circle') {
        const r = num(attrs.r, 'circle r');
        d = circleToPath(num(attrs.cx, 'cx', 0), num(attrs.cy, 'cy', 0), r, r);
      } else if (tag === 'ellipse') {
        d = circleToPath(num(attrs.cx, 'cx', 0), num(attrs.cy, 'cy', 0), num(attrs.rx, 'ellipse rx'), num(attrs.ry, 'ellipse ry'));
      } else {
        const rxRaw = attrs.rx !== undefined ? num(attrs.rx, 'rx') : undefined;
        const ryRaw = attrs.ry !== undefined ? num(attrs.ry, 'ry') : undefined;
        const rx = rxRaw ?? ryRaw ?? 0;
        const ry = ryRaw ?? rxRaw ?? 0;
        d = rectToPath(num(attrs.x, 'x', 0), num(attrs.y, 'y', 0), num(attrs.width, 'rect width'), num(attrs.height, 'rect height'), rx, ry);
      }
      const normalized = normalizePathData(d);
      if (style.context === 'clip') {
        const parts = clipParts.get(style.clipId!)!;
        if (parts.length > 0) throw new UnsupportedSvgError(`clipPath #${style.clipId} has more than one shape; use one outline`);
        parts.push({ d: normalized, matrix: style.matrix });
      } else if (style.context === 'draw') {
        drawn.push({
          shape: {
            d: normalized, fill: style.fill, stroke: style.stroke, strokeWidth: style.strokeWidth,
            matrix: style.matrix, dash: style.dash, lineCap: style.lineCap, lineJoin: style.lineJoin,
          },
          clipRefs: style.clipRefs,
        });
      }
    }
    if (!selfClosing) stack.push(style);
  }
  if (!viewBox) throw new UnsupportedSvgError('no <svg> element');

  const shapes: SvgShape[] = drawn.map(({ shape, clipRefs }) => ({
    ...shape,
    clips: clipRefs.map(ref => {
      const parts = clipParts.get(ref.id);
      if (!parts) throw new UnsupportedSvgError(`clip-path refers to a missing clipPath: #${ref.id}`);
      return { parts: parts.map(p => ({ d: p.d, matrix: multiply(ref.matrix, p.matrix) })) };
    }),
  }));
  if (shapes.length === 0) throw new UnsupportedSvgError('no drawable shapes');
  return { viewBox, shapes };
}


const PARAMS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;

/**
 * Rewrite path data with every number and flag separated by a space.
 *
 * SVG lets an arc's two flags run into the next number ("a14 14 0 100-28" means
 * "a14 14 0 1 0 0 -28"), and the PDF library reads that wrongly: a circle came
 * out as a small leaf. Spelling the data out removes the ambiguity. Repeated
 * parameter groups ("l1 2 3 4") become one command each, and anything that is
 * not a known path command throws.
 */
export function normalizePathData(d: string): string {
  const out: string[] = [];
  let i = 0;
  const skip = () => { while (i < d.length && /[\s,]/.test(d[i])) i++; };
  const readNumber = (): string => {
    skip();
    const m = NUMBER.exec(d.slice(i));
    if (!m) throw new UnsupportedSvgError(`bad number in path near: ${d.slice(i, i + 12)}`);
    i += m[0].length;
    return String(Number(m[0]));
  };
  const readFlag = (): string => {
    skip();
    if (d[i] !== '0' && d[i] !== '1') throw new UnsupportedSvgError(`bad arc flag in path near: ${d.slice(i, i + 12)}`);
    return d[i++];
  };
  skip();
  while (i < d.length) {
    const cmd = d[i++];
    const upper = cmd.toUpperCase();
    if (!(upper in PARAMS)) throw new UnsupportedSvgError(`path command not supported: ${cmd}`);
    if (upper === 'Z') { out.push(cmd); skip(); continue; }
    let first = true;
    do {
      let command = cmd;
      // After the first pair, extra pairs of M/m are implicit lineto commands.
      if (!first && upper === 'M') command = cmd === 'M' ? 'L' : 'l';
      const nums: string[] = [];
      for (let k = 0; k < PARAMS[upper]; k++) {
        nums.push(upper === 'A' && (k === 3 || k === 4) ? readFlag() : readNumber());
      }
      out.push(`${command} ${nums.join(' ')}`);
      first = false;
      skip();
    } while (i < d.length && /[+\-.\d]/.test(d[i]));
  }
  return out.join(' ');
}

const INK = rgb(0.067, 0.067, 0.067);
const PAPER = rgb(1, 1, 1);
const colourOf = (p: Paint) => (p === 'ink' ? INK : PAPER);

const LINE_CAP = { butt: LineCapStyle.Butt, round: LineCapStyle.Round, square: LineCapStyle.Projecting } as const;
const LINE_JOIN = { miter: LineJoinStyle.Miter, round: LineJoinStyle.Round, bevel: LineJoinStyle.Bevel } as const;

/** Path-construction operators: move, line, curve, close and rectangle. */
const PATH_OPERATORS = new Set(['m', 'l', 'c', 'v', 'y', 'h', 're']);

/**
 * The bare path-construction operators for SVG path data, with no painting and
 * no coordinate change of their own. pdf-lib only exposes its SVG path reader
 * wrapped in a full draw operation, so this keeps the path part of that and
 * drops the rest; the arc-to-curve conversion stays pdf-lib's tested one.
 */
function pathOperators(d: string): PDFOperator[] {
  return drawSvgPath(d, { x: 0, y: 0, scale: 1 } as Parameters<typeof drawSvgPath>[1]).filter(op => {
    const parts = op.toString().trim().split(/\s+/);
    return PATH_OPERATORS.has(parts[parts.length - 1]);
  });
}

const cm = (m: Matrix) => concatTransformationMatrix(...m);

/**
 * Draw an artwork inside a square whose top-left corner is (x, yTop), `size`
 * points wide. PDF y grows upward, so the square covers yTop - size .. yTop.
 *
 * Each shape is drawn in its own graphics state: the viewBox is mapped onto the
 * square, every clip is set in its own coordinates, and the shape is painted in
 * its coordinates, so stroke widths and dashes scale with the drawing.
 */
export function drawSimpleSvg(page: PDFPage, parsed: ParsedSvg, x: number, yTop: number, size: number): void {
  const { minX, minY, width, height } = parsed.viewBox;
  const scale = size / Math.max(width, height);
  // viewBox (y down) to page (y up).
  const base: Matrix = [scale, 0, 0, -scale, x - minX * scale, yTop + minY * scale];
  for (const shape of parsed.shapes) {
    const paintFill = shape.fill;
    const paintStroke = shape.stroke && shape.strokeWidth > 0 ? shape.stroke : null;
    if (!paintFill && !paintStroke) continue;
    const back = invert(shape.matrix);
    if (!back) continue; // Collapsed to nothing by its transform: there is nothing to see.

    // An empty clip, or one squashed flat by its transform, leaves nothing visible.
    if (shape.clips.some(c => c.parts.length === 0 || !invert(c.parts[0].matrix))) continue;

    const ops: PDFOperator[] = [pushGraphicsState(), cm(base)];
    for (const c of shape.clips) {
      // One clip after another is their intersection. The coordinate change has
      // to come before and after the outline: PDF forbids it inside a path.
      const part = c.parts[0];
      ops.push(cm(part.matrix), ...pathOperators(part.d), clip(), endPath(), cm(invert(part.matrix)!));
    }
    ops.push(cm(shape.matrix));
    if (paintFill) ops.push(setFillingColor(colourOf(paintFill)));
    if (paintStroke) {
      ops.push(
        setStrokingColor(colourOf(paintStroke)),
        setLineWidth(shape.strokeWidth),
        setLineCap(LINE_CAP[shape.lineCap]),
        setLineJoin(LINE_JOIN[shape.lineJoin]),
        setDashPattern(shape.dash ?? [], 0),
      );
    }
    ops.push(...pathOperators(shape.d));
    ops.push(paintFill && paintStroke ? fillAndStroke() : paintFill ? fill() : stroke());
    ops.push(popGraphicsState());
    page.pushOperators(...ops);
  }
}
