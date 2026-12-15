// The next paper for one child.
//
// Every question carries its level, so a graded paper says which levels the child missed. Those
// levels go on the child's pending list (services/pendingLevels.ts) and are always in their next
// paper. The teacher can add other levels, never remove a pending one. The questions come from
// the Template Builder's approved templates, through the same code the diagnostic papers use.

import { randomUUID } from 'crypto';
import { CURRICULUM_MAPPING } from '../config/curriculumMap';
import type { Question } from '../curriculum.types';
import type { Student } from '../student.types';
import type { DiagnosticPaperItem, PaperShortfall } from '../types/diagnosticPaper';
import { PaperError, drawItems, questionText } from './diagnosticPaper';
import { levelTakesLayouts } from './layoutTemplateGeneration';
import { pendingLevelsOf } from './pendingLevels';

export const DEFAULT_QUESTIONS_PER_LEVEL = 3;
export const MAX_QUESTIONS_PER_LEVEL = 5;
export const MAX_LEVELS = 20;

/** Problems the teacher can act on. The route sends the message as it is. */
export class NextPaperError extends Error {}

/**
 * The levels for the next paper, lowest first: every pending level (mandatory, the teacher cannot
 * take one off) plus the extra levels the teacher chose. A child with neither gets the level
 * they are on.
 */
export function paperLevels(pending: number[], extra: number[], currentLevel: number): { mandatory: number[]; extra: number[]; levels: number[] } {
  const mandatory = [...new Set(pending)].sort((a, b) => a - b);
  const added = [...new Set(extra)].filter(level => !mandatory.includes(level)).sort((a, b) => a - b);
  const levels = [...mandatory, ...added].sort((a, b) => a - b);
  return { mandatory, extra: added, levels: levels.length > 0 ? levels : [currentLevel] };
}

/** The answer as one string, for grading a scanned paper. Teachers who mark by hand never use it. */
function plainAnswer(item: DiagnosticPaperItem): string {
  return item.source === 'layout' ? item.content.answers.join(', ') : item.content.answer;
}

/**
 * A multiple-choice layout stores its answer as a letter ("B"). Grading keeps a choice question's
 * answer as the text of the right option, and accepts the letter the child wrote or circled
 * (answerMatching.matchesChoiceLetter), so a child who writes the option itself is marked right too.
 */
function choiceOf(item: DiagnosticPaperItem): { answer: string; choices: string[] } | null {
  if (item.source !== 'layout') return null;
  const { choices, answers } = item.content;
  if (!Array.isArray(choices) || choices.length === 0 || answers.length !== 1) return null;
  const m = /^[A-D]$/.exec(answers[0]);
  const text = m ? choices[m[0].charCodeAt(0) - 65] : undefined;
  return text === undefined ? null : { answer: text, choices };
}

/** The paper's items as the questions stored on the child, so "Enter Results" can grade them. */
export function toQuestions(items: DiagnosticPaperItem[]): Question[] {
  return items.map((item, i): Question => {
    const choice = choiceOf(item);
    return {
      question_id: `Q${i + 1}`,
      question: questionText(item),
      answer: choice ? choice.answer : plainAnswer(item),
      answer_type: choice ? 'choice' : 'text',
      ...(choice ? { choices: choice.choices } : {}),
      topic: item.levelName,
      subtopic: '',
      difficulty: 'medium',
      source_level: item.levelNumber,
      conceptId: item.conceptId,
      ...(item.source === 'layout' ? { layout: item.content } : {}),
    };
  });
}

export interface NextPaper {
  paperId: string;
  name: string;
  items: DiagnosticPaperItem[];
  questions: Question[];
  levels: { levelNumber: number; levelName: string; count: number }[];
  shortfalls: PaperShortfall[];
}

