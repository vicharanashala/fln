// The levels a child still has to clear.
//
// Every level a child gets wrong goes on their pending list and stays there until a later
// graded paper has every question at that level right. The next paper always includes the
// pending levels; a teacher can add more levels but cannot take a pending one off, so an
// unresolved gap is never skipped. Every graded paper is also counted per level, so the
// attempts behind a pending or cleared level can be shown.

import { dbStore } from '../db';
import type { LevelRecord, Student } from '../student.types';
import { latestDiagnosticLevels } from './levelProgression';

export interface PendingState {
  pending: number[];
  records: Record<string, LevelRecord>;
}

const sorted = (levels: Iterable<number>) => [...new Set(levels)].sort((a, b) => a - b);

/**
 * The state after one graded paper. A level with any wrong question is failed, even when other
 * questions on it were right. A level is cleared only when all its questions were right.
 */
export function applyResults(
  before: PendingState,
  passedLevels: number[],
  failedLevels: number[],
  at: string,
): PendingState {
  const failed = new Set(failedLevels);
  const cleared = new Set(passedLevels.filter(level => !failed.has(level)));
  const pending = sorted([...before.pending, ...failed].filter(level => !cleared.has(level)));

  const records: Record<string, LevelRecord> = { ...before.records };
  for (const level of new Set([...passedLevels, ...failedLevels])) {
    const key = String(level);
    const old = records[key] ?? { attempts: 0, passes: 0, fails: 0, lastResult: 'passed' as const, lastAt: at };
    const didFail = failed.has(level);
    records[key] = {
      attempts: old.attempts + 1,
      passes: old.passes + (didFail ? 0 : 1),
      fails: old.fails + (didFail ? 1 : 0),
      lastResult: didFail ? 'failed' : 'passed',
      lastAt: at,
    };
  }
  return { pending, records };
}

/**
 * The child's pending levels. A child graded before the list was stored gets it from their latest
 * diagnostic: the levels that diagnostic marked as failed.
 */
export async function pendingLevelsOf(student: Pick<Student, 'id' | 'pendingLevels'>): Promise<number[]> {
  if (Array.isArray(student.pendingLevels)) return sorted(student.pendingLevels);
  const latest = await latestDiagnosticLevels(student.id);
  return sorted(latest?.failedLevels ?? []);
}

/**
 * Count one graded paper against the child: add what they missed, clear what they now have right.
 * Call it before the paper's report is saved, so a child with no stored list is seeded from their
 * previous diagnostic rather than from this one.
 */
export async function recordLevelResults(
  student: Pick<Student, 'id' | 'pendingLevels' | 'levelRecords'>,
  passedLevels: number[],
  failedLevels: number[],
  at: string,
): Promise<PendingState> {
  const before: PendingState = {
    pending: Array.isArray(student.pendingLevels)
      ? sorted(student.pendingLevels)
      : sorted((await latestDiagnosticLevels(student.id, at))?.failedLevels ?? []),
    records: student.levelRecords ?? {},
  };
  const after = applyResults(before, passedLevels, failedLevels, at);
  await dbStore.updateStudent(student.id, { pendingLevels: after.pending, levelRecords: after.records });
  return after;
}
