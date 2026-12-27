// Where a child goes after passing a level.
//
// The diagnostic records which levels a child passed and which they failed. The
// child starts at the lowest failed level; once that is passed the next sheet
// should move to the next level that still needs work, not to a level the child
// has already shown they know.
//
// Only levels the diagnostic actually checked and the child passed are skipped.
// A level that was never assessed is not assumed to be known, so the child stops
// there, exactly as before.

import { dbStore } from '../db';

export interface DiagnosticLevels {
  passedLevels?: number[];
  failedLevels?: number[];
}

/** The level after `candidate`, skipping levels the diagnostic checked and the child passed. */
export function skipPassedLevels(candidate: number, diagnostic: DiagnosticLevels | undefined, cap = 59): number {
  if (!diagnostic) return candidate;
  const passed = new Set(diagnostic.passedLevels ?? []);
  const failed = new Set(diagnostic.failedLevels ?? []);
  let level = candidate;
  // A level with any failed question counts as failed, even if other questions on it were right.
  while (level < cap && passed.has(level) && !failed.has(level)) level++;
  return level;
}

/** The child's most recent diagnostic report that has level data, or undefined. */
export async function latestDiagnosticLevels(studentId: string, before?: string): Promise<DiagnosticLevels | undefined> {
  const reports = await dbStore.getEvaluationReports({ studentIds: [studentId] });
  const diagnostics = reports
    .filter(r => r.worksheetId === 'diagnostic' && (!before || r.timestamp < before))
    .filter(r => (r.passedLevels?.length ?? 0) > 0 || (r.failedLevels?.length ?? 0) > 0)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const latest = diagnostics[0];
  return latest ? { passedLevels: latest.passedLevels, failedLevels: latest.failedLevels } : undefined;
}

/** The level a child should move to after passing, given the plain "next level" candidate. */
export async function levelAfterPass(studentId: string, candidate: number, before?: string): Promise<number> {
  return skipPassedLevels(candidate, await latestDiagnosticLevels(studentId, before));
}
