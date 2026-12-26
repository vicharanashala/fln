/**
 * SRS R-7 — Certification Engine routes.
 *
 *   POST /api/certification/review/:certificationId
 *     - Body: { decision: 'confirm' | 'revoke', reason?: string }
 *     - Allowed roles: SUPERADMIN, ADMIN
 *     - Cert must be in 'review_needed' state
 *     - Revoke requires a non-empty reason
 *     - Optimistic concurrency on (id, version) — 409 on race
 *     - IDOR guard via canAccessStudent
 *
 *   GET /api/certifications?status=&studentId=
 *     - Queue view (no studentId): SUPERADMIN, ADMIN
 *     - Per-student view (with studentId): teachers/volunteers who pass canAccessStudent
 *     - status filter is optional; default returns all
 */
import express from 'express';
import { randomUUID } from 'crypto';
import { dbStore, Certification, CertificationStatus, UserRole, Student } from '../db';
import { getAuthUser, canAccessStudent } from '../auth';
import { CURRICULUM_MAPPING } from '../config/curriculumMap';
import { NCF_COMPETENCY_NAME_BY_CODE } from '../config/ncfCompetencyLabels';
import { getCompetencyForConcept, type NcfCompetencyCode } from '../config/ncfCompetencies';
import {
  CLASS_TOP_LEVEL,
  getCoreConceptIds,
} from '../services/certificationCompetencyRequirements';
import {
  runCertificationEligibility,
  getCertificationEligibilityForStudent,
  resolveCertificationReview,
  CertificationReviewError,
  ReviewDecision,
} from '../services/certificationRecords';

const ALLOWED_REVIEW_ROLES = [UserRole.SUPERADMIN, UserRole.ADMIN];
const QUEUE_VIEW_ROLES = [UserRole.SUPERADMIN, UserRole.ADMIN];
const CERTIFICATE_VIEW_ROLES = [UserRole.TEACHER, UserRole.VOLUNTEER];
const VALID_STATUSES: CertificationStatus[] = ['active', 'review_needed', 'revoked'];

/**
 * Certificate-only display grouping for NIPUN / data-handling concepts that
 * intentionally remain `null` in NCF_COMPETENCY_BY_CONCEPT (#849 / #846).
 * This keeps NCF-FS compliance and #846 "Other" grouping intact while giving
 * Class 2/3 certificate skills readable domain headings per PR #940 review.
 */
const CERTIFICATE_DISPLAY_GROUP_BY_CONCEPT: Readonly<Record<string, NcfCompetencyCode>> = {
  'S5.1': 'C-8.5',
  'S5.8': 'C-8.7',
  'S5.15': 'C-8.13',
  'S6.4': 'C-8.5',
  'S6.5': 'C-8.6',
  'S6.6': 'C-8.7',
  'S6.7': 'C-8.7',
  'S6.8': 'C-8.9',
  'S6.12': 'C-8.3',
  'S6.14': 'C-8.13',
};

export function canViewStudentCertificate(role: UserRole): boolean {
  return CERTIFICATE_VIEW_ROLES.includes(role);
}

export function getCertificateConceptsForClass(classNumber: number) {
  if (!Object.prototype.hasOwnProperty.call(CLASS_TOP_LEVEL, classNumber)) {
    throw new RangeError('classNumber must be 0 (Balvatika) or 1, 2, or 3.');
  }

  const stage = classNumber + 3;
  const coreIds = new Set(getCoreConceptIds(classNumber, CLASS_TOP_LEVEL[classNumber]));
  return Object.values(CURRICULUM_MAPPING)
    .filter((concept) => concept.stage === stage)
    .map((concept) => {
      const competencyCode =
        getCompetencyForConcept(concept.conceptId) ??
        CERTIFICATE_DISPLAY_GROUP_BY_CONCEPT[concept.conceptId] ??
        null;
      return {
        id: concept.conceptId,
        title: concept.levelTitle,
        competency: competencyCode ? NCF_COMPETENCY_NAME_BY_CODE[competencyCode] : null,
        competencyCode,
        core: coreIds.has(concept.conceptId),
      };
    });
}

