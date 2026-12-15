/**
 * Compares what was read from a filled-in diagnostic paper with the paper's
 * saved key. Pure functions: no database, no model.
 *
 * Two questions are kept apart. "Was the handwriting read correctly?" is
 * answered by the person checking the test; "is the answer right?" is worked
 * out here. When a reading cannot be lined up with the key, the result is
 * `check` (by hand), never `wrong`: a guess here would hide a reading problem.
 */

import { answersMatch, normalizeAnswer } from '../answerMatching';
import type { DiagnosticPaperItem } from '../types/diagnosticPaper';
import { ANSWER_BLOCK_TYPES } from '../types/layoutTemplate';

export type ScanResult = 'correct' | 'wrong' | 'blank' | 'check';
export type AnswerKind = 'number' | 'boxes' | 'choice' | 'true-false' | 'matching' | 'word' | 'open';

export interface ScanRow {
  itemId: string;
  /** What the model read. Null when it returned no row for this question. Never changed afterwards. */
  reading: string | null;
  /** The printed question the model saw next to it, to spot a row matched to the wrong question. */
  readQuestion: string;
  /** Set by the person checking: was the reading what is on the paper? */
  checked: 'right' | 'misread' | null;
  /** What is really written, when misread. An empty string means nothing is written. */
  written: string | null;
  /** The person's own mark, used only when the result is `check`. */
  manualResult: 'correct' | 'wrong' | null;
}

// ---------------------------------------------------------------- matching rows to questions

/** "Q7.", "7)", "Q 7:" at the start. A bare number is not enough: "6 of these triangles" is question text. */
const PRINTED_NUMBER = /^\s*q?\s*(\d{1,3})\s*[.):]/i;

/**
 * Line the model's rows up with the paper's questions. A printed number decides
 * when it was read; rows without one fill the gaps in order. One skipped row
 * therefore does not shift every answer after it.
 */
export function matchRows(
  questionCount: number, answers: string[], questions: string[],
): { rows: ({ reading: string; readQuestion: string } | null)[]; extra: number } {
  const anchors: (number | null)[] = [];
  let last = 0;
  for (let i = 0; i < answers.length; i++) {
    const n = Number(PRINTED_NUMBER.exec(questions[i] ?? '')?.[1]);
    const usable = Number.isInteger(n) && n > last && n <= questionCount;
    anchors.push(usable ? n : null);
    if (usable) last = n;
  }
  const rows: ({ reading: string; readQuestion: string } | null)[] = Array(questionCount).fill(null);
  let extra = 0;
  let next = 1;
  for (let i = 0; i < answers.length; i++) {
    const limit = anchors.slice(i).find(a => a !== null) ?? questionCount + 1;
    const at = anchors[i] ?? (next < limit ? next : null);
    if (at === null) { extra++; continue; }
    rows[at - 1] = { reading: answers[i] ?? '', readQuestion: questions[i] ?? '' };
    next = at + 1;
  }
  return { rows, extra };
}

// ---------------------------------------------------------------- the key, in parts

type Part =
  | { kind: 'value'; answer: string; label: string }
  | { kind: 'choice'; letter: string; options: string[] }
  | { kind: 'true-false'; answer: string }
  | { kind: 'matching'; pairs: Map<number, string>; left: string[]; right: string[] }
  | { kind: 'open' };

/** Keys such as "Any pattern of the two shapes that repeats" describe an answer; a person has to judge it. */
const isDescription = (answer: string) => answer.trim().split(/\s+/).length >= 4;

function choicePart(options: string[], answer: string): Part {
  let at = options.indexOf(answer);
  if (at === -1 && /^[a-d]$/i.test(answer)) at = answer.toUpperCase().charCodeAt(0) - 65;
  return at >= 0 && at < options.length ? { kind: 'choice', letter: String.fromCharCode(65 + at), options } : { kind: 'open' };
}

