/**
 * Draws a resolved layout (Template Builder) onto a pdf-lib page.
 *
 * The worksheet PDFs are drawn directly with pdf-lib, not rendered from HTML,
 * so a layout needs its own drawer. Two passes, same arithmetic: `measureLayout`
 * tells the page planner how tall the question is, `drawLayout` draws it. Both
 * go through `blockGeometry`, so the measured height and the drawn height can
 * never disagree and a question never runs past the footer.
 *
 * Output is greyscale on purpose: worksheets are photocopied.
 */

import { rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { ResolvedBlock, ResolvedLayout } from './types/layoutTemplate';
import { drawSimpleSvg, parseSimpleSvg, type ParsedSvg } from './svgPdf';
import { readVariantSvg } from './svgAssetCatalog';
import { MIN_ANSWER_BOX_HEIGHT_PT } from './config/worksheetLayoutRules';

export interface LayoutFonts {
  /** Picks a font that can draw `text` (Devanagari needs its own). */
  fontFor: (text: string, bold?: boolean) => PDFFont;
}

const INK = rgb(0.12, 0.12, 0.12);
const LINE = rgb(0.45, 0.45, 0.45);
const RULE = rgb(0.82, 0.82, 0.82);
/** Shaded parts of a figure: dark enough to survive a photocopy. */
const SHADE = rgb(0.72, 0.72, 0.72);

/**
 * The one design for every question made in the Template Builder, on papers and
 * worksheets alike. Sizes are points. Text is never below the 18 pt a young
 * child needs, and a writing box is never below the 58 pt (20 mm) agreed in the
 * Balvatika worksheet review.
 */
const TEXT_SIZE = { sm: 18, md: 18, lg: 24 } as const;
const BODY = 18;
const NUMBER_SIZE = { md: 20, lg: 28 } as const;
const PICTURE_SIZE = { sm: 34, md: 46, lg: 72 } as const;
const PICTURE_GAP = 4;
const ROW_GAP = 8;
const COL_GAP = 8;
const LINE_HEIGHT = 1.25;
const BOX = { w: 60, h: MIN_ANSWER_BOX_HEIGHT_PT };
const WIDE_BOX = { w: 96, h: BOX.h };
/** A box to draw in. */
const DRAWING_BOX = { w: 130, h: 100 };
const OPTION_HEIGHT = 30;
const OPTION_INDENT = 24;
const BLANK_WIDTH = 64;
const BLANK_LINE_HEIGHT = 44;
const MATCH_ROW_HEIGHT = 40;
/** The empty middle of a matching question, where the child draws. Nothing is printed in it. */
const MATCH_GAP_SHARE = 0.4;
const MM = 72 / 25.4;
/** Question numbers stand in their own column, so every question starts at the same place. */
const NUMBER_COLUMN = 48;

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) <= maxWidth || !line) line = next;
    else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  return lines;
}

