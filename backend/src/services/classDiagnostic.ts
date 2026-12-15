// A short diagnostic paper for a child's class: a few questions, each from a different
// level of that class, spread from the first level of the class to the last.
//
// Every question carries its level, so once the paper is marked the wrong answers say
// which levels the child missed, and the next paper (services/nextPaper.ts) is built
// from exactly those levels. Questions come from the Template Builder's approved
// templates, which cover levels 19 to 60 (Balvatika and Class 1).

import { randomUUID } from 'crypto';
import { CURRICULUM_MAPPING } from '../config/curriculumMap';
import type { Student } from '../student.types';
import type { PaperShortfall, SignedPaperItem } from '../types/diagnosticPaper';
import { PaperError, drawItems } from './diagnosticPaper';
import { levelTakesLayouts } from './layoutTemplateGeneration';
import { NextPaperError, toQuestions, type NextPaper } from './nextPaper';

export const DEFAULT_DIAGNOSTIC_QUESTIONS = 5;
export const MAX_DIAGNOSTIC_QUESTIONS = 10;

const STAGE_OF_CLASS: Record<string, number> = { Balvatika: 3, 'Class 1': 4, 'Class 2': 5, 'Class 3': 6 };

/** The first and last level of a class, or null for a class the curriculum does not split into levels. */
export function classLevelRange(classGroup: string): { first: number; last: number } | null {
  const stage = STAGE_OF_CLASS[classGroup.trim()];
  if (!stage) return null;
  const levels = Object.keys(CURRICULUM_MAPPING).map(Number).filter(level => CURRICULUM_MAPPING[level].stage === stage);
  return levels.length > 0 ? { first: Math.min(...levels), last: Math.max(...levels) } : null;
}

/** `count` levels spread evenly from `first` to `last`, both ends included when there are two or more. */
export function spreadLevels(first: number, last: number, count: number): number[] {
  const size = last - first + 1;
  if (count >= size) return Array.from({ length: size }, (_, i) => first + i);
  if (count === 1) return [Math.round((first + last) / 2)];
  const levels = Array.from({ length: count }, (_, i) => first + Math.round((i * (size - 1)) / (count - 1)));
  return [...new Set(levels)];
}

/** `target`, then the levels next to it, nearest first, inside the class. */
function nearTarget(target: number, first: number, last: number): number[] {
  const levels = [target];
  for (let d = 1; target - d >= first || target + d <= last; d++) {
    if (target + d <= last) levels.push(target + d);
    if (target - d >= first) levels.push(target - d);
  }
  return levels;
}

export async function buildClassDiagnostic(
  student: Pick<Student, 'id' | 'name' | 'classGroup'>,
  count: number = DEFAULT_DIAGNOSTIC_QUESTIONS,
): Promise<NextPaper> {
  if (!Number.isInteger(count) || count < 1 || count > MAX_DIAGNOSTIC_QUESTIONS) {
    throw new NextPaperError(`Questions must be a whole number from 1 to ${MAX_DIAGNOSTIC_QUESTIONS}.`);
  }
  const range = classLevelRange(student.classGroup);
  if (!range || !levelTakesLayouts(range.first)) {
    throw new NextPaperError(
      `Diagnostics from the Template Builder cover Balvatika and Class 1 (levels 19 to 60). ${student.classGroup} is not covered yet.`,
    );
  }

  const items: SignedPaperItem[] = [];
  const shortfalls: PaperShortfall[] = [];
  const usedLevels = new Set<number>();
  const keys: string[] = [];
  for (const target of spreadLevels(range.first, range.last, count)) {
    let found = false;
    for (const level of nearTarget(target, range.first, range.last)) {
      if (usedLevels.has(level) || !levelTakesLayouts(level)) continue;
      let drawn;
      try {
        drawn = await drawItems([{ levelNumber: level, count: 1 }], keys);
      } catch (e) {
        if (e instanceof PaperError) throw new NextPaperError(e.errors.join(' '));
        throw e;
      }
      if (drawn.items.length > 0) {
        items.push(drawn.items[0]);
        keys.push(drawn.items[0].questionKey);
        usedLevels.add(level);
        found = true;
        break;
      }
    }
    if (!found) shortfalls.push({ levelNumber: target, levelName: CURRICULUM_MAPPING[target].levelTitle, requested: 1, added: 0 });
  }
  if (items.length === 0) {
    throw new NextPaperError(
      `No approved questions exist yet for ${student.classGroup} (levels ${range.first} to ${range.last}). A superadmin needs to approve templates in the Template Builder.`,
    );
  }
  items.sort((a, b) => a.levelNumber - b.levelNumber);
  return {
    paperId: randomUUID(),
    name: `Diagnostic: ${student.name} (${student.classGroup})`,
    items,
    questions: toQuestions(items),
    levels: items.map(i => ({ levelNumber: i.levelNumber, levelName: i.levelName, count: 1 })),
    shortfalls,
  };
}
