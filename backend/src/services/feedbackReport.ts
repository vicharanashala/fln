import {
  CURRICULUM_MAPPING,
  getConceptForLevel,
  getLevelForConcept,
  type LevelConceptConfig,
} from '../config/curriculumMap';
import { CORE_CONCEPT_IDS_BY_CLASS } from '../config/certificationRequirements';
import { getCompetencyForConcept, type NcfCompetencyCode } from '../config/ncfCompetencies';
import { NCF_COMPETENCY_NAME_BY_CODE } from '../config/ncfCompetencyLabels';
import { getAssessmentMode, type AssessmentMode } from '../config/assessmentMode';
import { effectiveHardPrerequisiteGroups } from '../competencyPrerequisites';
import { CYCLE_NAMES, type CycleName } from '../curriculum.types';
import { type TeacherObservationRecord } from '../assessment.types';
import { type EvaluationReport } from '../evaluation.types';
import { dbStore, type Question, type Student } from '../db';
import { conceptIdFromQuestionId } from '../studentHistory';
import { parseClassNumber } from './certificationRecords';
import {
  MASTERY_RULE_VERSION,
  rateConceptAttempts,
  type ConceptRating,
} from './skillStatus';

export type ConceptLevel = 'Beginner' | 'Progressive' | 'Proficient';
export type ConceptFeedbackStatus = ConceptLevel | 'not_yet_assessed';
export type FeedbackEvidenceSource = 'written' | 'observed' | 'both';

export interface ConceptWrittenEvidence {
  attempts: number;
  correct: number;
  rating: ConceptFeedbackStatus;
  ruleVersion: string | null;
}

export interface ConceptObservedEvidence {
  rating: ConceptLevel;
  observedAt: string;
  selfCorrected?: boolean;
  strategyUsed?: string;
}

export interface ConceptFeedbackItem {
  id: string;
  title: string;
  levelNumber: number;
  strand: string;
  level: ConceptLevel;
  core: boolean;
  assessmentMode: AssessmentMode | null;
  evidenceSource: FeedbackEvidenceSource;
  evidenceCompleteness: 'complete' | 'partial';
  missingEvidenceModes: ('written' | 'observed')[];
  evidenceConflict: boolean;
  writtenEvidence: ConceptWrittenEvidence | null;
  observedEvidence: ConceptObservedEvidence | null;
  prerequisitesSatisfied: boolean;
  blockedByPrerequisites: string[];
}

export interface CompetencyFeedback {
  competency: string;
  competencyCode: NcfCompetencyCode | 'Other';
  competencyName: string;
  level: ConceptLevel;
  concepts: ConceptFeedbackItem[];
}

export interface ConceptCatalogEntry {
  id: string;
  title: string;
  levelNumber: number;
  strand: string;
  competency: string;
  core: boolean;
  assessmentMode: AssessmentMode | null;
  prerequisiteIds: string[];
}

export interface FeedbackReport {
  studentId: string;
  displayId?: string;
  studentName: string;
  classGroup: string;
  section?: string;
  classNumber: number;
  schoolId: string;
  schoolName?: string;
  cycle: CycleName;
  lastAssessedAt: string | null;
  ruleVersions: {
    writtenMastery: string;
    combinationPolicy: string;
  };
  competencies: CompetencyFeedback[];
  strengths: string[];
  challenges: string[];
  suggestions: string[];
  notYetAssessed: string[];
  conceptCatalog: Record<string, ConceptCatalogEntry>;
}

/**
 * Typed error raised when a student or requested assessment scope is invalid
 * or outside FLN coverage (Balvatika through Class 3).
 */
export class FeedbackScopeError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode: number = 400) {
    super(message);
    this.name = 'FeedbackScopeError';
    this.statusCode = statusCode;
  }
}

const LEVEL_RANK: Record<ConceptLevel, number> = {
  Beginner: 0,
  Progressive: 1,
  Proficient: 2,
};

const COMPETENCY_ORDER: readonly NcfCompetencyCode[] = [
  'C-8.1',
  'C-8.2',
  'C-8.3',
  'C-8.4',
  'C-8.5',
  'C-8.6',
  'C-8.7',
  'C-8.8',
  'C-8.9',
  'C-8.10',
  'C-8.11',
  'C-8.12',
  'C-8.13',
];

const VALID_CYCLES: ReadonlySet<string> = new Set(CYCLE_NAMES);

