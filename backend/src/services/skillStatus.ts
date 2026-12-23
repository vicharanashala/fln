import { dbStore, CycleName } from '../db';
import { isBalvatikaStage } from '../config/curriculumMap';

/**
 * Skill Status Service — Balvatika Only (Issue #621)
 *
 * Computes per-concept mastery rating using the decided 2-of-3 rule:
 * - 2 of 3 correct (~60%) = Proficient
 * - >0 correct = Progressive
 * - 0 correct = Beginner
 * - 0 attempts = not_yet_assessed
 */

export const MASTERY_RULE_VERSION = 'v1-provisional-2of3';

export type ConceptRating = 'Proficient' | 'Progressive' | 'Beginner' | 'not_yet_assessed';

export interface ConceptMasteryResult {
  rating: ConceptRating;
  ruleVersion: string | null;
  evidenceCount: number;
}

/**
 * Applies the provisional 2-of-3 written mastery rule to a list of attempt booleans.
 */
export function rateConceptAttempts(attempts: boolean[]): ConceptMasteryResult {
  const total = attempts.length;
  if (total === 0) {
    return {
      rating: 'not_yet_assessed',
      ruleVersion: null,
      evidenceCount: 0
    };
  }

  const correctCount = attempts.filter(Boolean).length;
  let rating: ConceptRating;

  if (total >= 2 && correctCount / total >= 0.6) {
    rating = 'Proficient';
  } else if (correctCount > 0) {
    rating = 'Progressive';
  } else {
    rating = 'Beginner';
  }

  return {
    rating,
    ruleVersion: MASTERY_RULE_VERSION,
    evidenceCount: total
  };
}

/**
 * `cycle` is optional. When given, only the evaluation reports of that cycle
 * count; a report with no cycle (older and diagnostic reports) counts as the
 * Baseline. When it is not given, every report counts, as before.
 */
export async function computeConceptMastery(
  studentId: string,
  cycle?: CycleName
): Promise<Record<string, ConceptMasteryResult> | null> {
  const student = await dbStore.getStudentById(studentId);
  if (!student) return null;

  // Scope gate: Balvatika only (#612 / #621)
  if (!student.currentLevel || !isBalvatikaStage(student.currentLevel)) {
    return null;
  }

  const reports = await dbStore.getEvaluationReports();
  const studentReports = reports.filter(
    r => r.studentId === studentId && (!cycle || (r.cycle ?? 'Baseline') === cycle)
  );

  const attemptsByConcept = new Map<string, boolean[]>();

  for (const report of studentReports) {
    if (report.questionResults && Array.isArray(report.questionResults)) {
      for (const qr of report.questionResults) {
        const conceptIdMatch = qr.questionId?.match(/S\d+\.\d+/) || qr.question?.match(/S\d+\.\d+/);
        const conceptId = conceptIdMatch ? conceptIdMatch[0] : (qr.questionId || 'unknown');

        if (!attemptsByConcept.has(conceptId)) {
          attemptsByConcept.set(conceptId, []);
        }
        attemptsByConcept.get(conceptId)!.push(qr.isCorrect);
      }
    }
  }

  const results: Record<string, ConceptMasteryResult> = {};
  const defaultBalvatikaConcepts = ['S3.1', 'S3.2', 'S3.3', 'S3.4', 'S3.5', 'S3.7'];
  const allConceptIds = Array.from(new Set([...defaultBalvatikaConcepts, ...Array.from(attemptsByConcept.keys())]));

  for (const conceptId of allConceptIds) {
    const attempts = attemptsByConcept.get(conceptId) || [];
    results[conceptId] = rateConceptAttempts(attempts);
  }

  return results;
}
