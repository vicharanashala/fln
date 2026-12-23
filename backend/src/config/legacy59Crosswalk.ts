import { CURRICULUM_MAPPING } from './curriculumMap';

export interface CrosswalkEntry {
  mappedLevel: number;
  conceptId: string;
}

/**
 * Reviewed 59-to-93 (legacy level to 93-scheme level & conceptId) crosswalk mapping.
 *
 * Covers 33 of the 38 legacy levels (22 to 59) present in data/questionBank.json.
 * Five are left unmapped on purpose, so their questions stay untagged and no paper uses them:
 *   - 23, 35, 48 and 59 are mixed-review papers that cover many topics, so they cannot
 *     belong to one concept (issue #465 warns about this).
 *   - 45 (Fractions) is written as fraction notation ("Shade: 2/4 | Fraction = ___") but was
 *     mapped to informal fractions; a curriculum reviewer decides it before it is added back.
 */
export const LEGACY_59_TO_CONCEPT_MAP: Record<number, CrosswalkEntry> = {
  22: { mappedLevel: 50, conceptId: 'S4.4' },
  24: { mappedLevel: 50, conceptId: 'S4.4' },
  25: { mappedLevel: 51, conceptId: 'S4.5' },
  26: { mappedLevel: 64, conceptId: 'S5.4' },
  27: { mappedLevel: 65, conceptId: 'S5.5' },
  28: { mappedLevel: 47, conceptId: 'S4.1' },
  29: { mappedLevel: 47, conceptId: 'S4.1' },
  30: { mappedLevel: 73, conceptId: 'S5.15' },
  31: { mappedLevel: 87, conceptId: 'S6.10' },
  32: { mappedLevel: 44, conceptId: 'S4.13' },
  33: { mappedLevel: 66, conceptId: 'S5.6' },
  34: { mappedLevel: 70, conceptId: 'S5.11' },
  36: { mappedLevel: 61, conceptId: 'S5.1' },
  37: { mappedLevel: 80, conceptId: 'S6.3' },
  38: { mappedLevel: 80, conceptId: 'S6.3' },
  39: { mappedLevel: 82, conceptId: 'S6.5' },
  40: { mappedLevel: 82, conceptId: 'S6.5' },
  41: { mappedLevel: 68, conceptId: 'S5.8' },
  42: { mappedLevel: 67, conceptId: 'S5.7' },
  43: { mappedLevel: 85, conceptId: 'S6.8' },
  44: { mappedLevel: 72, conceptId: 'S5.14' },
  46: { mappedLevel: 88, conceptId: 'S6.11' },
  47: { mappedLevel: 73, conceptId: 'S5.15' },
  49: { mappedLevel: 81, conceptId: 'S6.4' },
  50: { mappedLevel: 83, conceptId: 'S6.6' },
  51: { mappedLevel: 84, conceptId: 'S6.7' },
  52: { mappedLevel: 46, conceptId: 'S5.13' },
  53: { mappedLevel: 105, conceptId: 'S7.14' },
  54: { mappedLevel: 89, conceptId: 'S6.12' },
  55: { mappedLevel: 106, conceptId: 'S7.15' },
  56: { mappedLevel: 109, conceptId: 'S7.18' },
  57: { mappedLevel: 107, conceptId: 'S7.16' },
  58: { mappedLevel: 108, conceptId: 'S7.17' },
};

/**
 * Resolves the 93-scheme mappedLevel and conceptId for a legacy 59-scheme level number.
 */
export function getCrosswalkForLegacyLevel(legacyLevel: number): CrosswalkEntry | null {
  return LEGACY_59_TO_CONCEPT_MAP[legacyLevel] || null;
}

/**
 * Validates all entries in LEGACY_59_TO_CONCEPT_MAP against CURRICULUM_MAPPING.
 * Throws an explicit Error if any mapping disagrees with CURRICULUM_MAPPING.
 */
export function validateCrosswalkInvariants(): void {
  for (const [legacyLevelStr, entry] of Object.entries(LEGACY_59_TO_CONCEPT_MAP)) {
    const legacyLevel = Number(legacyLevelStr);
    const curriculumConfig = CURRICULUM_MAPPING[entry.mappedLevel];

    if (!curriculumConfig) {
      throw new Error(
        `Crosswalk invariant error: Legacy level ${legacyLevel} maps to level ${entry.mappedLevel}, ` +
        `which does not exist in CURRICULUM_MAPPING.`
      );
    }

    if (curriculumConfig.conceptId !== entry.conceptId) {
      throw new Error(
        `Crosswalk invariant error: Legacy level ${legacyLevel} claims conceptId '${entry.conceptId}', ` +
        `but CURRICULUM_MAPPING level ${entry.mappedLevel} has conceptId '${curriculumConfig.conceptId}'.`
      );
    }
  }
}

/** Legacy levels that are deliberately not in the crosswalk (see the comment above the map). */
export const UNMAPPED_LEGACY_LEVELS: readonly number[] = [23, 35, 45, 48, 59];

/**
 * The tags the seeder gives a question that has no human review decision yet.
 * A legacy level with no crosswalk row gets null, never its own number: the old number
 * means something different in the 93-level scheme.
 */
export function seedTagsForLegacyLevel(legacyLevel: number): { mappedLevel: number | null; conceptId: string | null } {
  const entry = getCrosswalkForLegacyLevel(legacyLevel);
  return entry ? { mappedLevel: entry.mappedLevel, conceptId: entry.conceptId } : { mappedLevel: null, conceptId: null };
}

/**
 * The MongoDB filter the paper generator uses to pick a question for backend level `lvl`.
 * The concept is the stable key (level numbers can move), so it is used when the level has
 * one; otherwise the mapped level. A question a person retired is never served.
 */
export function buildPaperQuestionMatch(lvl: number): Record<string, unknown> {
  const targetConceptId = CURRICULUM_MAPPING[lvl]?.conceptId;
  return {
    ...(targetConceptId ? { conceptId: targetConceptId } : { mappedLevel: lvl }),
    reviewStatus: { $ne: 'retired' },
  };
}
