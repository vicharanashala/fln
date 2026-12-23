/**
 * SRS R-7 — Certification orchestration.
 *
 * The decision contract is now concept-level (#844). Evidence collection is
 * deliberately delegated to #838; legacy strand-keyed EvaluationReport
 * mastery must never be reinterpreted as S-code evidence.
 */
import { randomUUID } from 'crypto';
import { dbStore, Student, School, Certification, CertificationStatus, UserRole } from '../db';
import { decideCertification, EligibilityDecision } from './certificationEligibility';
import { getRequirementsForClassLevel, CLASS_TOP_LEVEL } from './certificationCompetencyRequirements';
import { notifyCertificationReviewNeeded } from './certificationNotifications';

const inFlight: Map<string, Promise<void>> = new Map();

/** Balvatika is 0, "Class 1" to "Class 3" are 1 to 3, anything else is unknown (null). */
export function parseClassNumber(classGroup?: string | null): number | null {
  const label = (classGroup ?? '').trim();
  if (/^balvatika$/i.test(label)) return 0;
  const m = label.match(/^class\s*(\d+)/i);
  return m ? parseInt(m[1], 10) : null;
}

function summariseForReview(decision: EligibilityDecision): string {
  return decision.unassessedConcepts.length > 0
    ? `New evidence — not yet assessed: ${decision.unassessedConcepts.join(', ')}`
    : 'New evidence';
}

export interface CertificationEligibilityPreview {
  classNumber: number;
  level: number;
  decision: EligibilityDecision;
}

/**
 * Calculate the latest concept-level eligibility preview without creating or
 * changing a certificate record.
 *
 * Returns `null` when the student is outside FLN scope (Balvatika–Class 3),
 * has no seeded core requirements, or has no canonical S-code levels supplied
 * yet (#838). Legacy strand-only `EvaluationReport.conceptMastery` is never
 * converted into fabricated S-code levels.
 */
export async function getCertificationEligibilityForStudent(
  student: Student,
  evaluatedAt: string = new Date().toISOString(),
  levels: Record<string, import('../db').ConceptLevel | 'not_yet_assessed'> = {}
): Promise<CertificationEligibilityPreview | null> {
  const classNumber = parseClassNumber(student.classGroup);
  if (classNumber === null || classNumber < 0 || classNumber > 3) {
    // FLN covers Balvatika to Class 3; Class 4 and above are Tenali's.
    return null;
  }

  const level = CLASS_TOP_LEVEL[classNumber];
  if (level === undefined) return null;

  const requirements = getRequirementsForClassLevel(classNumber, level);
  const core = requirements.filter(requirement => requirement.isCore);
  if (core.length === 0) return null;

  if (Object.keys(levels).length === 0) return null;

  return {
    classNumber,
    level,
    decision: decideCertification(core, levels, evaluatedAt),
  };
}

/**
 * Recompute a student's certification from canonical concept levels.
 *
 * Until #838 connects worksheet and observation evidence, the legacy
 * strand-keyed getLatestConceptMastery() is intentionally not consumed here.
 * An empty level set therefore cannot create a certificate or silently
 * downgrade an existing one.
 */
export async function runCertificationEligibilityForStudent(
  student: Student,
  evaluatedAt: string = new Date().toISOString(),
  levels: Record<string, import('../db').ConceptLevel | 'not_yet_assessed'> = {}
): Promise<void> {
  const classNumber = parseClassNumber(student.classGroup);
  if (classNumber === null || classNumber < 0 || classNumber > 3) {
    // FLN covers Balvatika to Class 3; Class 4 and above are Tenali's.
    return;
  }

  const level = CLASS_TOP_LEVEL[classNumber];
  if (level === undefined) return;

  const requirements = getRequirementsForClassLevel(classNumber, level);
  const core = requirements.filter(requirement => requirement.isCore);
  if (core.length === 0) return;

  const existing = await dbStore.getCertificationByStudentClassLevel(
    student.id,
    classNumber,
    level
  );

  if (existing?.status === 'revoked') {
    try {
      await dbStore.addLog({
        id: 'log_revoked_' + Date.now(),
        timestamp: new Date().toISOString(),
        schoolId: student.schoolId,
        schoolName: 'GPS',
        userId: 'system',
        userEmail: 'system@fln.org',
        userRole: UserRole.SUPERADMIN,
        activityType: 'verify',
        status: 'Success',
        details: `[certification] new evaluation evidence arrived for REVOKED cert ${existing.id} (student ${student.id}, class ${classNumber}, level ${level}); ignoring. Review admin override.`,
      });
    } catch (logErr) {
      console.error('[certification] revoked-cert log failed', logErr);
    }
    return;
  }

  // #838 supplies the evidence resolver. Do not convert legacy topic strings
  // (e.g. "Number Sense") into concept ids: that would fabricate evidence.
  // An explicit not_yet_assessed value is still evidence that this concept was
  // considered, so only an entirely empty input is treated as "no trigger".
  if (Object.keys(levels).length === 0) return;
  const decision = decideCertification(core, levels, evaluatedAt);

  if (!existing) {
    if (decision.outcome === 'complete') {
      const now = new Date().toISOString();
      await dbStore.addCertification({
        id: 'cert_' + randomUUID(),
        studentId: student.id,
        classNumber,
        level,
        decisionSnapshot: decision,
        status: 'active',
        version: 1,
        issuedAt: now,
        certificateId: 'CERT-' + student.id + '-' + classNumber,
        createdAt: now,
        updatedAt: now,
      });
    }
    return;
  }

  const now = new Date().toISOString();
  let nextStatus: CertificationStatus = existing.status;
  let reviewReason = existing.reviewReason;

  if (existing.status === 'active' && decision.outcome === 'incomplete') {
    nextStatus = 'review_needed';
    reviewReason = summariseForReview(decision);
  } else if (existing.status === 'active' && decision.outcome === 'complete') {
    await dbStore.updateCertification(existing.id, {
      decisionSnapshot: decision,
      updatedAt: now,
    });
    return;
  } else if (existing.status === 'review_needed') {
    // Keep the manual review state, but refresh the stored levels and missing
    // concept list so the reviewer sees the latest evidence.
    reviewReason = summariseForReview(decision);
  }

  if (nextStatus !== existing.status || reviewReason !== existing.reviewReason || existing.status === 'review_needed') {
    const updated = await dbStore.updateCertification(existing.id, {
      decisionSnapshot: decision,
      status: nextStatus,
      version: existing.version + 1,
      reviewReason,
      updatedAt: now,
    });
    if (nextStatus === 'review_needed' && existing.status !== 'review_needed') {
      notifyCertificationReviewNeeded(updated, reviewReason ?? 'New evidence').catch(err => {
        console.error('[cert-notify] notification failed:', err);
      });
    }
  }
}