function timeOf(iso?: string | null): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function isConceptLevel(value: unknown): value is ConceptLevel {
  return value === 'Beginner' || value === 'Progressive' || value === 'Proficient';
}

/**
 * Combines written and observed evidence according to the concept's configured
 * assessment mode.
 *
 * Provisional combination rule when `mode === 'both'` (or unspecified) and both
 * sources exist: matches the already-merged precedent in `readinessBand.ts`
 * (teacher observation overrides written rating). Issue #836 proposes `min`,
 * which remains pending curriculum-lead approval; both raw evidence records
 * and `evidenceConflict` are preserved on every concept item so teacher UI
 * and future policy updates remain transparent.
 */
export function resolveConceptEvidence(
  mode: AssessmentMode | undefined,
  written: { attempts: number; correct: number; result: { rating: ConceptRating; ruleVersion: string | null } } | null,
  observation: TeacherObservationRecord | null,
): {
  level: ConceptFeedbackStatus;
  evidenceSource: FeedbackEvidenceSource | null;
  evidenceCompleteness: 'complete' | 'partial' | 'missing';
  missingEvidenceModes: ('written' | 'observed')[];
  evidenceConflict: boolean;
  writtenEvidence: ConceptWrittenEvidence | null;
  observedEvidence: ConceptObservedEvidence | null;
} {
  const hasWritten = Boolean(written && written.attempts > 0 && isConceptLevel(written.result.rating));
  const writtenEvidence: ConceptWrittenEvidence | null = hasWritten && written
    ? {
        attempts: written.attempts,
        correct: written.correct,
        rating: written.result.rating,
        ruleVersion: written.result.ruleVersion,
      }
    : null;

  const hasObserved = Boolean(observation && !observation.notYetAssessed && isConceptLevel(observation.rating));
  const observedEvidence: ConceptObservedEvidence | null = hasObserved && observation
    ? {
        rating: observation.rating,
        observedAt: observation.observedAt,
        ...(observation.selfCorrected !== undefined ? { selfCorrected: observation.selfCorrected } : {}),
        ...(observation.strategyUsed ? { strategyUsed: observation.strategyUsed } : {}),
      }
    : null;

  if (mode === 'written') {
    if (!writtenEvidence || !isConceptLevel(writtenEvidence.rating)) {
      return {
        level: 'not_yet_assessed',
        evidenceSource: null,
        evidenceCompleteness: 'missing',
        missingEvidenceModes: ['written'],
        evidenceConflict: false,
        writtenEvidence: null,
        observedEvidence: null,
      };
    }
    return {
      level: writtenEvidence.rating,
      evidenceSource: 'written',
      evidenceCompleteness: 'complete',
      missingEvidenceModes: [],
      evidenceConflict: false,
      writtenEvidence,
      observedEvidence: null,
    };
  }

  if (mode === 'observed') {
    if (!observedEvidence) {
      return {
        level: 'not_yet_assessed',
        evidenceSource: null,
        evidenceCompleteness: 'missing',
        missingEvidenceModes: ['observed'],
        evidenceConflict: false,
        writtenEvidence: null,
        observedEvidence: null,
      };
    }
    return {
      level: observedEvidence.rating,
      evidenceSource: 'observed',
      evidenceCompleteness: 'complete',
      missingEvidenceModes: [],
      evidenceConflict: false,
      writtenEvidence: null,
      observedEvidence,
    };
  }

  // mode === 'both' or unspecified (undefined for non-core Classes 1–3 concepts)
  if (writtenEvidence && isConceptLevel(writtenEvidence.rating) && observedEvidence) {
    const conflict = writtenEvidence.rating !== observedEvidence.rating;
    return {
      level: observedEvidence.rating,
      evidenceSource: 'both',
      evidenceCompleteness: 'complete',
      missingEvidenceModes: [],
      evidenceConflict: conflict,
      writtenEvidence,
      observedEvidence,
    };
  }

  if (writtenEvidence && isConceptLevel(writtenEvidence.rating)) {
    return {
      level: writtenEvidence.rating,
      evidenceSource: 'written',
      evidenceCompleteness: mode === 'both' ? 'partial' : 'complete',
      missingEvidenceModes: mode === 'both' ? ['observed'] : [],
      evidenceConflict: false,
      writtenEvidence,
      observedEvidence: null,
    };
  }

  if (observedEvidence) {
    return {
      level: observedEvidence.rating,
      evidenceSource: 'observed',
      evidenceCompleteness: mode === 'both' ? 'partial' : 'complete',
      missingEvidenceModes: mode === 'both' ? ['written'] : [],
      evidenceConflict: false,
      writtenEvidence: null,
      observedEvidence,
    };
  }

  return {
    level: 'not_yet_assessed',
    evidenceSource: null,
    evidenceCompleteness: 'missing',
    missingEvidenceModes: mode === 'both' ? ['written', 'observed'] : ['written'],
    evidenceConflict: false,
    writtenEvidence: null,
    observedEvidence: null,
  };
}