function keyParts(item: DiagnosticPaperItem): Part[] {
  const value = (answer: string, label = ''): Part => (isDescription(answer) ? { kind: 'open' } : { kind: 'value', answer, label });
  if (item.source === 'bank') {
    const { choices, answer, answerType } = item.content;
    if (choices?.length) return [choicePart(choices, answer)];
    if (answerType === 'true-false') return [{ kind: 'true-false', answer }];
    if (answerType === 'trace' || answerType === 'matching') return [{ kind: 'open' }];
    return answer.split(',').map(a => value(a.trim()));
  }
  const blocks = item.content.rows.flatMap(r => r.blocks).filter(b => ANSWER_BLOCK_TYPES.includes(b.type));
  return blocks.flatMap((block, i): Part[] => {
    const answer = item.content.answers[i] ?? '';
    switch (block.type) {
      // In a layout the key is always the letter, even when an option is itself a letter.
      case 'mcq': return [{ kind: 'choice', letter: answer, options: block.options }];
      case 'pictureChoice': return [{ kind: 'choice', letter: answer, options: block.options.map(o => o.name) }];
      case 'trueFalse': return [{ kind: 'true-false', answer }];
      case 'match': return [{
        kind: 'matching', left: block.left, right: block.right,
        pairs: new Map(answer.split(',').map(p => p.trim().split('-')).map(([n, l]) => [Number(n), l])),
      }];
      case 'fillBlank':
      case 'arrange': return answer.split(',').map(a => value(a.trim()));
      case 'answerBox': return [value(answer, block.label)];
      default: return [{ kind: 'open' }];
    }
  });
}

/** For showing which kinds of answer are read well and which are not. */
export function answerKind(item: DiagnosticPaperItem): AnswerKind {
  const parts = keyParts(item);
  if (parts.length === 0 || parts.some(p => p.kind === 'open')) return 'open';
  if (parts.length > 1) return 'boxes';
  const [part] = parts;
  if (part.kind === 'value') return /\d/.test(part.answer) ? 'number' : 'word';
  return part.kind as AnswerKind;
}

// ---------------------------------------------------------------- marking

const BLANK = /^(null|none|blank|empty|n\/a|[-_.\s]*)$/i;
const UNCLEAR = /unclear|unreadable|illegible|could not/i;

function markChoice(part: Extract<Part, { kind: 'choice' }>, reading: string): ScanResult {
  const text = normalizeAnswer(reading);
  const verdict = (i: number): ScanResult => (String.fromCharCode(65 + i) === part.letter ? 'correct' : 'wrong');
  // "c", "(c)", "c)", "c) circle", "c. circle"
  const lettered = /^\(?([a-d])(?:\)|\.|:|$)/.exec(text);
  if (lettered && lettered[1].charCodeAt(0) - 97 < part.options.length) return verdict(lettered[1].charCodeAt(0) - 97);
  const byText = part.options.findIndex(o => answersMatch(text, o));
  return byText === -1 ? 'check' : verdict(byText);
}

function markMatching(part: Extract<Part, { kind: 'matching' }>, reading: string): ScanResult {
  const pairs = reading.split(/[,;\n]+/).map(p => p.trim()).filter(Boolean)
    .map(p => p.split(/\s*(?:→|->|=>|–|—|-|=|:)\s*/).map(normalizeAnswer));
  if (pairs.some(p => p.length !== 2)) return 'check';
  const letterOf = (s: string) => {
    if (/^[a-z]$/.test(s)) return s.toUpperCase();
    const i = part.right.findIndex(r => answersMatch(s, r));
    return i === -1 ? null : String.fromCharCode(65 + i);
  };
  // The left side may be read as its printed label (1, 2, 3) or as its text, which can also be a number.
  const leftReaders = [
    (s: string) => (/^\d+$/.test(s) && Number(s) <= part.left.length ? Number(s) : null),
    (s: string) => { const i = part.left.findIndex(l => answersMatch(s, l)); return i === -1 ? null : i + 1; },
  ];
  let understood = false;
  for (const leftOf of leftReaders) {
    const read = new Map<number, string>();
    for (const [a, b] of pairs) {
      const forward: [number | null, string | null] = [leftOf(a), letterOf(b)];
      const [left, right] = forward[0] !== null && forward[1] !== null ? forward : [leftOf(b), letterOf(a)];
      if (left !== null && right !== null) read.set(left, right);
    }
    if (read.size !== pairs.length) continue;
    understood = true;
    if (read.size === part.pairs.size && [...part.pairs].every(([n, l]) => read.get(n) === l)) return 'correct';
  }
  return understood ? 'wrong' : 'check';
}