export async function buildNextPaper(
  student: Pick<Student, 'id' | 'name' | 'currentLevel' | 'pendingLevels'>,
  opts: { questionsPerLevel?: number; extraLevels?: unknown } = {},
): Promise<NextPaper> {
  const perLevel = opts.questionsPerLevel ?? DEFAULT_QUESTIONS_PER_LEVEL;
  if (!Number.isInteger(perLevel) || perLevel < 1 || perLevel > MAX_QUESTIONS_PER_LEVEL) {
    throw new NextPaperError(`Questions per level must be a whole number from 1 to ${MAX_QUESTIONS_PER_LEVEL}.`);
  }
  const extra = opts.extraLevels ?? [];
  if (!Array.isArray(extra) || extra.some(level => !Number.isInteger(level) || !levelTakesLayouts(level))) {
    throw new NextPaperError('Extra levels must be level numbers from 19 to 60, the levels the Template Builder covers.');
  }
  if (student.currentLevel == null && (student.pendingLevels?.length ?? 0) === 0) {
    throw new NextPaperError(`${student.name} has no level yet. Enter their diagnostic results first.`);
  }

  const plan = paperLevels(await pendingLevelsOf(student), extra, student.currentLevel ?? 19);
  if (plan.levels.length > MAX_LEVELS) {
    throw new NextPaperError(`A paper can have at most ${MAX_LEVELS} levels, and ${plan.mandatory.length} are pending. Remove some extra levels.`);
  }
  // A pending level the Template Builder does not cover cannot be printed yet. It stays pending
  // and is reported, never dropped quietly.
  const drawable = plan.levels.filter(levelTakesLayouts);
  const uncovered: PaperShortfall[] = plan.levels
    .filter(level => !levelTakesLayouts(level))
    .map(level => ({ levelNumber: level, levelName: CURRICULUM_MAPPING[level]?.levelTitle ?? `Level ${level}`, requested: perLevel, added: 0 }));
  if (drawable.length === 0) {
    if (plan.mandatory.length === 0) {
      throw new NextPaperError(
        `${student.name} is on level ${student.currentLevel}. Next papers are built from the Template Builder, which covers levels 19 to 60.`,
      );
    }
    throw new NextPaperError(
      `${student.name}'s pending levels (${plan.levels.join(', ')}) are outside the levels the Template Builder covers (19 to 60). Add a level from 19 to 60 to build a paper.`,
    );
  }

  let drawn;
  try {
    drawn = await drawItems(drawable.map(levelNumber => ({ levelNumber, count: perLevel })));
  } catch (e) {
    if (e instanceof PaperError) throw new NextPaperError(e.errors.join(' '));
    throw e;
  }
  const { items, shortfalls } = drawn;
  if (items.length === 0) {
    const names = drawable.map(l => `${l} (${CURRICULUM_MAPPING[l].levelTitle})`).join(', ');
    throw new NextPaperError(`No approved questions exist yet for level ${names}. A superadmin needs to approve templates in the Template Builder.`);
  }
  return {
    paperId: randomUUID(),
    name: `Next paper: ${student.name}`,
    items,
    questions: toQuestions(items),
    levels: drawable
      .map(levelNumber => ({
        levelNumber,
        levelName: CURRICULUM_MAPPING[levelNumber].levelTitle,
        count: items.filter(i => i.levelNumber === levelNumber).length,
      }))
      .filter(l => l.count > 0),
    shortfalls: [...uncovered, ...shortfalls],
  };
}

/**
 * The answer key the scanner needs for a paper built by the class diagnostic, the next paper or the class
 * paper. Those papers are stored on the child, not as an old-style key record, so the key is read from the
 * child's own questions. assignedPaperId is cleared when an older generator assigns a paper, so its presence
 * means the child's current paper is one of these. Returns null for any other child.
 */
export function newPaperAnswerKey(student: Pick<Student, 'id' | 'name' | 'assignedPaperId' | 'assignedDiagnosticQuestions'>) {
  const assigned = student.assignedDiagnosticQuestions;
  if (!student.assignedPaperId || !Array.isArray(assigned) || assigned.length === 0) return null;
  const questions = assigned.map(q => ({
    question_id: q.question_id,
    qid: q.question_id,
    question: q.question,
    answer: q.answer,
    topic: q.topic,
    source_level: q.source_level,
  }));
  return { studentId: student.id, studentName: student.name, questions, answerKey: questions };
}
