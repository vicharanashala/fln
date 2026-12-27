/**
 * Pure certification-completion decision for the FLN core concept list.
 *
 * A child is complete when every core concept has one of the three recorded
 * levels. The level itself is never compared with a threshold: Beginner is a
 * valid, reportable level, not a failure.
 */
import type { CompetencyRequirement, ConceptLevel } from '../db';

export type EligibilityOutcome = 'complete' | 'incomplete';

export interface EligibilityDecision {
  outcome: EligibilityOutcome;
  evaluatedAt: string;
  classNumber: number;
  level: number;
  conceptLevels: Record<string, ConceptLevel>;
  unassessedConcepts: string[];
}

export function decideCertification(
  requirements: CompetencyRequirement[],
  levels: Record<string, ConceptLevel | 'not_yet_assessed'>,
  evaluatedAt: string
): EligibilityDecision {
  const coreRequirements = requirements.filter(requirement => requirement.isCore);
  const conceptLevels: Record<string, ConceptLevel> = {};
  const unassessedConcepts: string[] = [];

  for (const requirement of coreRequirements) {
    const level = levels[requirement.conceptId];
    if (level === undefined || level === 'not_yet_assessed') {
      unassessedConcepts.push(requirement.conceptId);
    } else {
      conceptLevels[requirement.conceptId] = level;
    }
  }

  return {
    outcome: unassessedConcepts.length > 0 ? 'incomplete' : 'complete',
    evaluatedAt,
    classNumber: requirements[0]?.classNumber ?? 0,
    level: requirements[0]?.level ?? 0,
    conceptLevels,
    unassessedConcepts,
  };
}
