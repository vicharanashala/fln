import assert from 'node:assert';
import { dbStore, Student, EvaluationReport, TeacherObservationRecord } from '../db';
import { computeClass1ReadinessBand, calculateReadinessBandFromRatings, NIPUN_CONCEPTS } from '../services/readinessBand';
import { computeConceptMastery } from '../services/skillStatus';
import { getLevelForConcept, isBalvatikaStage } from '../config/curriculumMap';

async function runCheck() {
  console.log('--- Running Check: Ready for Class 1 Readiness Band (#622) ---');
  await dbStore.init();

  // 1. Verify exact 6 NIPUN concepts
  assert.deepStrictEqual(
    [...NIPUN_CONCEPTS],
    ['S3.1', 'S3.2', 'S3.3', 'S3.4', 'S3.5', 'S3.7'],
    'NIPUN_CONCEPTS must contain exactly the 6 approved concepts (excluding S3.6)'
  );

  // 2. Unit checks on calculateReadinessBandFromRatings
  const allProficient = calculateReadinessBandFromRatings({
    'S3.1': { rating: 'Proficient' },
    'S3.2': { rating: 'Proficient' },
    'S3.3': { rating: 'Proficient' },
    'S3.4': { rating: 'Proficient' },
    'S3.5': { rating: 'Proficient' },
    'S3.7': { rating: 'Proficient' },
  });
  assert.strictEqual(allProficient.band, 'Ready for Class 1');
  assert.strictEqual(allProficient.percentOnTrack, 100);

  const hasBeginner = calculateReadinessBandFromRatings({
    'S3.1': { rating: 'Proficient' },
    'S3.2': { rating: 'Beginner' },
    'S3.3': { rating: 'Proficient' },
    'S3.4': { rating: 'Proficient' },
    'S3.5': { rating: 'Proficient' },
    'S3.7': { rating: 'Proficient' },
  });
  assert.strictEqual(hasBeginner.band, 'Needs support before Class 1');
  assert.strictEqual(hasBeginner.areasToImprove.length, 1);

  const almostReady = calculateReadinessBandFromRatings({
    'S3.1': { rating: 'Proficient' },
    'S3.2': { rating: 'Progressive' },
    'S3.3': { rating: 'Proficient' },
    'S3.4': { rating: 'Proficient' },
    'S3.5': { rating: 'Proficient' },
    'S3.7': { rating: 'Proficient' },
  });
  assert.strictEqual(almostReady.band, 'Almost ready');

  const incomplete = calculateReadinessBandFromRatings({
    'S3.1': { rating: 'Proficient' },
    'S3.2': { rating: 'not_yet_assessed' },
    'S3.3': { rating: 'Proficient' },
    'S3.4': { rating: 'Proficient' },
    'S3.5': { rating: 'Proficient' },
    'S3.7': { rating: 'Proficient' },
  });
  assert.strictEqual(incomplete.band, 'Incomplete');
  assert.deepStrictEqual(incomplete.unassessedConcepts, ['S3.2']);

  // 3. Integration check: 5 concepts from worksheets + 1 observation-only concept
  const studentId = `stud_balv_622_${Date.now()}`;
  const balvatikaStudent: Student = {
    id: studentId,
    name: 'Balvatika Readiness Child',
    schoolId: 'gps-mt-001',
    classGroup: 'Balvatika',
    section: 'A',
    gender: 'Female',
    age: 5,
    currentLevel: 19, // In Balvatika range
    targetLevel: 20,
    levelHistory: [],
    aadharMasked: 'XXXX-XXXX-9999'
  };

  const students = await dbStore.getStudents();
  students.push(balvatikaStudent);

  // Provide worksheet evaluation reports for 5 concepts (S3.1, S3.2, S3.3, S3.4, S3.5)
  // Each has 2-of-3 correct to achieve 'Proficient' rating
  const now = new Date().toISOString();
  const reports = await dbStore.getEvaluationReports();
  const testReport: EvaluationReport = {
    id: `eval_balv_${Date.now()}`,
    studentId: studentId,
    worksheetId: `ws_balv_${Date.now()}`,
    cycle: 'End-of-year',
    score: 10,
    totalQuestions: 15,
    conceptMastery: {},
    narrative: 'Balvatika test evaluation',
    recommendedLevel: 19,
    timestamp: now,
    questionResults: [
      { questionId: 'S3.1_q1', question: 'Count S3.1', submittedAnswer: '3', isCorrect: true },
      { questionId: 'S3.1_q2', question: 'Count S3.1', submittedAnswer: '4', isCorrect: true },
      { questionId: 'S3.1_q3', question: 'Count S3.1', submittedAnswer: '0', isCorrect: false },

      { questionId: 'S3.2_q1', question: 'Numeral S3.2', submittedAnswer: '5', isCorrect: true },
      { questionId: 'S3.2_q2', question: 'Numeral S3.2', submittedAnswer: '5', isCorrect: true },
      { questionId: 'S3.2_q3', question: 'Numeral S3.2', submittedAnswer: '1', isCorrect: false },

      { questionId: 'S3.3_q1', question: 'Compare S3.3', submittedAnswer: '2', isCorrect: true },
      { questionId: 'S3.3_q2', question: 'Compare S3.3', submittedAnswer: '2', isCorrect: true },
      { questionId: 'S3.3_q3', question: 'Compare S3.3', submittedAnswer: '7', isCorrect: false },

      { questionId: 'S3.4_q1', question: 'Order S3.4', submittedAnswer: '1', isCorrect: true },
      { questionId: 'S3.4_q2', question: 'Order S3.4', submittedAnswer: '1', isCorrect: true },
      { questionId: 'S3.4_q3', question: 'Order S3.4', submittedAnswer: '9', isCorrect: false },

      { questionId: 'S3.5_q1', question: 'Classify S3.5', submittedAnswer: '4', isCorrect: true },
      { questionId: 'S3.5_q2', question: 'Classify S3.5', submittedAnswer: '4', isCorrect: true },
      { questionId: 'S3.5_q3', question: 'Classify S3.5', submittedAnswer: '0', isCorrect: false },
    ]
  };
  reports.push(testReport);

  try {
    // Before teacher observation on S3.7 is added:
    // S3.7 has no attempts, so band must be 'Incomplete'
    const resBeforeObs = await computeClass1ReadinessBand(studentId, 'End-of-year');
    assert.notStrictEqual(resBeforeObs, null);
    assert.strictEqual(
      resBeforeObs?.band,
      'Incomplete',
      'Without S3.7 observation or worksheet, readiness band must be Incomplete'
    );
    assert.deepStrictEqual(resBeforeObs?.unassessedConcepts, ['S3.7']);

    // Now add teacher observation for S3.7 for cycle 'End-of-year'
    const obsRecord: TeacherObservationRecord = {
      id: `obs_balv_${Date.now()}`,
      studentId: studentId,
      conceptId: 'S3.7',
      teacherId: 't_001',
      teacherEmail: 'teacher@fln.org',
      schoolId: 'gps-mt-001',
      classId: 'c_balv',
      cycle: 'End-of-year',
      rating: 'Proficient',
      notYetAssessed: false,
      observedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    await dbStore.upsertObservationRecord(obsRecord);

    // Now recompute for 'End-of-year' cycle:
    // All 6 concepts are now Proficient (5 from worksheet + 1 from teacher observation)
    const resAfterObs = await computeClass1ReadinessBand(studentId, 'End-of-year');
    assert.notStrictEqual(resAfterObs, null);
    assert.strictEqual(
      resAfterObs?.band,
      'Ready for Class 1',
      'When S3.7 observation is Proficient, band must be Ready for Class 1'
    );
    assert.strictEqual(resAfterObs?.percentOnTrack, 100);
    assert.deepStrictEqual(resAfterObs?.unassessedConcepts, []);

    // Recomputing for a different cycle (e.g. 'Baseline') where S3.7 was not observed:
    const resBaseline = await computeClass1ReadinessBand(studentId, 'Baseline');
    assert.strictEqual(
      resBaseline?.band,
      'Incomplete',
      'Baseline cycle without S3.7 observation must remain Incomplete'
    );

    console.log('✓ All checks passed for #622 Ready for Class 1 Readiness Band!');
  } finally {
    // Clean up temporary in-memory records
    const sIdx = students.findIndex(s => s.id === studentId);
    if (sIdx !== -1) students.splice(sIdx, 1);
    const rIdx = reports.findIndex(r => r.studentId === studentId);
    if (rIdx !== -1) reports.splice(rIdx, 1);
    if ((dbStore as any).data?.teacherObservationRecords) {
      const obsList = (dbStore as any).data.teacherObservationRecords;
      const filtered = obsList.filter((o: any) => o.studentId !== studentId);
      (dbStore as any).data.teacherObservationRecords = filtered;
    }
    if ((dbStore as any).save) {
      await (dbStore as any).save();
    }
  }
}

// ---------------------------------------------------------------------------
// Second part: cycle filter, Balvatika-only rule, observation rules, rounding,
// area ordering, and the default cycle. Added so the automatic checks catch a
// change to any of these rules.
// ---------------------------------------------------------------------------
const CONCEPTS = [...NIPUN_CONCEPTS] as string[];
type Cyc = 'Baseline' | 'Mid-year' | 'End-of-year';

async function runRuleChecks() {
  console.log('--- Running Check: readiness band rules (cycle, stage, observations) ---');
  await dbStore.init();
  const students = await dbStore.getStudents();
  const reports = await dbStore.getEvaluationReports();
  const now = new Date().toISOString();
  const tag = `r622_${Date.now()}`;
  const ids: string[] = [];

  const addStudent = (name: string, level: number) => {
    const id = `${tag}_${name}`;
    ids.push(id);
    students.push({
      id, name: id, schoolId: 'gps-mt-001', classGroup: 'Balvatika', section: 'A', gender: 'Female',
      age: 5, currentLevel: level, targetLevel: level + 1, levelHistory: [], aadharMasked: 'XXXX-XXXX-9999'
    } as Student);
    return id;
  };
  // `correct` of 3 questions right on every one of the six concepts.
  const addReport = (studentId: string, cycle: Cyc | undefined, correct: number, only: string[] = CONCEPTS) => {
    reports.push({
      id: `${studentId}_${cycle}_${correct}`, studentId, worksheetId: 'ws', cycle, score: 0, totalQuestions: 3 * only.length,
      conceptMastery: {}, narrative: '', recommendedLevel: 19, timestamp: now,
      questionResults: only.flatMap(c => [0, 1, 2].map(i => ({
        questionId: `${c}_q${i}`, question: c, submittedAnswer: '1', isCorrect: i < correct
      })))
    } as EvaluationReport);
  };
  const addObs = (studentId: string, conceptId: string, rating: string | undefined, notYetAssessed = false, cycle: Cyc = 'End-of-year') =>
    dbStore.upsertObservationRecord({
      id: `obs_${studentId}_${conceptId}_${cycle}`, studentId, conceptId, teacherId: 't_001', teacherEmail: 'teacher@fln.org',
      schoolId: 'gps-mt-001', classId: 'c_balv', cycle, rating, notYetAssessed, observedAt: now, createdAt: now, updatedAt: now
    } as TeacherObservationRecord);
  const band = async (id: string, cycle?: Cyc) => (await computeClass1ReadinessBand(id, cycle))?.band ?? null;

  try {
    // R1. Rounding of percentOnTrack: 4 of 6 -> 67 (floor would give 66), 1 of 6 -> 17 (floor 16).
    const four = calculateReadinessBandFromRatings(Object.fromEntries(CONCEPTS.map((c, i) => [c, { rating: i < 4 ? 'Proficient' : 'Progressive' }])));
    assert.strictEqual(four.percentOnTrack, 67);
    assert.strictEqual(four.band, 'Almost ready');
    const one = calculateReadinessBandFromRatings(Object.fromEntries(CONCEPTS.map((c, i) => [c, { rating: i < 1 ? 'Proficient' : 'Progressive' }])));
    assert.strictEqual(one.percentOnTrack, 17);

    // R2. areasToImprove: Beginner first, then Progressive, at most 3, with the level title and concept id.
    const mixed = calculateReadinessBandFromRatings({
      'S3.1': { rating: 'Progressive' }, 'S3.2': { rating: 'Progressive' }, 'S3.3': { rating: 'Beginner' },
      'S3.4': { rating: 'Progressive' }, 'S3.5': { rating: 'Beginner' }, 'S3.7': { rating: 'Proficient' },
    });
    assert.strictEqual(mixed.band, 'Needs support before Class 1');
    assert.strictEqual(mixed.areasToImprove.length, 3, 'at most 3 areas are listed');
    assert.ok(mixed.areasToImprove[0].endsWith('(S3.3)') && mixed.areasToImprove[1].endsWith('(S3.5)'), 'Beginner concepts come first, in concept order');
    assert.ok(mixed.areasToImprove[2].endsWith('(S3.1)'), 'then the first Progressive concept');
    assert.ok(mixed.areasToImprove[0].startsWith(getLevelForConcept('S3.3')!.levelTitle), 'each area shows the level title');

    // R3. A rating the band does not know counts as not yet assessed, never as Proficient.
    const bogus = calculateReadinessBandFromRatings(Object.fromEntries(CONCEPTS.map(c => [c, { rating: c === 'S3.1' ? 'Expert' : 'Proficient' }])));
    assert.strictEqual(bogus.band, 'Incomplete');
    assert.deepStrictEqual(bogus.unassessedConcepts, ['S3.1']);

    // R4. Unknown student gives no band.
    assert.strictEqual(await computeClass1ReadinessBand(`${tag}_nobody`, 'End-of-year'), null);

    // R5. Cycle filter: 0 of 3 at Baseline and 3 of 3 at End-of-year gives Ready for Class 1 at End-of-year, and Needs support at Baseline.
    const a = addStudent('cycle', 19);
    addReport(a, 'Baseline', 0);
    addReport(a, 'End-of-year', 3);
    assert.strictEqual(await band(a, 'End-of-year'), 'Ready for Class 1');
    assert.strictEqual((await computeClass1ReadinessBand(a, 'End-of-year'))?.percentOnTrack, 100);
    assert.strictEqual(await band(a, 'Baseline'), 'Needs support before Class 1');
    assert.strictEqual(await band(a, 'Mid-year'), 'Incomplete', 'a cycle with no evidence is Incomplete');

    // R6. Default cycle is End-of-year.
    assert.strictEqual(await band(a), 'Ready for Class 1');

    // R7. A report with no cycle counts as Baseline, and the mastery function without a cycle still counts every report.
    const b = addStudent('nocycle', 19);
    addReport(b, undefined, 3);
    assert.strictEqual(await band(b, 'Baseline'), 'Ready for Class 1');
    assert.strictEqual(await band(b, 'End-of-year'), 'Incomplete');
    const all = await computeConceptMastery(a);
    assert.strictEqual(all!['S3.1'].evidenceCount, 6, 'without a cycle both reports (3 + 3 answers) count');
    assert.strictEqual((await computeConceptMastery(a, 'End-of-year'))!['S3.1'].evidenceCount, 3);
    assert.strictEqual((await computeConceptMastery(a, 'Baseline'))!['S3.1'].rating, 'Beginner');

    // R8. Balvatika only: no band for a child in Class 1 or later, even with six Proficient observations; boundaries follow isBalvatikaStage.
    const levels = Array.from({ length: 109 }, (_, i) => i + 1).filter(isBalvatikaStage);
    const first = Math.min(...levels), last = Math.max(...levels);
    assert.ok(first <= 19 && last >= 46, 'Balvatika covers levels 19 to 46');
    for (const [name, lvl, expectBand] of [['first', first, true], ['last', last, true], ['below', first - 1, false], ['above', last + 1, false], ['l47', 47, false]] as const) {
      const sid = addStudent(`stage_${name}`, lvl);
      for (const c of CONCEPTS) await addObs(sid, c, 'Proficient');
      assert.strictEqual(await band(sid, 'End-of-year'), expectBand ? 'Ready for Class 1' : null, `level ${lvl}`);
    }

    // R9. Teacher observation overrides the worksheet rating, in both directions.
    const d = addStudent('override_down', 19);
    addReport(d, 'End-of-year', 3);
    await addObs(d, 'S3.1', 'Beginner');
    assert.strictEqual(await band(d, 'End-of-year'), 'Needs support before Class 1');
    const e = addStudent('override_up', 19);
    addReport(e, 'End-of-year', 0);
    for (const c of CONCEPTS) await addObs(e, c, 'Proficient');
    assert.strictEqual(await band(e, 'End-of-year'), 'Ready for Class 1');

    // R10. An observation marked not yet assessed is ignored, even if it carries a rating.
    const f = addStudent('notassessed', 19);
    addReport(f, 'End-of-year', 3);
    await addObs(f, 'S3.1', 'Beginner', true);
    assert.strictEqual(await band(f, 'End-of-year'), 'Ready for Class 1');
    const g = addStudent('notassessed_only', 19);
    addReport(g, 'End-of-year', 3, CONCEPTS.filter(c => c !== 'S3.7'));
    await addObs(g, 'S3.7', 'Proficient', true);
    assert.strictEqual(await band(g, 'End-of-year'), 'Incomplete');

    // R11. Observations of another cycle and concepts outside the six do not count.
    const h = addStudent('othercycle', 19);
    addReport(h, 'End-of-year', 3);
    await addObs(h, 'S3.1', 'Beginner', false, 'Baseline');
    await addObs(h, 'S3.6', 'Beginner');
    assert.strictEqual(await band(h, 'End-of-year'), 'Ready for Class 1');

    // R12. One answered question on a concept is one attempt: Progressive, so Almost ready.
    const i = addStudent('single', 19);
    reports.push({
      id: `${i}_one`, studentId: i, worksheetId: 'ws', cycle: 'End-of-year', score: 0, totalQuestions: 6, conceptMastery: {}, narrative: '',
      recommendedLevel: 19, timestamp: now,
      questionResults: CONCEPTS.map(c => ({ questionId: `${c}_q0`, question: c, submittedAnswer: '1', isCorrect: true }))
    } as EvaluationReport);
    assert.strictEqual(await band(i, 'End-of-year'), 'Almost ready');

    // R13. No evidence at all is Incomplete with all six concepts listed.
    const j = addStudent('empty', 19);
    const empty = await computeClass1ReadinessBand(j, 'End-of-year');
    assert.strictEqual(empty?.band, 'Incomplete');
    assert.deepStrictEqual(empty?.unassessedConcepts, CONCEPTS);

    console.log('✓ All rule checks passed for #622 (cycle, Balvatika-only, observations, rounding, areas)');
  } finally {
    for (const id of ids) {
      const sIdx = students.findIndex(s => s.id === id);
      if (sIdx !== -1) students.splice(sIdx, 1);
      for (let k = reports.length - 1; k >= 0; k--) if (reports[k].studentId === id) reports.splice(k, 1);
    }
    const data = (dbStore as any).data;
    if (data?.teacherObservationRecords) {
      data.teacherObservationRecords = data.teacherObservationRecords.filter((o: any) => !String(o.studentId).startsWith(tag));
    }
    if ((dbStore as any).save) await (dbStore as any).save();
  }
}

runCheck()
  .then(runRuleChecks)
  .catch(err => {
    console.error('Check failed:', err);
    process.exit(1);
  });
