/**
 * Prints a diagnostic paper and its answer key. Both are returned as bytes and
 * never written to `output/`: that folder is served without signing in, and an
 * answer key must not be.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import fontkit from '@pdf-lib/fontkit';
import {
  PDFDocument, StandardFonts, concatTransformationMatrix, popGraphicsState, pushGraphicsState, rgb,
  type PDFFont, type PDFPage,
} from 'pdf-lib';
import { MIN_FONT_SIZE_PT, PAGE_BOTTOM_MARGIN_PT, QUESTIONS_PER_PAGE_MAX, QUESTION_GAP_PT, planQuestionPages } from './config/worksheetLayoutRules';
import { drawLayout, fitLayout, measureLayout } from './layoutTemplatePdf';
import { splitScriptRuns } from './observationSheet';
import { createArtworkLoader, printableText, questionBlock, wrapTextToWidth, type QuestionBlock } from './questionBlockPdf';
import { PaperError, answerForKey, questionText } from './services/diagnosticPaper';
import type { DiagnosticPaper, DiagnosticPaperItem } from './types/diagnosticPaper';
import type { ResolvedLayout } from './types/layoutTemplate';

const FONT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets/fonts');
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 50;
const CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN;
const INK = rgb(0.12, 0.12, 0.12);
const GREY = rgb(0.45, 0.45, 0.45);
/**
 * Layouts are drawn with text from 9 pt up. A young child's paper needs 18 pt,
 * so the whole layout (text, pictures and boxes) is enlarged.
 */
const LAYOUT_SCALE = MIN_FONT_SIZE_PT / 9;
const LABEL_HEIGHT = MIN_FONT_SIZE_PT * 1.3 + 4;

const hasDevanagari = (text: string) => /[ऀ-ॿ]/.test(text);

/** The child a paper is printed for: their name, class and section are printed on the paper's lines. */
export interface PaperChild { name: string; classGroup?: string; section?: string }

type PaperContent = Pick<DiagnosticPaper, 'name' | 'items'> & { child?: PaperChild };

/**
 * The Devanagari font has no Latin letters, so a line that mixes scripts needs
 * two fonts. This stands in for one font: it measures a line as the sum of its
 * runs, and `mixedPage` draws it run by run.
 */
class MixedFont {
  constructor(private readonly latin: PDFFont, private readonly devanagari: PDFFont) {}
  runs(text: string): { text: string; font: PDFFont }[] {
    return splitScriptRuns(text).map(run => ({ text: run, font: hasDevanagari(run) ? this.devanagari : this.latin }));
  }
  widthOfTextAtSize(text: string, size: number): number {
    return this.runs(text).reduce((w, r) => w + r.font.widthOfTextAtSize(r.text, size), 0);
  }
}