export function registerCertificationRoutes(app: express.Express) {
  // Authenticated curriculum metadata for teacher and volunteer certificate views.
  // Student records remain protected by the per-student certifications route below.
  app.get('/api/certification/concepts', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    if (!canViewStudentCertificate(user.role)) {
      return res.status(403).json({ error: 'Forbidden: certificate access is limited to teachers and volunteers.' });
    }

    const rawClassNumber = req.query.classNumber;
    const classNumber = typeof rawClassNumber === 'string' ? Number(rawClassNumber) : NaN;
    if (!Number.isInteger(classNumber) || ![0, 1, 2, 3].includes(classNumber)) {
      return res.status(400).json({ error: 'classNumber must be 0 (Balvatika) or 1, 2, or 3.' });
    }

    return res.json(getCertificateConceptsForClass(classNumber));
  });

  // Read-only eligibility preview so teachers can see missing evidence even
  // before a printable certification record exists.
  app.get('/api/certification/eligibility', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    if (!canViewStudentCertificate(user.role)) {
      return res.status(403).json({ error: 'Forbidden: certificate access is limited to teachers and volunteers.' });
    }

    const studentId = typeof req.query.studentId === 'string' ? req.query.studentId : undefined;
    if (!studentId) return res.status(400).json({ error: 'studentId is required.' });

    const student = await dbStore.getStudentById(studentId);
    if (!student) return res.status(404).json({ error: 'Student not found.' });
    if (!(await canAccessStudent(user, student))) {
      return res.status(403).json({ error: 'Forbidden: student outside your scope.' });
    }

    const preview = await getCertificationEligibilityForStudent(student);
    return res.json(preview);
  });

  // Admins resolve a 'review_needed' cert to either 'active' (confirm) or 'revoked'.
  app.post('/api/certification/review/:certificationId', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    if (!ALLOWED_REVIEW_ROLES.includes(user.role)) {
      return res.status(403).json({ error: 'Forbidden: Insufficient privileges.' });
    }

    const { decision, reason } = req.body || {};
    if (decision !== 'confirm' && decision !== 'revoke') {
      return res.status(400).json({ error: "decision must be 'confirm' or 'revoke'." });
    }
    if (decision === 'revoke' && (!reason || !String(reason).trim())) {
      return res.status(400).json({ error: "'reason' is required when decision is 'revoke'." });
    }

    const cert = await dbStore.getCertificationById(req.params.certificationId);
    if (!cert) return res.status(404).json({ error: 'Certification not found.' });

    const student = await dbStore.getStudentById(cert.studentId);
    if (!student) return res.status(404).json({ error: 'Student not found for certification.' });
    if (!(await canAccessStudent(user, student))) {
      return res.status(403).json({ error: 'Forbidden: student outside your scope.' });
    }

    let result;
    try {
      result = resolveCertificationReview(
        cert,
        decision as ReviewDecision,
        { id: user.id, email: user.email },
        reason
      );
    } catch (err) {
      if (err instanceof CertificationReviewError) {
        if (err.code === 'WRONG_STATE') {
          return res.status(409).json({
            error: `Certification is not in 'review_needed' state (current: '${err.currentStatus}').`,
          });
        }
        return res.status(400).json({ error: err.message });
      }
      throw err;
    }

    // Optimistic concurrency: only apply if version matches.
    const updated = await dbStore.updateCertificationIfVersion(
      cert.id,
      cert.version,
      {
        status: result.updated.status,
        reviewReason: result.updated.reviewReason,
        reviewedBy: result.updated.reviewedBy,
        reviewedAt: result.updated.reviewedAt,
        updatedAt: result.updated.updatedAt,
      }
    );
    if (!updated) {
      return res.status(409).json({
        error: 'Concurrent modification: another admin acted on this certification. Please refresh and retry.',
      });
    }

    await dbStore.addLog({
      id: 'log_' + Date.now(),
      timestamp: new Date().toISOString(),
      schoolId: student.schoolId,
      schoolName: '',
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      activityType: 'verify',
      status: 'Success',
      details: result.logDetails,
    });

    res.json({ success: true, certification: updated });
  });

  // List Certifications (queue view for admins; per-student view for others).
  app.get('/api/certifications', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const studentId = typeof req.query.studentId === 'string' ? req.query.studentId : undefined;
    const statusParam = typeof req.query.status === 'string' ? req.query.status : undefined;

    let status: CertificationStatus | undefined;
    if (statusParam) {
      if (!VALID_STATUSES.includes(statusParam as CertificationStatus)) {
        return res.status(400).json({
          error: `status must be one of: ${VALID_STATUSES.join(', ')}.`,
        });
      }
      status = statusParam as CertificationStatus;
    }

    if (studentId) {
      // Certificate views are limited to the roles exposed by CertificatesPanel.
      // School/principal and administrative roles must not gain access merely
      // because canAccessStudent would otherwise permit a profile lookup.
      if (!canViewStudentCertificate(user.role)) {
        return res.status(403).json({ error: 'Forbidden: certificate access is limited to teachers and volunteers.' });
      }

      const student = await dbStore.getStudentById(studentId);
      if (!student) return res.status(404).json({ error: 'Student not found.' });
      if (!(await canAccessStudent(user, student))) {
        return res.status(403).json({ error: 'Forbidden: student outside your scope.' });
      }
      const all = await dbStore.getCertifications();
      const filtered = all.filter(c => c.studentId === studentId && (!status || c.status === status));
      return res.json(filtered);
    }

    // Queue view — admins only.
    if (!QUEUE_VIEW_ROLES.includes(user.role)) {
      return res.status(403).json({ error: 'Forbidden: insufficient privileges for queue view.' });
    }
    const all = await dbStore.getCertifications();
    let filtered = status ? all.filter(c => c.status === status) : all;
    // A state admin only sees certifications of students inside their own area.
    if (user.role !== UserRole.SUPERADMIN) {
      const students = await dbStore.getStudentsByIds([...new Set(filtered.map(c => c.studentId))]);
      const byId = new Map(students.map(s => [s.id, s]));
      const stateSchoolIds = user.role === UserRole.ADMIN
  ? new Set(user.stateCode
      ? (await dbStore.getSchools()).filter(s => s.stateCode === user.stateCode).map(s => s.id)
      : [])
  : undefined;
      const allowed = await Promise.all(
  filtered.map(async c => {
    const st = byId.get(c.studentId);
    return !!st
      && await canAccessStudent(user, st)
      && (!stateSchoolIds || stateSchoolIds.has(st.schoolId));
  })
);
filtered = filtered.filter((_, i) => allowed[i]);
    }
    res.json(filtered);
  });
}