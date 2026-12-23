import { strict as assert } from 'node:assert';
import { getSeedCompetencyRequirements } from '../db';
import { CURRICULUM_MAPPING } from '../config/curriculumMap';
import { getAssessmentMode } from '../config/assessmentMode';

const VALID_MODES = new Set(['written', 'observed', 'both']);
const EXPECTED_CORE_COUNTS: Record<number, number> = { 0: 6, 1: 7, 2: 8, 3: 9 };

function main(): void {
  const requirements = getSeedCompetencyRequirements();
  assert.ok(Array.isArray(requirements), 'seed requirements must be an array');
  assert.equal(requirements.length, 30, 'seed contains 30 approved/interim core concepts');

  const seen = new Set<string>();
  for (const requirement of requirements) {
    assert.ok(Number.isInteger(requirement.classNumber) && requirement.classNumber >= 0 && requirement.classNumber <= 3,
      `classNumber must be 0–3: ${requirement.conceptId}`);
    assert.ok(Number.isInteger(requirement.level), `level must be an integer: ${requirement.conceptId}`);
    assert.match(requirement.conceptId, /^S\d+\.\d+$/, `conceptId must be a canonical S-code: ${requirement.conceptId}`);
    assert.equal(requirement.conceptId.trim(), requirement.conceptId, 'conceptId cannot contain surrounding whitespace');
    assert.equal(requirement.conceptId, requirement.conceptId.toUpperCase(), 'conceptId must use canonical uppercase');
    assert.ok(!seen.has(requirement.conceptId), `duplicate conceptId: ${requirement.conceptId}`);
    seen.add(requirement.conceptId);
    assert.equal(requirement.isCore, true, `all current seed rows are core: ${requirement.conceptId}`);
    assert.ok(VALID_MODES.has(requirement.assessmentMode), `invalid assessmentMode: ${requirement.conceptId}`);
    assert.equal(requirement.assessmentMode, getAssessmentMode(requirement.conceptId),
      `seed assessmentMode must match merged #850 registry for ${requirement.conceptId}`);

    const curriculum = Object.values(CURRICULUM_MAPPING).find(item => item.conceptId === requirement.conceptId);
    assert.ok(curriculum, `unknown curriculum concept: ${requirement.conceptId}`);
    assert.equal(requirement.level, ({ 0: 46, 1: 60, 2: 77, 3: 91 } as Record<number, number>)[requirement.classNumber], `class-end level mismatch for ${requirement.conceptId}`);
    assert.equal(curriculum.stage - 3, requirement.classNumber, `class mismatch for ${requirement.conceptId}`);
  }

  for (const [classNumberText, expected] of Object.entries(EXPECTED_CORE_COUNTS)) {
    const classNumber = Number(classNumberText);
    const actual = requirements.filter(item => item.classNumber === classNumber && item.isCore).length;
    assert.equal(actual, expected, `Class bucket ${classNumber} should have ${expected} core concepts`);
  }

  assert.deepEqual(
    requirements.filter(item => item.classNumber === 0).map(item => item.conceptId),
    ['S3.1', 'S3.2', 'S3.3', 'S3.4', 'S3.5', 'S3.7'],
    'Balvatika core list must stay aligned with #622 and #836'
  );
  assert.ok(requirements.every(item => item.classNumber <= 3), 'Class 4+ is outside FLN certification scope');
  console.log(`OK — validated ${requirements.length} certification concept requirements.`);
}

main();
