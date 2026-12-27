/**
 * Demo seed script for SRS R-7 certification feature.
 *
 * Picks 5 students from the seeded dataset and runs concept-level certification
 * with canonical S-code levels to exercise active, incomplete, and review_needed
 * outcomes before opening the UI.
 *
 * Usage:
 *   npx tsx backend/src/scripts/demo-cert.ts
 *
 * Requires `npm run seed --workspace @fln/backend` to have been run first
 * (so students exist in Mongo).
 */
import 'dotenv/config';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// Load .env from backend/ regardless of cwd (this script may be invoked
// from the repo root via `npx tsx backend/src/scripts/demo-cert.ts`).
const __dotenv_dir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dotenv_dir, '..', '..', '.env') });

import { connectDB, dbStore } from '../db';
import { runCertificationEligibilityForStudent } from '../services/certificationRecords';

const CLASS_NUMBER = 3;
const LEVEL = 91;

// Pass --reset to wipe the demo students' Certifications
// before re-seeding. Use this before each mentor demo for a guaranteed clean state.
const RESET = process.argv.includes('--reset');

async function resetDemoStudents(studentIds: string[]): Promise<void> {
  const db = (dbStore as any).mongoDb;
  if (!db) {
    console.warn('  (could not access mongo client — skipping reset)');
    return;
  }
  await db.collection('certifications').deleteMany({ studentId: { $in: studentIds } });
  console.log(`  Reset: deleted Certifications for ${studentIds.length} demo students.`);
}

// Class 3 core concepts (mirrors competencyRequirements.seed.json).
const CLASS3_CORE_CONCEPTS = [
  'S6.4',
  'S6.5',
  'S6.6',
  'S6.7',
  'S6.8',
  'S6.9',
  'S6.10',
  'S6.12',
  'S6.13',
] as const;

const TS_NOW = () => new Date().toISOString();

async function pickStudent(classGroup: string, idx: number) {
  const students = await dbStore.getStudents();
  const matched = students.filter((s) => s.classGroup === classGroup);
  if (matched.length <= idx) {
    throw new Error(`Need at least ${idx + 1} students in ${classGroup}. Run \`npm run seed\` first.`);
  }
  return matched[idx];
}