/** Public entrypoint; serialises recomputation per student and never throws to callers. */
export function runCertificationEligibility(student: Student): void {
  const previous = inFlight.get(student.id) ?? Promise.resolve();
  const next = previous
    .catch(() => undefined)
    .then(() => runCertificationEligibilityForStudent(student).catch(err => {
      console.error(`[certification] eligibility failed for student ${student.id}:`, err);
    }));
  inFlight.set(student.id, next);
  next.finally(() => {
    if (inFlight.get(student.id) === next) inFlight.delete(student.id);
  });
}

export type ReviewDecision = 'confirm' | 'revoke';

export class CertificationReviewError extends Error {
  constructor(
    message: string,
    public readonly code: 'WRONG_STATE' | 'MISSING_REASON' | 'INVALID_DECISION',
    public readonly currentStatus?: CertificationStatus
  ) {
    super(message);
    this.name = 'CertificationReviewError';
  }
}

export interface Reviewer { id: string; email: string; }
export interface ResolveResult { updated: Certification; logDetails: string; }

export function resolveCertificationReview(
  cert: Certification,
  decision: ReviewDecision,
  reviewer: Reviewer,
  reason?: string
): ResolveResult {
  if (decision !== 'confirm' && decision !== 'revoke') {
    throw new CertificationReviewError(
      `decision must be 'confirm' or 'revoke', got: ${String(decision)}`,
      'INVALID_DECISION'
    );
  }
  if (cert.status !== 'review_needed') {
    throw new CertificationReviewError(
      `cert is not in 'review_needed' state (current: '${cert.status}')`,
      'WRONG_STATE',
      cert.status
    );
  }
  const trimmedReason = reason?.trim();
  if (decision === 'revoke' && !trimmedReason) {
    throw new CertificationReviewError("'reason' is required when decision is 'revoke'.", 'MISSING_REASON');
  }
  const now = new Date().toISOString();
  if (decision === 'confirm') {
    const updated: Certification = {
      ...cert, status: 'active', reviewReason: undefined,
      reviewedBy: reviewer.id, reviewedAt: now, version: cert.version + 1, updatedAt: now,
    };
    return { updated, logDetails: `Admin ${reviewer.email} confirmed certification ${cert.id} for student ${cert.studentId} (class ${cert.classNumber}, level ${cert.level})` };
  }
  const updated: Certification = {
    ...cert, status: 'revoked', reviewReason: trimmedReason,
    reviewedBy: reviewer.id, reviewedAt: now, version: cert.version + 1, updatedAt: now,
  };
  return { updated, logDetails: `Admin ${reviewer.email} revoked certification ${cert.id} for student ${cert.studentId} (class ${cert.classNumber}, level ${cert.level}): ${trimmedReason}` };
}

export interface CountFilter { schoolId?: string; studentId?: string; }
export interface SchoolStat { schoolId: string; name: string; certified: number; total: number; rate: number; }

export function countActiveCertificationsFromMemory(
  students: Student[], certifications: Certification[], filter?: CountFilter
): number {
  const activeStudentIds = new Set(certifications.filter(c => c.status === 'active').map(c => c.studentId));
  return students.filter(s =>
    (!filter?.schoolId || s.schoolId === filter.schoolId) &&
    (!filter?.studentId || s.id === filter.studentId) &&
    activeStudentIds.has(s.id)
  ).length;
}

export function buildPerSchoolStats(
  students: Student[], certifications: Certification[], schools: School[]
): SchoolStat[] {
  const activeStudentIds = new Set(certifications.filter(c => c.status === 'active').map(c => c.studentId));
  const studentsBySchool = new Map<string, Student[]>();
  for (const student of students) {
    const roster = studentsBySchool.get(student.schoolId) ?? [];
    roster.push(student);
    studentsBySchool.set(student.schoolId, roster);
  }
  return schools.map(school => {
    const roster = studentsBySchool.get(school.id) ?? [];
    const certified = roster.filter(student => activeStudentIds.has(student.id)).length;
    return { schoolId: school.id, name: school.name, certified, total: roster.length, rate: roster.length ? Math.round(certified / roster.length * 100) : 0 };
  });
}