function markValue(part: Extract<Part, { kind: 'value' }>, reading: string): ScanResult {
  let text = normalizeAnswer(reading);
  const label = normalizeAnswer(part.label);
  if (label && text.startsWith(label)) text = text.slice(label.length).replace(/^[\s:=.-]+/, '');
  if (answersMatch(text, part.answer)) return 'correct';
  if (!/^\d+(\.\d+)?$/.test(part.answer.trim())) return /^[a-z ]+$/.test(text) ? 'wrong' : 'check';
  // A number is expected. "7 apples" holds one number and can be marked; "seven" or "2 or 3" cannot.
  const numbers = text.match(/\d+(\.\d+)?/g) ?? [];
  if (numbers.length !== 1) return 'check';
  return answersMatch(numbers[0], part.answer) ? 'correct' : 'wrong';
}

function markPart(part: Part, reading: string): ScanResult {
  if (part.kind === 'open' || UNCLEAR.test(reading)) return 'check';
  // One empty box among filled ones: the question was answered, but not fully.
  if (BLANK.test(reading.trim())) return 'wrong';
  if (part.kind === 'choice') return markChoice(part, reading);
  if (part.kind === 'matching') return markMatching(part, reading);
  if (part.kind === 'true-false') {
    const said = /^(t|true|yes)$/.test(normalizeAnswer(reading)) ? 'true' : /^(f|false|no)$/.test(normalizeAnswer(reading)) ? 'false' : null;
    if (!said) return 'check';
    return said === normalizeAnswer(part.answer) ? 'correct' : 'wrong';
  }
  return markValue(part, reading);
}

/** Mark one reading against the question's saved key. */
export function markReading(item: DiagnosticPaperItem, reading: string | null): ScanResult {
  const text = (reading ?? '').trim();
  const pieces = text.split(/[,;|\n]+/).map(p => p.trim());
  if (pieces.every(p => BLANK.test(p))) return 'blank';
  const parts = keyParts(item);
  if (parts.length === 0 || parts.some(p => p.kind === 'open')) return 'check';

  if (parts.length === 1) {
    const [part] = parts;
    const whole = markPart(part, text);
    // "2, 9" for 29: a number written one digit to a box.
    if (whole === 'check' && part.kind === 'value' && pieces.length > 1 && pieces.every(p => /^\d$/.test(p))) {
      return markPart(part, pieces.join(''));
    }
    return whole;
  }
  const split = pieces.length === parts.length ? pieces : text.split(/\s+/).length === parts.length ? text.split(/\s+/) : null;
  if (!split) return 'check';
  const marks = parts.map((part, i) => markPart(part, split[i]));
  if (marks.includes('check')) return 'check';
  return marks.every(m => m === 'correct') ? 'correct' : 'wrong';
}

/** What is on the paper, as far as is known: the correction when there is one, else the reading. */
export const writtenOn = (row: ScanRow): string | null => (row.checked === 'misread' ? row.written : row.reading);

export function rowResult(item: DiagnosticPaperItem, row: ScanRow): ScanResult {
  const result = markReading(item, writtenOn(row));
  return result === 'check' && row.manualResult ? row.manualResult : result;
}

export interface ScanScores {
  /** Over the rows a person has checked. */
  reading: { right: number; checked: number; unchecked: number };
  marks: { correct: number; wrong: number; blank: number; check: number; total: number };
  byKind: { kind: AnswerKind; right: number; checked: number; total: number }[];
}

export function scanScores(items: DiagnosticPaperItem[], rows: ScanRow[]): ScanScores {
  const byItem = new Map(rows.map(r => [r.itemId, r]));
  const reading = { right: 0, checked: 0, unchecked: 0 };
  const marks = { correct: 0, wrong: 0, blank: 0, check: 0, total: items.length };
  const kinds = new Map<AnswerKind, { kind: AnswerKind; right: number; checked: number; total: number }>();
  for (const item of items) {
    const row = byItem.get(item.id)!;
    const name = answerKind(item);
    const kind = kinds.get(name) ?? { kind: name, right: 0, checked: 0, total: 0 };
    kinds.set(name, kind);
    kind.total++;
    marks[rowResult(item, row)]++;
    if (!row.checked) { reading.unchecked++; continue; }
    reading.checked++;
    kind.checked++;
    if (row.checked === 'right') { reading.right++; kind.right++; }
  }
  return { reading, marks, byKind: [...kinds.values()] };
}