function competencyMetadata(conceptId: string): {
  competency: string;
  competencyCode: NcfCompetencyCode | 'Other';
  competencyName: string;
} {
  const code = getCompetencyForConcept(conceptId);
  if (!code) {
    return {
      competency: 'Other',
      competencyCode: 'Other',
      competencyName: 'Other',
    };
  }
  const name = NCF_COMPETENCY_NAME_BY_CODE[code];
  return {
    competency: `${code}: ${name}`,
    competencyCode: code,
    competencyName: name,
  };
}

function resolveQuestionConceptId(
  questionId: string,
  studentId: string,
  wsQuestionMap: Map<string, Question>,
): string | undefined {
  const question = wsQuestionMap.get(questionId);
  if (question) {
    if (question.conceptId && getLevelForConcept(question.conceptId)) {
      return question.conceptId;
    }
    if (typeof question.source_level === 'number') {
      const cfg = getConceptForLevel(question.source_level);
      if (cfg) return cfg.conceptId;
    }
  }

  const direct = conceptIdFromQuestionId(questionId);
  if (direct) return direct;

  // worksheets.ts stores student-prefixed IDs: `${student.id}_${q.question_id}`
  const prefix = `${studentId}_`;
  if (questionId.startsWith(prefix)) {
    const stripped = questionId.slice(prefix.length);
    const fromStripped = conceptIdFromQuestionId(stripped);
    if (fromStripped) return fromStripped;
  }

  return undefined;
}

/**
 * Evaluates whether a concept's hard prerequisites are satisfied against the
 * student's assessed levels in this cycle.
 *
 * A prerequisite `p` is unmet if `p` was assessed in this cycle and did not
 * achieve `'Proficient'`. Unassessed prerequisites from prior classes are not
 * treated as failures; unassessed same-stage prerequisites do not manufacture
 * false blocks when only a single target concept was assessed.
 */
function collectTransitiveUnmetPrereqs(
  conceptId: string,
  levelByConcept: ReadonlyMap<string, ConceptLevel>,
  visited: Set<string>,
): { satisfied: boolean; blockedBy: string[] } {
  if (visited.has(conceptId)) {
    return { satisfied: true, blockedBy: [] };
  }
  visited.add(conceptId);

  const groups = effectiveHardPrerequisiteGroups(conceptId);
  if (groups.length === 0) {
    visited.delete(conceptId);
    return { satisfied: true, blockedBy: [] };
  }

  const blockedSet = new Set<string>();
  for (const group of groups) {
    const groupBlocked: string[] = [];
    for (const prereqId of group.memberIds) {
      const prereqLevel = levelByConcept.get(prereqId);
      if (prereqLevel === 'Proficient') {
        continue;
      }
      if (prereqLevel !== undefined) {
        groupBlocked.push(prereqId);
      } else {
        // Walk recursively through unassessed intermediate nodes so foundational
        // assessed failures are not skipped when an intermediate concept wasn't assessed.
        const sub = collectTransitiveUnmetPrereqs(prereqId, levelByConcept, visited);
        if (!sub.satisfied) {
          groupBlocked.push(...sub.blockedBy);
        }
      }
    }
    if (groupBlocked.length === 0) {
      visited.delete(conceptId);
      return { satisfied: true, blockedBy: [] };
    }
    for (const id of groupBlocked) blockedSet.add(id);
  }

  visited.delete(conceptId);
  return { satisfied: false, blockedBy: Array.from(blockedSet) };
}

function checkPrerequisites(
  conceptId: string,
  levelByConcept: ReadonlyMap<string, ConceptLevel>,
): { satisfied: boolean; blockedBy: string[] } {
  return collectTransitiveUnmetPrereqs(conceptId, levelByConcept, new Set<string>());
}

function lowerLevel(a: ConceptLevel, b: ConceptLevel): ConceptLevel {
  return LEVEL_RANK[a] <= LEVEL_RANK[b] ? a : b;
}

/**
 * Builds a deterministic, evidence-backed per-concept feedback report for a
 * student (Balvatika through Class 3) in a given assessment cycle.
 */
