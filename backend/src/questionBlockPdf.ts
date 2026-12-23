/**
 * Draws one question-bank question (text, choices, pictures, answer space) on a
 * pdf-lib page. Shared by every paper that prints resolved question-bank
 * questions, so a question looks the same wherever it is printed.
 */

import { rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { CIRCLE_PADDING_PT, MIN_ANSWER_BOX_HEIGHT_PT, answerSpaceFor } from './config/worksheetLayoutRules';
import type { ResolvedQuestion } from './services/worksheetContent';
import { readVariantSvg } from './svgAssetCatalog';
import { drawSimpleSvg, parseSimpleSvg, type ParsedSvg } from './svgPdf';

const PICTURE_PT = 34;
const PICTURE_GAP_PT = 6;

export function wrapTextToWidth(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  if (!Number.isFinite(maxWidth) || maxWidth <= 0) {
    throw new RangeError('maxWidth must be a positive number');
  }

  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let currentLine = '';

  const splitWord = (word: string): string[] => {
    const segments: string[] = [];
    let segment = '';

    for (const character of Array.from(word)) {
      const candidate = `${segment}${character}`;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        segment = candidate;
        continue;
      }

      if (!segment) {
        throw new RangeError('maxWidth is narrower than a single character');
      }

      segments.push(segment);
      segment = character;
    }

    if (segment) segments.push(segment);
    return segments;
  };

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      currentLine = candidate;
      continue;
    }

    if (currentLine) {
      lines.push(currentLine);
      currentLine = '';
    }

    const wordSegments = splitWord(word);
    lines.push(...wordSegments.slice(0, -1));
    currentLine = wordSegments.at(-1) ?? '';
  }

  if (currentLine) lines.push(currentLine);
  return lines;
}

/**
 * A counting question's text shows its objects as asterisks ("Count the apples:
 * * * *. How many..."). On the printed sheet the pictures stand in for them, so
 * the asterisk run is replaced by a pointer to the pictures.
 */
export function pointToPictures(text: string): string {
  return text.replace(/\s*:?\s*(?:\*\s*)+\./, ' (look at the pictures).');
}

/** Replace anything the standard PDF font cannot draw, so one odd character never stops the whole sheet. */
export function printableText(allowed: Set<number>, text: string): string {
  let out = '';
  for (const ch of text.normalize('NFC')) {
    const cp = ch.codePointAt(0)!;
    if (cp === 9 || cp === 10 || cp === 13) out += ' ';
    else out += allowed.has(cp) ? ch : '?';
  }
  return out;
}

export type ArtworkLoader = (q: ResolvedQuestion) => ParsedSvg | undefined;

/**
 * Artwork is parsed once per file. A picture that cannot be drawn stops the
 * sheet with a clear error rather than printing a question with no picture.
 */
export function createArtworkLoader(): ArtworkLoader {
  const artwork = new Map<string, ParsedSvg>();
  return q => {
    if (!q.svgVariant) return undefined;
    const cached = artwork.get(q.svgVariant.file);
    if (cached) return cached;
    const markup = readVariantSvg(q.svgVariant);
    if (!markup) throw new Error(`Picture ${q.svgVariant.variantId} (${q.svgVariant.file}) for question ${q.questionId} cannot be read.`);
    try {
      const parsed = parseSimpleSvg(markup);
      artwork.set(q.svgVariant.file, parsed);
      return parsed;
    } catch (err: any) {
      throw new Error(`Picture ${q.svgVariant.variantId} (${q.svgVariant.file}) for question ${q.questionId} cannot be drawn: ${err.message}`);
    }
  };
}

export interface QuestionBlockStyle {
  fontSize: number;
  maxWidth: number;
  /** A caller may ask for a taller answer box than the minimum, never a smaller one. */
  minAnswerBoxHeightPt?: number;
  /** Size of the words printed in the True and False boxes. */
  answerLabelSize?: number;
  fonts: {
    fontFor: (text: string, bold?: boolean) => PDFFont;
    /** Replaces characters the chosen font cannot draw. */
    safe: (text: string) => string;
  };
}

/** A measured question: `draw` uses exactly `height` points below `yTop`. */
export interface QuestionBlock { height: number; draw: (page: PDFPage, x: number, yTop: number) => void }