/** The same page, except that text in a MixedFont is drawn run by run. */
function mixedPage(page: PDFPage): PDFPage {
  return new Proxy(page, {
    get(target, prop) {
      if (prop === 'drawText') {
        return (text: string, options: any) => {
          if (!(options?.font instanceof MixedFont)) return target.drawText(text, options);
          let x = options.x;
          for (const run of options.font.runs(text)) {
            target.drawText(run.text, { ...options, x, font: run.font });
            x += run.font.widthOfTextAtSize(run.text, options.size);
          }
        };
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

interface PaperFonts { fontFor: (text: string, bold?: boolean) => PDFFont; safe: (text: string) => string }

async function embedFonts(doc: PDFDocument, paper: PaperContent): Promise<PaperFonts> {
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const allowed = new Set(font.getCharacterSet());
  // The standard fonts have no minus sign, and "11 ? 8" is a different question: use the dash that looks like one.
  const latin = (text: string) => printableText(allowed, text.replace(/\u2212/g, '\u2013'));
  // The Hindi fonts are large, so they are added only to a paper that needs them.
  if (!hasDevanagari(JSON.stringify(paper))) {
    return { fontFor: (_text, isBold) => (isBold ? bold : font), safe: latin };
  }
  doc.registerFontkit(fontkit);
  const load = (file: string) => doc.embedFont(fs.readFileSync(path.join(FONT_DIR, file)), { subset: true });
  const mixed = new MixedFont(font, await load('NotoSansDevanagari-Regular.ttf')) as unknown as PDFFont;
  const mixedBold = new MixedFont(bold, await load('NotoSansDevanagari-Bold.ttf')) as unknown as PDFFont;
  return {
    fontFor: (text, isBold) => {
      if (hasDevanagari(text)) return isBold ? mixedBold : mixed;
      return isBold ? bold : font;
    },
    safe: text => splitScriptRuns(text).map(run => (hasDevanagari(run) ? run : latin(run))).join(''),
  };
}

/** Every string a layout prints, made safe for the fonts. */
function safeLayout(layout: ResolvedLayout, fonts: PaperFonts): ResolvedLayout {
  const clean = (v: any): any => {
    if (typeof v === 'string') return fonts.safe(v);
    if (Array.isArray(v)) return v.map(clean);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'variant' ? x : clean(x)]));
    return v;
  };
  return { ...layout, rows: clean(layout.rows) };
}

function layoutBlock(item: Extract<DiagnosticPaperItem, { source: 'layout' }>, number: number, fonts: PaperFonts): QuestionBlock {
  const width = CONTENT_WIDTH / LAYOUT_SCALE;
  const layout = fitLayout(safeLayout(item.content, fonts), width, fonts);
  if (!layout) throw new PaperError([`Question ${number} is too wide to print. Swap it, or shorten its text in the template.`]);
  return {
    height: LABEL_HEIGHT + measureLayout(layout, width, fonts) * LAYOUT_SCALE,
    draw: (page, x, yTop) => {
      page.drawText(`Q${number}.`, { x, y: yTop - MIN_FONT_SIZE_PT, size: MIN_FONT_SIZE_PT, font: fonts.fontFor('', true), color: INK });
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(LAYOUT_SCALE, 0, 0, LAYOUT_SCALE, x, yTop - LABEL_HEIGHT));
      drawLayout(page, layout, 0, 0, width, fonts);
      page.pushOperators(popGraphicsState());
    },
  };
}

export async function renderDiagnosticPaper(paper: PaperContent): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonts = await embedFonts(doc, paper);
  const artFor = createArtworkLoader();
  const blocks = paper.items.map((item, i) => (item.source === 'layout'
    ? layoutBlock(item, i + 1, fonts)
    : questionBlock(item.content, i + 1, artFor, { fontSize: MIN_FONT_SIZE_PT, answerLabelSize: MIN_FONT_SIZE_PT, maxWidth: CONTENT_WIDTH, fonts })));

  const title = fonts.safe(paper.name || 'Diagnostic paper');
  const titleFont = fonts.fontFor(title, true);
  const titleLines = wrapTextToWidth(title, titleFont, 16, CONTENT_WIDTH);
  const fieldsTop = PAGE_HEIGHT - 44 - titleLines.length * 20;
  const questionsTop = fieldsTop - 68;
  const availableHeight = questionsTop - PAGE_BOTTOM_MARGIN_PT;

  const tooTall = blocks.flatMap((b, i) => (b.height > availableHeight
    ? [`Question ${i + 1} is too tall for one page. Swap it, or make it shorter in the template.`] : []));
  if (tooTall.length) throw new PaperError(tooTall);

  const plan = planQuestionPages(blocks.map(b => b.height), { maxPerPage: QUESTIONS_PER_PAGE_MAX, availableHeight, gap: QUESTION_GAP_PT });
  plan.forEach((indexes, pageIndex) => {
    const page = mixedPage(doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]));
    titleLines.forEach((line, i) => page.drawText(line, { x: MARGIN, y: PAGE_HEIGHT - 50 - i * 20, size: 16, font: titleFont, color: INK }));
    const field = (label: string, x: number, y: number, lineEnd: number, value?: string) => {
      const font = fonts.fontFor(label);
      page.drawText(label, { x, y, size: 12, font, color: INK });
      const start = x + font.widthOfTextAtSize(label, 12) + 6;
      page.drawLine({ start: { x: start, y: y - 2 }, end: { x: lineEnd, y: y - 2 }, thickness: 0.8, color: GREY });
      if (value) {
        // The child's own details, printed on the line, shrunk if they are too long to fit.
        const text = fonts.safe(value);
        const valueFont = fonts.fontFor(text, true);
        const room = lineEnd - start - 6;
        const size = Math.max(7, Math.min(12, (12 * room) / Math.max(1, valueFont.widthOfTextAtSize(text, 12))));
        page.drawText(text, { x: start + 4, y: y + 1, size, font: valueFont, color: INK });
      }
    };
    // On every page, so loose pages can be matched to a child.
    field('Name:', MARGIN, fieldsTop - 16, PAGE_WIDTH - MARGIN, paper.child?.name);
    field('Class:', MARGIN, fieldsTop - 42, 200, paper.child?.classGroup);
    field('Section:', 215, fieldsTop - 42, 350, paper.child?.section);
    field('Date:', 365, fieldsTop - 42, PAGE_WIDTH - MARGIN);

    let y = questionsTop;
    for (const i of indexes) {
      blocks[i].draw(page, MARGIN, y);
      y -= blocks[i].height + QUESTION_GAP_PT;
    }
    page.drawText(`Page ${pageIndex + 1} of ${plan.length}`, { x: MARGIN, y: 36, size: 9, font: fonts.fontFor(''), color: GREY });
  });
  return doc.save();
}

export async function renderAnswerKey(paper: PaperContent): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonts = await embedFonts(doc, paper);
  let page = mixedPage(doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]));
  let y = PAGE_HEIGHT - 50;
  const lines = (text: string, size: number, opts: { bold?: boolean; color?: typeof INK } = {}) => {
    const value = fonts.safe(text);
    const font = fonts.fontFor(value, opts.bold);
    return wrapTextToWidth(value, font, size, CONTENT_WIDTH).map(line => ({ line, font, size, color: opts.color ?? INK }));
  };
  /** Prints the lines together, on a new page when they do not fit on this one. */
  const print = (block: ReturnType<typeof lines>) => {
    const height = block.reduce((h, l) => h + l.size * 1.4, 0);
    if (y - height < PAGE_BOTTOM_MARGIN_PT) {
      page = mixedPage(doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]));
      y = PAGE_HEIGHT - 50;
    }
    for (const l of block) {
      page.drawText(l.line, { x: MARGIN, y: y - l.size, size: l.size, font: l.font, color: l.color });
      y -= l.size * 1.4;
    }
  };

  print(lines(`Answer key: ${paper.name || 'Diagnostic paper'}`, 16, { bold: true }));
  y -= 10;
  paper.items.forEach((item, i) => {
    print([
      ...lines(`Q${i + 1}. Level ${item.levelNumber}: ${item.levelName}`, 10, { color: GREY }),
      ...lines(questionText(item), 11),
      ...lines(`Answer: ${answerForKey(item)}`, 12, { bold: true }),
    ]);
    y -= 12;
  });
  const pages = doc.getPages();
  pages.forEach((p, i) => p.drawText(`Answer key - page ${i + 1} of ${pages.length}`, { x: MARGIN, y: 36, size: 9, font: fonts.fontFor(''), color: GREY }));
  return doc.save();
}
