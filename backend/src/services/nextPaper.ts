// The next paper for one child, built from the levels they missed.
//
// A diagnostic marks every question with its level, so the questions answered
// wrongly say which levels the child missed. The next paper is made of new
// questions from exactly those levels, lowest first, so the mistakes decide what
// the child practises. The questions come from the Template Builder's approved
// templates, through the same code the diagnostic papers use.

import { randomUUID } from 'crypto';
import { CURRICULUM_MAPPING } from '../config/curriculumMap';
import type { Question } from '../curriculum.types';
import type { Student } from '../student.types';
import type { DiagnosticPaperItem, PaperShortfall } from '../types/diagnosticPaper';
import { PaperError, drawItems, questionText } from './diagnosticPaper';
import { levelTakesLayouts } from './layoutTemplateGeneration';
import { latestDiagnosticLevels, type DiagnosticLevels } from './levelProgression';

export const DEFAULT_QUESTIONS_PER_LEVEL = 3;
export const MAX_QUESTIONS_PER_LEVEL = 5;
export const DEFAULT_MAX_LEVELS = 6;
export const MAX_LEVELS = 12;

/** Problems the teacher can act on. The route sends the message as it is. */
export class NextPaperError extends Error {}

/**
 * The levels for the next paper: the levels the diagnostic marked as missed, from the child's
 * current level upward (lower ones were passed again on the way), lowest first. A child with
 * nothing missed from here on gets the level they are on.
 */
export function missedLevels(currentLevel: number, diagnostic: DiagnosticLevels | undefined, maxLevels: number): number[] {
  const missed = [...new Set(diagnostic?.failedLevels ?? [])]
    .filter(level => level >= currentLevel && levelTakesLayouts(level))
    .sort((a, b) => a - b);
  return (missed.length > 0 ? missed : [currentLevel]).slice(0, maxLevels);
}

/** The answer as one string, for grading a scanned paper. Teachers who mark by hand never use it. */
function plainAnswer(item: DiagnosticPaperItem): string {
  return item.source === 'layout' ? item.content.answers.join(', ') : item.content.answer;
}

/** The paper's items as the questions stored on the child, so "Enter Results" can grade them. */
export function toQuestions(items: DiagnosticPaperItem[]): Question[] {
  return items.map((item, i): Question => ({
    question_id: `Q${i + 1}`,
    question: questionText(item),
    answer: plainAnswer(item),
    answer_type: 'text',
    topic: item.levelName,
    subtopic: '',
    difficulty: 'medium',
    source_level: item.levelNumber,
    conceptId: item.conceptId,
    ...(item.source === 'layout' ? { layout: item.content } : {}),
  }));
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
  student: Pick<Student, 'id' | 'name' | 'currentLevel'>,
  opts: { questionsPerLevel?: number; maxLevels?: number } = {},
): Promise<NextPaper> {
  const perLevel = opts.questionsPerLevel ?? DEFAULT_QUESTIONS_PER_LEVEL;
  const maxLevels = opts.maxLevels ?? DEFAULT_MAX_LEVELS;
  if (!Number.isInteger(perLevel) || perLevel < 1 || perLevel > MAX_QUESTIONS_PER_LEVEL) {
    throw new NextPaperError(`Questions per level must be a whole number from 1 to ${MAX_QUESTIONS_PER_LEVEL}.`);
  }
  if (!Number.isInteger(maxLevels) || maxLevels < 1 || maxLevels > MAX_LEVELS) {
    throw new NextPaperError(`Levels must be a whole number from 1 to ${MAX_LEVELS}.`);
  }
  if (student.currentLevel == null) {
    throw new NextPaperError(`${student.name} has no level yet. Enter their diagnostic results first.`);
  }
  if (!levelTakesLayouts(student.currentLevel)) {
    throw new NextPaperError(
      `${student.name} is on level ${student.currentLevel}. Next papers are built from the Template Builder, which covers levels 19 to 60.`,
    );
  }

  const levels = missedLevels(student.currentLevel, await latestDiagnosticLevels(student.id), maxLevels);
  let drawn;
  try {
    drawn = await drawItems(levels.map(levelNumber => ({ levelNumber, count: perLevel })));
  } catch (e) {
    if (e instanceof PaperError) throw new NextPaperError(e.errors.join(' '));
    throw e;
  }
  const { items, shortfalls } = drawn;
  if (items.length === 0) {
    const names = levels.map(l => `${l} (${CURRICULUM_MAPPING[l].levelTitle})`).join(', ');
    throw new NextPaperError(`No approved questions exist yet for level ${names}. A superadmin needs to approve templates in the Template Builder.`);
  }
  return {
    paperId: randomUUID(),
    name: `Next paper: ${student.name}`,
    items,
    questions: toQuestions(items),
    levels: levels
      .map(levelNumber => ({
        levelNumber,
        levelName: CURRICULUM_MAPPING[levelNumber].levelTitle,
        count: items.filter(i => i.levelNumber === levelNumber).length,
      }))
      .filter(l => l.count > 0),
    shortfalls,
  };
}