export function questionBlock(q: ResolvedQuestion, number: number, artFor: ArtworkLoader, style: QuestionBlockStyle): QuestionBlock {
  const { fontSize, maxWidth, fonts } = style;
  const lineHeight = fontSize * 1.3;
  const art = q.svgCount && q.svgCount > 0 ? artFor(q) : undefined;
  const text = fonts.safe(`Q${number}. ${art ? pointToPictures(q.question) : q.question}`);
  const textFont = fonts.fontFor(text, true);
  const textLines = wrapTextToWidth(text, textFont, fontSize, maxWidth);
  const choiceLines = (q.choices ?? []).flatMap((choice, i) => {
    const label = fonts.safe(`${String.fromCharCode(65 + i)}. ${choice}`);
    const font = fonts.fontFor(label);
    return wrapTextToWidth(label, font, fontSize, maxWidth - 20).map(line => ({ line, font }));
  });
  // Pictures the child circles get room on every side (#590).
  const pad = q.circleAnswer ? CIRCLE_PADDING_PT : 0;
  const pictureCell = PICTURE_PT + PICTURE_GAP_PT + 2 * pad;
  const picturesPerRow = Math.max(1, Math.floor(maxWidth / pictureCell));
  const pictureRows = art ? Math.ceil(q.svgCount! / picturesPerRow) : 0;
  // How much answer space this answer type gets. A drawn box is never below
  // the minimum, and a caller may ask for a taller one.
  const rule = answerSpaceFor(q.answerType);
  const answerHeight = rule.style === 'none'
    ? rule.heightPt
    : Math.max(rule.heightPt, MIN_ANSWER_BOX_HEIGHT_PT, style.minAnswerBoxHeightPt ?? 0);
  const choicesHeight = choiceLines.length ? choiceLines.length * lineHeight + 4 : 0;

  return {
    height: textLines.length * lineHeight + choicesHeight + pictureRows * pictureCell + answerHeight,
    draw: (page, x, yTop) => {
      let y = yTop;
      textLines.forEach((line, k) => {
        page.drawText(line, { x, y: y - fontSize - k * lineHeight, size: fontSize, font: textFont, color: rgb(0.15, 0.15, 0.15) });
      });
      y -= textLines.length * lineHeight;
      choiceLines.forEach(({ line, font }, k) => {
        page.drawText(line, { x: x + 20, y: y - fontSize - k * lineHeight, size: fontSize, font, color: rgb(0.2, 0.2, 0.2) });
      });
      y -= choicesHeight;
      if (art) {
        for (let c = 0; c < q.svgCount!; c++) {
          const row = Math.floor(c / picturesPerRow);
          const col = c % picturesPerRow;
          drawSimpleSvg(page, art, x + pad + col * pictureCell, y - pad - row * pictureCell, PICTURE_PT);
        }
        y -= pictureRows * pictureCell;
      }
      const grey = rgb(0.8, 0.8, 0.8);
      if (rule.style === 'box') {
        page.drawRectangle({
          x, y: y - answerHeight, width: rule.widthPt, height: answerHeight,
          color: rgb(1, 1, 1), borderColor: grey, borderWidth: 1,
          ...(rule.dashed ? { borderDashArray: [4, 3] } : {}),
        });
      } else if (rule.style === 'line') {
        page.drawLine({ start: { x, y: y - answerHeight + 6 }, end: { x: x + rule.widthPt, y: y - answerHeight + 6 }, thickness: 1, color: grey });
      } else if (rule.style === 'true-false') {
        const label = fonts.fontFor('True');
        const size = style.answerLabelSize ?? 11;
        ['True', 'False'].forEach((word, k) => {
          const bx = x + k * (rule.widthPt / 2);
          page.drawRectangle({ x: bx, y: y - answerHeight, width: rule.widthPt / 2 - 10, height: answerHeight, borderColor: grey, borderWidth: 1, color: rgb(1, 1, 1) });
          page.drawText(word, { x: bx + 8, y: y - answerHeight / 2 - size * (4 / 11), size, font: label, color: rgb(0.45, 0.45, 0.45) });
        });
      }
    },
  };
}