/** pdf-lib's standard fonts cannot encode some characters; swap the common ones so a draw never throws. */
function safe(text: string): string {
  return String(text ?? '').replace(/[–—−]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
}

const svgCache = new Map<string, ParsedSvg | null>();
function parsedPicture(block: Pick<Extract<ResolvedBlock, { type: 'picture' }>, 'variant' | 'svg'>): ParsedSvg | null {
  if (!block.variant) return null;
  const key = block.variant.file;
  if (!svgCache.has(key)) {
    let parsed: ParsedSvg | null = null;
    try {
      const markup = block.svg ?? readVariantSvg(block.variant);
      parsed = markup ? parseSimpleSvg(markup) : null;
    } catch {
      parsed = null; // Unsupported SVG features: fall back to plain circles below.
    }
    svgCache.set(key, parsed);
  }
  return svgCache.get(key) ?? null;
}

interface Geometry { height: number; draw: (page: PDFPage, x: number, yTop: number) => void }

const boxSize = (b: { drawing?: boolean; wide?: boolean }) => (b.drawing ? DRAWING_BOX : b.wide ? WIDE_BOX : BOX);

const optionText = (options: string[]) => options.map((o, i) => `${String.fromCharCode(65 + i)})  ${safe(o)}`);

/** How many options stand side by side: all of them, two, or one, whichever is the most that fits. */
function optionColumns(options: string[], width: number, fonts: LayoutFonts): number {
  const widest = Math.max(0, ...optionText(options).map(o => fonts.fontFor(o).widthOfTextAtSize(o, BODY))) + OPTION_INDENT + 10;
  return [options.length, 2, 1].find(n => widest * n <= width) ?? 1;
}

/** Words and blanks of a fill-in line, broken into lines. A null is a blank. */
function blankLines(parts: string[], font: PDFFont, width: number): { word: string | null; x: number }[][] {
  const words = parts.flatMap((part, i) => [...(i > 0 ? [null] : []), ...safe(part).split(/\s+/).filter(Boolean)]);
  const space = font.widthOfTextAtSize(' ', BODY) + 2;
  const lines: { word: string | null; x: number }[][] = [[]];
  let x = 0;
  for (const word of words) {
    const w = word === null ? BLANK_WIDTH : font.widthOfTextAtSize(word, BODY);
    if (x > 0 && x + w > width) { lines.push([]); x = 0; }
    lines[lines.length - 1].push({ word, x });
    // A comma or full stop after a blank stays next to it.
    x += w + space;
  }
  return lines;
}

function blockGeometry(block: ResolvedBlock, width: number, fonts: LayoutFonts): Geometry {
  switch (block.type) {
    case 'text': {
      const size = TEXT_SIZE[block.size] ?? BODY;
      const text = safe(block.text);
      const font = fonts.fontFor(text, block.bold);
      const lines = wrap(text, font, size, width);
      const lh = size * LINE_HEIGHT;
      return {
        height: lines.length * lh,
        draw: (page, x, yTop) => lines.forEach((ln, i) => {
          const w = font.widthOfTextAtSize(ln, size);
          const dx = block.align === 'center' ? (width - w) / 2 : block.align === 'right' ? width - w : 0;
          page.drawText(ln, { x: x + Math.max(0, dx), y: yTop - size * 0.9 - i * lh, size, font, color: INK });
        }),
      };
    }
    case 'number': {
      const size = NUMBER_SIZE[block.size] ?? NUMBER_SIZE.lg;
      const text = safe(block.value);
      const font = fonts.fontFor(text, true);
      const tw = font.widthOfTextAtSize(text, size);
      const h = size + 14;
      return {
        height: h,
        draw: (page, x, yTop) => {
          if (block.boxed) page.drawRectangle({ x, y: yTop - h, width: tw + 18, height: h, borderColor: LINE, borderWidth: 1 });
          page.drawText(text, { x: x + 9, y: yTop - h + 7 + size * 0.14, size, font, color: INK });
        },
      };
    }
    case 'picture': {
      const s = PICTURE_SIZE[block.size] ?? PICTURE_SIZE.md;
      const step = s + PICTURE_GAP;
      const fit = Math.max(1, Math.floor((width + PICTURE_GAP) / step));
      const cols = Math.max(1, Math.min(block.perRow, fit));
      const rows = Math.ceil(block.count / cols);
      const parsed = parsedPicture(block);
      return {
        height: Math.max(0, rows * step - PICTURE_GAP),
        draw: (page, x, yTop) => {
          for (let i = 0; i < block.count; i++) {
            const cx = x + (i % cols) * step;
            const cy = yTop - Math.floor(i / cols) * step;
            if (parsed) drawSimpleSvg(page, parsed, cx, cy, s);
            else page.drawEllipse({ x: cx + s / 2, y: cy - s / 2, xScale: s / 2 - 1, yScale: s / 2 - 1, borderColor: LINE, borderWidth: 1 });
          }
        },
      };
    }
    case 'answerBox': {
      const label = safe(block.label);
      const font = fonts.fontFor(label);
      const lw = label ? font.widthOfTextAtSize(label, BODY) + 8 : 0;
      const box = boxSize(block);
      return {
        height: box.h,
        draw: (page, x, yTop) => {
          if (label) page.drawText(label, { x, y: yTop - box.h / 2 - BODY * 0.35, size: BODY, font, color: INK });
          for (let i = 0; i < block.boxes; i++) {
            page.drawRectangle({ x: x + lw + i * (box.w + 4), y: yTop - box.h, width: box.w, height: box.h, borderColor: INK, borderWidth: 1.2 });
          }
        },
      };
    }
    case 'mcq': {
      const opts = optionText(block.options);
      const cols = optionColumns(block.options, width, fonts);
      return {
        height: Math.ceil(opts.length / cols) * OPTION_HEIGHT,
        draw: (page, x, yTop) => opts.forEach((o, i) => {
          const ox = x + (i % cols) * (width / cols);
          const middle = yTop - (Math.floor(i / cols) + 0.5) * OPTION_HEIGHT;
          page.drawCircle({ x: ox + 9, y: middle, size: 8, borderColor: INK, borderWidth: 1.1 });
          page.drawText(o, { x: ox + OPTION_INDENT, y: middle - BODY * 0.35, size: BODY, font: fonts.fontFor(o), color: INK });
        }),
      };
    }
    case 'pictureChoice': {
      const n = Math.max(1, block.options.length);
      const colW = width / n;
      const sizes = block.options.map(o => {
        const step = PICTURE_SIZE[o.size] + PICTURE_GAP;
        // Up to 5 in a row, as on a ten frame, so a group is easy to count.
        const fit = Math.max(1, Math.min(5, o.count, Math.floor((colW - 12 + PICTURE_GAP) / step)));
        const cols = o.count === 4 && fit === 3 ? 2 : fit;
        return { step, cols, height: Math.ceil(o.count / cols) * step - PICTURE_GAP };
      });
      const tallest = Math.max(0, ...sizes.map(s => s.height));
      return {
        height: tallest + OPTION_HEIGHT + 4,
        draw: (page, x, yTop) => block.options.forEach((o, i) => {
          const { step, cols, height } = sizes[i];
          const ox = x + i * colW;
          const parsed = parsedPicture({ variant: o.variant, svg: o.svg });
          for (let k = 0; k < o.count; k++) {
            if (parsed) drawSimpleSvg(page, parsed, ox + (k % cols) * step, yTop - (tallest - height) - Math.floor(k / cols) * step, PICTURE_SIZE[o.size]);
          }
          const middle = yTop - tallest - 4 - OPTION_HEIGHT / 2;
          const letter = `${String.fromCharCode(65 + i)})`;
          page.drawCircle({ x: ox + 10, y: middle, size: 9, borderColor: INK, borderWidth: 1.2 });
          page.drawText(letter, { x: ox + OPTION_INDENT + 2, y: middle - BODY * 0.35, size: BODY, font: fonts.fontFor(letter), color: INK });
        }),
      };
    }
    case 'figure':
      return {
        height: block.height + 6,
        draw: (page, x, yTop) => {
          const top = yTop - 3;
          for (const m of block.marks) {
            switch (m.k) {
              case 'line': page.drawLine({ start: { x: x + m.x1, y: top - m.y1 }, end: { x: x + m.x2, y: top - m.y2 }, thickness: m.w, color: INK }); break;
              case 'rect': page.drawRectangle({ x: x + m.x, y: top - m.y - m.height, width: m.width, height: m.height, borderColor: INK, borderWidth: 1.2, ...(m.fill ? { color: SHADE } : {}) }); break;
              case 'circle': page.drawCircle({ x: x + m.x, y: top - m.y, size: m.r, ...(m.fill === 'ink' ? { color: INK } : { borderColor: INK, borderWidth: 1.4 }) }); break;
              case 'area': page.drawSvgPath(m.d, { x, y: top, color: SHADE, borderColor: INK, borderWidth: 0.6 }); break;
              case 'text': {
                const t = safe(m.text);
                const font = fonts.fontFor(t, m.bold);
                page.drawText(t, { x: x + m.x - font.widthOfTextAtSize(t, m.size) / 2, y: top - m.y, size: m.size, font, color: INK });
              }
            }
          }
        },
      };
    case 'trueFalse': {
      const text = safe(block.statement);
      const font = fonts.fontFor(text);
      const lines = wrap(text, font, BODY, width);
      const lh = BODY * LINE_HEIGHT;
      return {
        height: lines.length * lh + OPTION_HEIGHT,
        draw: (page, x, yTop) => {
          lines.forEach((ln, i) => page.drawText(ln, { x, y: yTop - BODY * 0.9 - i * lh, size: BODY, font, color: INK }));
          const middle = yTop - lines.length * lh - OPTION_HEIGHT / 2;
          (['True', 'False'] as const).forEach((label, i) => {
            const ox = x + i * 120;
            page.drawCircle({ x: ox + 9, y: middle, size: 8, borderColor: INK, borderWidth: 1.1 });
            page.drawText(label, { x: ox + OPTION_INDENT, y: middle - BODY * 0.35, size: BODY, font: fonts.fontFor(label), color: INK });
          });
        },
      };
    }
    case 'match': {
      const n = Math.max(block.left.length, block.right.length);
      const colW = (width * (1 - MATCH_GAP_SHARE)) / 2;
      return {
        height: n * MATCH_ROW_HEIGHT,
        draw: (page, x, yTop) => {
          for (let i = 0; i < n; i++) {
            const middle = yTop - (i + 0.5) * MATCH_ROW_HEIGHT;
            const y = middle - BODY * 0.35;
            const l = block.left[i] != null ? `${i + 1}.  ${safe(block.left[i])}` : '';
            const r = block.right[i] != null ? `${String.fromCharCode(65 + i)}.  ${safe(block.right[i])}` : '';
            // One dot at the inner edge of each column: where a line starts and where it ends.
            if (l) { page.drawText(l, { x, y, size: BODY, font: fonts.fontFor(l), color: INK }); page.drawCircle({ x: x + colW, y: middle, size: 3, color: INK }); }
            if (r) { page.drawCircle({ x: x + width - colW, y: middle, size: 3, color: INK }); page.drawText(r, { x: x + width - colW + 14, y, size: BODY, font: fonts.fontFor(r), color: INK }); }
          }
        },
      };
    }
    case 'fillBlank': {
      const font = fonts.fontFor(safe(block.parts.join(' ')));
      const lines = blankLines(block.parts, font, width);
      return {
        height: lines.length * BLANK_LINE_HEIGHT,
        draw: (page, x, yTop) => lines.forEach((line, i) => {
          const y = yTop - (i + 1) * BLANK_LINE_HEIGHT + 10;
          for (const { word, x: dx } of line) {
            if (word === null) page.drawLine({ start: { x: x + dx, y: y - 3 }, end: { x: x + dx + BLANK_WIDTH, y: y - 3 }, thickness: 1.2, color: INK });
            else page.drawText(word, { x: x + dx, y, size: BODY, font, color: INK });
          }
        }),
      };
    }
    case 'arrange': {
      const items = block.items.map(safe);
      const cell = { w: Math.min(BOX.w, (width + 4) / Math.max(1, items.length) - 4), h: 40 };
      return {
        height: cell.h + 8 + BOX.h,
        draw: (page, x, yTop) => items.forEach((it, i) => {
          const bx = x + i * (cell.w + 4);
          page.drawRectangle({ x: bx, y: yTop - cell.h, width: cell.w, height: cell.h, color: rgb(0.95, 0.95, 0.95), borderColor: LINE, borderWidth: 0.8 });
          const f = fonts.fontFor(it);
          page.drawText(it, { x: bx + Math.max(2, (cell.w - f.widthOfTextAtSize(it, BODY)) / 2), y: yTop - cell.h / 2 - BODY * 0.35, size: BODY, font: f, color: INK });
          page.drawRectangle({ x: bx, y: yTop - cell.h - 8 - BOX.h, width: cell.w, height: BOX.h, borderColor: INK, borderWidth: 1.2 });
        }),
      };
    }
    case 'spacer':
      return { height: block.height * MM, draw: () => {} };
    case 'divider': {
      const marks = block.marks ?? [];
      const y = (yTop: number) => yTop - (marks.length ? 10 : 4);
      return {
        height: marks.length ? 40 : 8,
        draw: (page, x, yTop) => {
          page.drawLine({ start: { x, y: y(yTop) }, end: { x: x + width, y: y(yTop) }, thickness: 1.6, color: INK });
          const font = fonts.fontFor('0');
          const step = width / Math.max(1, marks.length);
          marks.forEach((n, i) => {
            const mx = x + (i + 0.5) * step;
            const label = String(n);
            page.drawLine({ start: { x: mx, y: y(yTop) + 6 }, end: { x: mx, y: y(yTop) - 6 }, thickness: 1.4, color: INK });
            page.drawText(label, { x: mx - font.widthOfTextAtSize(label, BODY) / 2, y: y(yTop) - 26, size: BODY, font, color: INK });
          });
        },
      };
    }
  }
}

function rowGeometry(blocks: ResolvedBlock[], width: number, fonts: LayoutFonts) {
  const unit = width / 12;
  let col = 0;
  const placed = blocks.map(b => {
    const w = b.span * unit - (blocks.length > 1 ? COL_GAP : 0);
    const g = blockGeometry(b, Math.max(20, w), fonts);
    const x = col * unit;
    col += b.span;
    return { x, g, dy: 0 };
  });
  const height = Math.max(0, ...placed.map(p => p.g.height));
  // A label such as "1." or "?" stands level with the middle of the picture beside it.
  if (blocks.some(b => b.type === 'picture' || b.type === 'figure') && !blocks.some(b => b.type === 'text' && b.bold && b.size !== 'lg')) {
    for (const p of placed) p.dy = (height - p.g.height) / 2;
  }
  return { height, placed };
}

/** The narrowest width at which nothing in the block overlaps or runs past its edge. */
function minBlockWidth(block: ResolvedBlock, fonts: LayoutFonts): number {
  const widthOf = (text: string, size: number, bold = false) => {
    const t = safe(text);
    return fonts.fontFor(t, bold).widthOfTextAtSize(t, size);
  };
  const longestWord = (text: string, size: number, bold = false) =>
    Math.max(0, ...String(text ?? '').split(/\s+/).map(w => widthOf(w, size, bold)));
  switch (block.type) {
    case 'text': return longestWord(block.text, TEXT_SIZE[block.size] ?? BODY, block.bold);
    case 'number': return widthOf(block.value, NUMBER_SIZE[block.size] ?? NUMBER_SIZE.lg, true) + 18;
    case 'picture': return block.count > 0 ? PICTURE_SIZE[block.size] ?? PICTURE_SIZE.md : 0;
    case 'answerBox': return (block.label ? widthOf(block.label, BODY) + 8 : 0) + block.boxes * (boxSize(block).w + 4) - 4;
    // Options move to two columns or one by themselves.
    case 'mcq': return Math.max(0, ...optionText(block.options).map(o => widthOf(o, BODY))) + OPTION_INDENT;
    case 'trueFalse': return Math.max(longestWord(block.statement, BODY), 120 + OPTION_INDENT + widthOf('False', BODY));
    case 'match': {
      const left = Math.max(0, ...block.left.map((t, i) => widthOf(`${i + 1}.  ${t}`, BODY))) + 10;
      const right = Math.max(0, ...block.right.map((t, i) => widthOf(`${String.fromCharCode(65 + i)}.  ${t}`, BODY))) + 14;
      return (2 * Math.max(left, right)) / (1 - MATCH_GAP_SHARE);
    }
    case 'fillBlank': return Math.max(longestWord(block.parts.join(' '), BODY), BLANK_WIDTH);
    case 'arrange': {
      const cell = Math.max(44, ...block.items.map(it => widthOf(it, BODY) + 6));
      return cell > BOX.w ? Infinity : block.items.length * (cell + 4) - 4;
    }
    case 'divider': return (block.marks ?? []).length * (widthOf('00', BODY) + 8);
    case 'pictureChoice': return Math.max(0, ...block.options.map(o => PICTURE_SIZE[o.size] + 12)) * block.options.length;
    case 'figure': return block.width;
    case 'spacer': return 0;
  }
}

/**
 * Rearrange a layout so that nothing overlaps at `width`: blocks that share a
 * row get a row each. Rows that already fit are left as the author made them.
 * Returns null when it still cannot fit.
 */
export function fitLayout(layout: ResolvedLayout, width: number, fonts: LayoutFonts): ResolvedLayout | null {
  const fits = (blocks: ResolvedBlock[]) => blocks.every(b =>
    minBlockWidth(b, fonts) <= b.span * (width / 12) - (blocks.length > 1 ? COL_GAP : 0));
  const rows: ResolvedLayout['rows'] = [];
  for (const row of layout.rows) {
    if (fits(row.blocks)) { rows.push(row); continue; }
    for (const block of row.blocks) {
      const own = [{ ...block, span: 12 } as ResolvedBlock];
      if (!fits(own)) return null;
      rows.push({ blocks: own });
    }
  }
  return { ...layout, rows };
}

/** Height in points the layout needs at `width`. */
export function measureLayout(layout: ResolvedLayout, width: number, fonts: LayoutFonts): number {
  return layout.rows.reduce((h, r, i) => h + rowGeometry(r.blocks, width, fonts).height + (i > 0 ? ROW_GAP : 0), 0);
}

/** Draws the layout with its top-left corner at (x, yTop). Returns the height used. */
export function drawLayout(page: PDFPage, layout: ResolvedLayout, x: number, yTop: number, width: number, fonts: LayoutFonts): number {
  let y = yTop;
  layout.rows.forEach((r, i) => {
    if (i > 0) y -= ROW_GAP;
    const row = rowGeometry(r.blocks, width, fonts);
    row.placed.forEach(p => p.g.draw(page, x + p.x, y - p.dy));
    y -= row.height;
  });
  return yTop - y;
}

/** A numbered question, measured and ready to draw. Papers and worksheets both print layouts with this. */
export function layoutQuestion(layout: ResolvedLayout, number: number, width: number, fonts: LayoutFonts) {
  const inner = width - NUMBER_COLUMN;
  return {
    height: measureLayout(layout, inner, fonts),
    draw: (page: PDFPage, x: number, yTop: number) => {
      page.drawText(`Q${number}.`, { x, y: yTop - BODY * 0.9, size: BODY, font: fonts.fontFor('Q', true), color: INK });
      drawLayout(page, layout, x + NUMBER_COLUMN, yTop, inner, fonts);
    },
  };
}

/** The width a layout has beside its question number. */
export const layoutWidth = (width: number) => width - NUMBER_COLUMN;

/** A light line between two questions. */
export function drawSeparator(page: PDFPage, x: number, y: number, width: number): void {
  page.drawLine({ start: { x, y }, end: { x: x + width, y }, thickness: 0.6, color: RULE });
}