async function main() {
  console.log('Connecting to MongoDB…');
  await connectDB();
  await dbStore.init();
  console.log('Connected.\n');

  if (RESET) {
    console.log('--reset flag detected — wiping demo students\' EvaluationReports and Certifications first…');
    const demoIds = [
      (await pickStudent(`Class ${CLASS_NUMBER}`, 0)).id,
      (await pickStudent(`Class ${CLASS_NUMBER}`, 1)).id,
      (await pickStudent(`Class ${CLASS_NUMBER}`, 2)).id,
      (await pickStudent(`Class ${CLASS_NUMBER}`, 3)).id,
      (await pickStudent(`Class ${CLASS_NUMBER}`, 4)).id,
    ];
    await resetDemoStudents(demoIds);
    console.log('');
  }

  // ────────────────────────────────────────────────────────────────
  // STUDENT A — all core concepts leveled (including Beginner) → COMPLETE (ACTIVE)
  // ────────────────────────────────────────────────────────────────
  const studentA = await pickStudent(`Class ${CLASS_NUMBER}`, 0);
  const allComplete = Object.fromEntries(
    CLASS3_CORE_CONCEPTS.map((c, idx) => [c, (['Beginner', 'Progressive', 'Proficient'] as const)[idx % 3]])
  ) as Record<string, 'Beginner' | 'Progressive' | 'Proficient'>;

  console.log(`▶ Student A: ${studentA.name} (${studentA.id})`);
  console.log('  Running concept-level certification with all 9 Class 3 core concepts leveled');
  await runCertificationEligibilityForStudent(studentA, TS_NOW(), allComplete);
  console.log('  Expected: outcome = complete → cert status = active\n');

  // ────────────────────────────────────────────────────────────────
  // STUDENT B — all Beginner → still COMPLETE (no pass/fail cutoff)
  // ────────────────────────────────────────────────────────────────
  const studentB = await pickStudent(`Class ${CLASS_NUMBER}`, 1);
  const allBeginner = Object.fromEntries(
    CLASS3_CORE_CONCEPTS.map((c) => [c, 'Beginner'])
  ) as Record<string, 'Beginner'>;

  console.log(`▶ Student B: ${studentB.name} (${studentB.id})`);
  console.log('  Running concept-level certification with all 9 core concepts at Beginner');
  await runCertificationEligibilityForStudent(studentB, TS_NOW(), allBeginner);
  console.log('  Expected: outcome = complete → cert status = active\n');

  // ────────────────────────────────────────────────────────────────
  // STUDENT C — was complete (active cert), then S6.12 marked not_yet_assessed → REVIEW_NEEDED
  // ────────────────────────────────────────────────────────────────
  const studentC = await pickStudent(`Class ${CLASS_NUMBER}`, 2);
  const s612Unassessed: Record<string, 'Beginner' | 'Progressive' | 'Proficient' | 'not_yet_assessed'> = {
    ...allComplete,
    'S6.12': 'not_yet_assessed',
  };

  console.log(`▶ Student C: ${studentC.name} (${studentC.id})`);
  console.log('  Step 1 — all core concepts leveled → cert becomes ACTIVE');
  await runCertificationEligibilityForStudent(studentC, TS_NOW(), allComplete);
  console.log('  Step 2 — S6.12 becomes not_yet_assessed → cert becomes REVIEW_NEEDED');
  await runCertificationEligibilityForStudent(studentC, TS_NOW(), s612Unassessed);
  console.log('  Expected: reviewReason = "New evidence — not yet assessed: S6.12"\n');

  // ────────────────────────────────────────────────────────────────
  // STUDENT D — never assessed on S6.12 → INCOMPLETE (no cert row created)
  // ────────────────────────────────────────────────────────────────
  const studentD = await pickStudent(`Class ${CLASS_NUMBER}`, 3);

  console.log(`▶ Student D: ${studentD.name} (${studentD.id})`);
  console.log('  Running concept-level certification with S6.12 = not_yet_assessed');
  await runCertificationEligibilityForStudent(studentD, TS_NOW(), s612Unassessed);
  console.log('  Expected: outcome = incomplete → unassessedConcepts = ["S6.12"] (no cert row created)\n');

  // ────────────────────────────────────────────────────────────────
  // STUDENT E — second review_needed case (S6.8 not_yet_assessed for Revoke demo)
  // ────────────────────────────────────────────────────────────────
  const studentE = await pickStudent(`Class ${CLASS_NUMBER}`, 4);
  const s68Unassessed: Record<string, 'Beginner' | 'Progressive' | 'Proficient' | 'not_yet_assessed'> = {
    ...allComplete,
    'S6.8': 'not_yet_assessed',
  };

  console.log(`▶ Student E: ${studentE.name} (${studentE.id})`);
  console.log('  Step 1 — all core concepts leveled → cert becomes ACTIVE');
  await runCertificationEligibilityForStudent(studentE, TS_NOW(), allComplete);
  console.log('  Step 2 — S6.8 becomes not_yet_assessed → cert becomes REVIEW_NEEDED');
  await runCertificationEligibilityForStudent(studentE, TS_NOW(), s68Unassessed);
  console.log('  Expected: reviewReason = "New evidence — not yet assessed: S6.8"\n');

  console.log('─────────────────────────────────────────────────────────');
  console.log('Demo seed complete.');
  console.log('Open the browser as superadmin@fln.org and click "Certification Reviews" in the sidebar.');
  console.log('You should see:');
  console.log('  • Student A, Student B — status: active');
  console.log('  • Student C — status: review_needed (unassessed: S6.12) — demo CONFIRM on this one');
  console.log('  • Student E — status: review_needed (unassessed: S6.8)  — demo REVOKE on this one');
  console.log('Student D will NOT have a cert row (incomplete core concept list).');
  console.log('─────────────────────────────────────────────────────────');

  process.exit(0);
}

main().catch((err) => {
  console.error('Demo seed failed:', err);
  process.exit(1);
});
