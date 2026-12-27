// One child's progress, for the teacher.
//
// Progress is tracked per level, not as a total score: 8 of 10 right does not mean every
// level was mastered. For each level the child has been asked about this says whether it
// is still required (missed and not cleared) or cleared, how many times it was tried, and
// how each graded paper went.

import { CURRICULUM_MAPPING } from '../config/curriculumMap';
import type { EvaluationReport } from '../evaluation.types';
import type { LevelRecord, Student } from '../student.types';
import { applyResults, pendingLevelsOf, type PendingState } from './pendingLevels';

export interface ProgressLevel {
  levelNumber: number;
  levelName: string;
  status: 'pending' | 'cleared';
  attempts: number;
  passes: number;
  fails: number;
  lastResult: 'passed' | 'failed';
  lastAt: string;
}

export interface ProgressPaper {
  reportId: string;
  /** 1 for the child's first graded paper, counting up. */
  number: number;
  date: string;
  score: number;
  total: number;
  levels: { levelNumber: number; levelName: string; result: 'passed' | 'failed' }[];
}

export interface StudentProgress {
  studentId: string;
  name: string;
  currentLevel: number | null;
  summary: { pendingCount: number; clearedCount: number; papersGraded: number; lastAssessedAt: string | null };
  levels: ProgressLevel[];
  papers: ProgressPaper[];
}

const levelName = (levelNumber: number) => CURRICULUM_MAPPING[levelNumber]?.levelTitle ?? `Level ${levelNumber}`;

/** The graded papers that say which levels were asked about, oldest first. */
function gradedPapers(reports: EvaluationReport[]): EvaluationReport[] {
  return reports
    .filter(r => r.worksheetId === 'diagnostic' && ((r.passedLevels?.length ?? 0) > 0 || (r.failedLevels?.length ?? 0) > 0))
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

/**
 * Each level's record, by replaying the child's graded papers in order. Used for a child graded
 * before records were stored on them, so every child shows the same history.
 */
function replay(papers: EvaluationReport[]): PendingState {
  let state: PendingState = { pending: [], records: {} };
  for (const r of papers) state = applyResults(state, r.passedLevels ?? [], r.failedLevels ?? [], r.timestamp);
  return state;
}

export async function buildProgress(
  student: Pick<Student, 'id' | 'name' | 'currentLevel' | 'pendingLevels' | 'levelRecords'>,
  reports: EvaluationReport[],
): Promise<StudentProgress> {
  const papers = gradedPapers(reports);
  const stored = student.levelRecords && Object.keys(student.levelRecords).length > 0;
  const records: Record<string, LevelRecord> = stored ? student.levelRecords! : replay(papers).records;
  const pending = new Set(stored || student.pendingLevels ? await pendingLevelsOf(student) : replay(papers).pending);

  const levels: ProgressLevel[] = Object.keys(records)
    .map(Number)
    .sort((a, b) => a - b)
    .map(levelNumber => ({
      levelNumber,
      levelName: levelName(levelNumber),
      status: pending.has(levelNumber) ? 'pending' as const : 'cleared' as const,
      ...records[String(levelNumber)],
    }));
  // A pending level with no record (seeded from an old diagnostic) still has to show.
  for (const levelNumber of pending) {
    if (!levels.some(l => l.levelNumber === levelNumber)) {
      levels.push({ levelNumber, levelName: levelName(levelNumber), status: 'pending', attempts: 0, passes: 0, fails: 0, lastResult: 'failed', lastAt: '' });
    }
  }
  levels.sort((a, b) => a.levelNumber - b.levelNumber);

  const shown: ProgressPaper[] = papers
    .map((r, i): ProgressPaper => {
      const failed = new Set(r.failedLevels ?? []);
      const asked = [...new Set([...(r.passedLevels ?? []), ...failed])].sort((a, b) => a - b);
      return {
        reportId: r.id,
        number: i + 1,
        date: r.timestamp,
        score: r.score,
        total: r.totalQuestions,
        levels: asked.map(levelNumber => ({ levelNumber, levelName: levelName(levelNumber), result: failed.has(levelNumber) ? 'failed' : 'passed' })),
      };
    })
    .reverse();

  return {
    studentId: student.id,
    name: student.name,
    currentLevel: student.currentLevel ?? null,
    summary: {
      pendingCount: levels.filter(l => l.status === 'pending').length,
      clearedCount: levels.filter(l => l.status === 'cleared').length,
      papersGraded: papers.length,
      lastAssessedAt: papers.length > 0 ? papers[papers.length - 1].timestamp : null,
    },
    levels,
    papers: shown,
  };
}