export async function buildFeedbackReport(
  studentId: string,
  cycle: CycleName,
  opts?: { student?: Student },
): Promise<FeedbackReport> {
  if (!VALID_CYCLES.has(cycle)) {
    throw new FeedbackScopeError(`Invalid assessment cycle: "${cycle}"`, 400);
  }

  const student = opts?.student ?? (await dbStore.getStudentById(studentId));
  if (!student) {
    throw new FeedbackScopeError(`Student "${studentId}" not found`, 404);
  }

  const classNumber = parseClassNumber(student.classGroup);
  if (classNumber === null || classNumber < 0 || classNumber > 3) {
    throw new FeedbackScopeError(
      `Feedback reports cover Balvatika through Class 3; student class "${student.classGroup ?? ''}" is out of scope.`,
      400,
    );
  }

  const targetStage = classNumber + 3; // Balvatika = Stage 3 .. Class 3 = Stage 6
  const coreSet = CORE_CONCEPT_IDS_BY_CLASS[classNumber] ?? new Set<string>();

  const [allReports, rawObservations, school] = await Promise.all([
    dbStore.getEvaluationReports({ studentIds: [studentId] }),
    dbStore.getObservationRecordsForStudent(studentId, cycle),
    student.schoolId ? dbStore.getSchoolById(student.schoolId) : Promise.resolve(null),
  ]);

  const nonDiagnosticReports = allReports.filter(
    (r: EvaluationReport) => r.studentId === studentId && r.worksheetId && r.worksheetId !== 'diagnostic',
  );

  const worksheetIds = Array.from(new Set(nonDiagnosticReports.map(r => r.worksheetId)));
  const worksheets = await dbStore.getWorksheetsByIds(worksheetIds);
  const worksheetById = new Map(worksheets.map(w => [w.id, w]));

  // Cycle isolation: prefer report.cycle, then worksheet.cycle; cycleless
  // non-diagnostic legacy worksheet reports belong only to Baseline.
  const cycleReports = nonDiagnosticReports
    .map((report, index) => ({
      report,
      index,
      resolvedCycle: report.cycle ?? worksheetById.get(report.worksheetId)?.cycle ?? 'Baseline',
    }))
    .filter(item => item.resolvedCycle === cycle)
    .sort((a, b) => timeOf(a.report.timestamp) - timeOf(b.report.timestamp) || a.index - b.index);

  // Deduplicate written attempts per (worksheetId, questionId), latest report wins
  const dedupAttempts = new Map<string, { conceptId: string; isCorrect: boolean }>();
  const evidenceTimestamps: string[] = [];

  for (const { report } of cycleReports) {
    if (report.timestamp) evidenceTimestamps.push(report.timestamp);
    if (!Array.isArray(report.questionResults) || report.questionResults.length === 0) {
      continue;
    }

    const ws = worksheetById.get(report.worksheetId);
    const wsQuestionMap = new Map<string, Question>();
    if (ws?.questions) {
      for (const q of ws.questions) {
        if (q.question_id) {
          wsQuestionMap.set(q.question_id, q);
          wsQuestionMap.set(`${studentId}_${q.question_id}`, q);
        }
      }
    }

    report.questionResults.forEach((qr, qIdx) => {
      if (typeof qr.isCorrect !== 'boolean') return;
      const rawQuestionId = typeof qr.questionId === 'string' ? qr.questionId.trim() : '';
      const conceptId = resolveQuestionConceptId(rawQuestionId, studentId, wsQuestionMap);
      if (!conceptId || !getLevelForConcept(conceptId)) return;

      const sittingKey = report.worksheetId || report.id;
      const attemptKey = `${sittingKey}::${rawQuestionId || `idx-${qIdx}`}`;
      dedupAttempts.set(attemptKey, { conceptId, isCorrect: qr.isCorrect });
    });
  }

  const attemptsByConcept = new Map<string, boolean[]>();
  for (const entry of dedupAttempts.values()) {
    const arr = attemptsByConcept.get(entry.conceptId);
    if (arr) arr.push(entry.isCorrect);
    else attemptsByConcept.set(entry.conceptId, [entry.isCorrect]);
  }

  // Deduplicate teacher observations per conceptId for the requested cycle (latest wins)
  const sortedObservations = rawObservations
    .filter(obs => obs.studentId === studentId && obs.cycle === cycle)
    .map((obs, index) => ({ obs, index }))
    .sort((a, b) => {
      const tDiff =
        timeOf(a.obs.updatedAt || a.obs.observedAt || a.obs.createdAt) -
        timeOf(b.obs.updatedAt || b.obs.observedAt || b.obs.createdAt);
      return tDiff || a.index - b.index;
    });

  const latestObservationByConcept = new Map<string, TeacherObservationRecord>();
  for (const { obs } of sortedObservations) {
    if (!getLevelForConcept(obs.conceptId)) continue;
    latestObservationByConcept.set(obs.conceptId, obs);
    const ts = obs.updatedAt || obs.observedAt || obs.createdAt;
    if (ts) evidenceTimestamps.push(ts);
  }

  // Relevant concepts = all canonical concepts in student's stage + any valid
  // earlier/additional concept actually evidenced in this cycle
  const stageConcepts: LevelConceptConfig[] = Object.values(CURRICULUM_MAPPING).filter(
    cfg => cfg.stage === targetStage,
  );
  const relevantConceptSet = new Set<string>(stageConcepts.map(c => c.conceptId));
  for (const conceptId of attemptsByConcept.keys()) {
    if (getLevelForConcept(conceptId)) relevantConceptSet.add(conceptId);
  }
  for (const conceptId of latestObservationByConcept.keys()) {
    if (getLevelForConcept(conceptId)) relevantConceptSet.add(conceptId);
  }

  const sortedConceptConfigs = Array.from(relevantConceptSet)
    .map(id => getLevelForConcept(id)!)
    .sort((a, b) => a.levelNumber - b.levelNumber);

  // First pass: evaluate raw written/observed evidence -> per-concept ConceptLevel
  const resolvedByConcept = new Map<
    string,
    {
      config: LevelConceptConfig;
      core: boolean;
      mode: AssessmentMode | undefined;
      meta: ReturnType<typeof competencyMetadata>;
      evidence: ReturnType<typeof resolveConceptEvidence>;
    }
  >();
  const assessedLevelMap = new Map<string, ConceptLevel>();

  for (const cfg of sortedConceptConfigs) {
    const attempts = attemptsByConcept.get(cfg.conceptId) ?? [];
    const written =
      attempts.length > 0
        ? {
            attempts: attempts.length,
            correct: attempts.filter(Boolean).length,
            result: rateConceptAttempts(attempts),
          }
        : null;
    const observation = latestObservationByConcept.get(cfg.conceptId) ?? null;
    const mode = getAssessmentMode(cfg.conceptId);
    const evidence = resolveConceptEvidence(mode, written, observation);
    const meta = competencyMetadata(cfg.conceptId);

    resolvedByConcept.set(cfg.conceptId, {
      config: cfg,
      core: coreSet.has(cfg.conceptId),
      mode,
      meta,
      evidence,
    });

    if (isConceptLevel(evidence.level)) {
      assessedLevelMap.set(cfg.conceptId, evidence.level);
    }
  }

  // Second pass: group assessed concepts by competency & populate catalog/lists
  const conceptCatalog: Record<string, ConceptCatalogEntry> = {};
  const groupBuckets = new Map<
    NcfCompetencyCode | 'Other',
    { competency: string; competencyName: string; concepts: ConceptFeedbackItem[] }
  >();

  const strengthsList: LevelConceptConfig[] = [];
  const challengesList: LevelConceptConfig[] = [];
  const notYetAssessedList: LevelConceptConfig[] = [];
  const suggestionCandidates: ConceptFeedbackItem[] = [];

  for (const cfg of sortedConceptConfigs) {
    const entry = resolvedByConcept.get(cfg.conceptId)!;
    const prereqIds = Array.from(
      new Set(effectiveHardPrerequisiteGroups(cfg.conceptId).flatMap(g => g.memberIds)),
    );

    conceptCatalog[cfg.conceptId] = {
      id: cfg.conceptId,
      title: cfg.levelTitle,
      levelNumber: cfg.levelNumber,
      strand: cfg.strand,
      competency: entry.meta.competency,
      core: entry.core,
      assessmentMode: entry.mode ?? null,
      prerequisiteIds: prereqIds,
    };

    if (!isConceptLevel(entry.evidence.level) || !entry.evidence.evidenceSource) {
      notYetAssessedList.push(cfg);
      continue;
    }

    const prereqCheck = checkPrerequisites(cfg.conceptId, assessedLevelMap);
    const item: ConceptFeedbackItem = {
      id: cfg.conceptId,
      title: cfg.levelTitle,
      levelNumber: cfg.levelNumber,
      strand: cfg.strand,
      level: entry.evidence.level,
      core: entry.core,
      assessmentMode: entry.mode ?? null,
      evidenceSource: entry.evidence.evidenceSource,
      evidenceCompleteness:
        entry.evidence.evidenceCompleteness === 'partial' ? 'partial' : 'complete',
      missingEvidenceModes: entry.evidence.missingEvidenceModes,
      evidenceConflict: entry.evidence.evidenceConflict,
      writtenEvidence: entry.evidence.writtenEvidence,
      observedEvidence: entry.evidence.observedEvidence,
      prerequisitesSatisfied: prereqCheck.satisfied,
      blockedByPrerequisites: prereqCheck.blockedBy,
    };

    const existingBucket = groupBuckets.get(entry.meta.competencyCode);
    if (existingBucket) {
      existingBucket.concepts.push(item);
    } else {
      groupBuckets.set(entry.meta.competencyCode, {
        competency: entry.meta.competency,
        competencyName: entry.meta.competencyName,
        concepts: [item],
      });
    }

    // In 'both' mode, a single available source is provisional evidence only.
    // Keep it visible in the Teacher Copy with its partial marker, but do not
    // publish it as a confirmed strength/challenge or a parent-facing starting point.
    if (item.evidenceCompleteness === 'complete') {
      if (item.level === 'Proficient') {
        strengthsList.push(cfg);
      } else {
        if (item.level === 'Beginner') {
          challengesList.push(cfg);
        }
        if (item.prerequisitesSatisfied) {
          suggestionCandidates.push(item);
        }
      }
    }
  }

  // Build ordered competency groups (C-8.1 .. C-8.13, then 'Other')
  const orderedCodes: Array<NcfCompetencyCode | 'Other'> = [
    ...COMPETENCY_ORDER,
    'Other',
  ];
  const competencies: CompetencyFeedback[] = [];
  for (const code of orderedCodes) {
    const bucket = groupBuckets.get(code);
    if (!bucket || bucket.concepts.length === 0) continue;

    let groupLevel: ConceptLevel = bucket.concepts[0].level;
    for (let i = 1; i < bucket.concepts.length; i++) {
      groupLevel = lowerLevel(groupLevel, bucket.concepts[i].level);
    }

    competencies.push({
      competency: bucket.competency,
      competencyCode: code,
      competencyName: bucket.competencyName,
      level: groupLevel,
      concepts: bucket.concepts,
    });
  }

  // Deterministic ordering: core concepts first, then curriculum order
  const byCoreThenLevel = (a: LevelConceptConfig, b: LevelConceptConfig) => {
    const coreDiff = Number(coreSet.has(b.conceptId)) - Number(coreSet.has(a.conceptId));
    return coreDiff || a.levelNumber - b.levelNumber;
  };

  strengthsList.sort(byCoreThenLevel);
  challengesList.sort(byCoreThenLevel);
  notYetAssessedList.sort(byCoreThenLevel);

  suggestionCandidates.sort((a, b) => {
    const coreDiff = Number(b.core) - Number(a.core);
    if (coreDiff !== 0) return coreDiff;
    const rankDiff = LEVEL_RANK[a.level] - LEVEL_RANK[b.level];
    if (rankDiff !== 0) return rankDiff;
    return a.levelNumber - b.levelNumber;
  });

  const lastAssessedAt =
    evidenceTimestamps.length > 0
      ? evidenceTimestamps.reduce((max, cur) => (timeOf(cur) >= timeOf(max) ? cur : max))
      : null;

  return {
    studentId: student.id,
    ...(student.displayId ? { displayId: student.displayId } : {}),
    studentName: student.name,
    classGroup: student.classGroup,
    ...(student.section ? { section: student.section } : {}),
    classNumber,
    schoolId: student.schoolId,
    ...(school?.name ? { schoolName: school.name } : {}),
    cycle,
    lastAssessedAt,
    ruleVersions: {
      writtenMastery: MASTERY_RULE_VERSION,
      combinationPolicy: 'provisional-observed-overrides-written-per-readinessBand',
    },
    competencies,
    strengths: strengthsList.map(c => c.conceptId),
    challenges: challengesList.map(c => c.conceptId),
    suggestions: suggestionCandidates.slice(0, 3).map(c => c.id),
    notYetAssessed: notYetAssessedList.map(c => c.conceptId),
    conceptCatalog,
  };
}
