import express from 'express';
import { dbStore, UserRole, Student, Question, AnswerSubmission, EvaluationReport, EvaluationReasoning, CYCLE_NAMES } from '../db';
import { answersMatch, matchesChoiceLetter } from '../answerMatching';
import { getAuthUser, canAccessStudent, adminAreaIncludesSchool } from '../auth';
import { generateDiagnosticPaper } from '../paperGenerator';
import { generateQuestionsForLevel } from '../levelGenerator';
import { NoApprovedContentError } from '../utils/conceptQuestionGenerator';
import { evaluateAIDiagnostic } from '../gemini';
import { invalidateFingerprintCache } from './misconceptions';
import { assignStudentToArchetype } from '../studentArchetypeService';
import { resolvePrerequisites, describeConcept, directPrerequisites } from '../competencyPrerequisites';
import { CURRICULUM_MAPPING } from '../config/curriculumMap';
import { computeStudentDisplayId } from '../displayId';
import { generateStudentId } from '../idGenerator';
import { levelAfterPass } from '../services/levelProgression';
import { recordLevelResults } from '../services/pendingLevels';
// #402 follow-up: extracted into ../rootCauseAnalysis.ts as
// computeRootCauseAnalysis so routes/evaluation.ts can use the exact same
// logic — see that module for the full history (FLN #458, #459). Re-exported
// here under its original name so this file's own call site doesn't change.
import { computeRootCauseAnalysis as readPipelineDetail } from '../rootCauseAnalysis';
import { LEVEL_COUNT } from '../config/skillLevelMap';
import { buildFeedbackReport, FeedbackScopeError } from '../services/feedbackReport';

// ─── Response hygiene ───────────────────────────────────────────────────────
// Records created before Aadhaar was removed from the product may still carry
// identity fields in MongoDB. The product no longer collects or shows them, so
// every student serialization goes through this helper and drops them.
export type PublicStudent = Student;
const LEGACY_IDENTITY_FIELDS = ['aadharMasked', 'aadhaarTokenId', 'aadhaarIdentityId'] as const;
function toPublicStudent(s: Student): PublicStudent {
  const pub: Record<string, unknown> = { ...s };
  for (const field of LEGACY_IDENTITY_FIELDS) delete pub[field];
  return pub as unknown as PublicStudent;
}

export function registerStudentRoutes(app: express.Express) {
  // Compact roster metrics for dashboards. The response contains per-school
  // aggregates rather than student documents, keeping analytics fast at scale.
  app.get('/api/students/summary', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    try {

    let schoolScope: string[] | undefined = [];
    if (user.role === UserRole.SUPERADMIN) {
      schoolScope = undefined;
    } else if (user.role === UserRole.TEACHER || user.role === UserRole.SCHOOL) {
      schoolScope = user.schoolId ? [user.schoolId] : [];
    } else if (user.role === UserRole.VOLUNTEER) {
      schoolScope = Array.isArray(user.assignedSchools) ? user.assignedSchools : [];
    } else if ([UserRole.ADMIN, UserRole.DISTRICT_ADMIN, UserRole.BLOCK_ADMIN].includes(user.role)) {
      const schools = await dbStore.getSchools({ fields: ['id', 'stateCode', 'districtCode', 'blockCode'] });
      schoolScope = schools.filter(sc => adminAreaIncludesSchool(user, sc)).map(sc => sc.id);
    }

    const scopedStats = await dbStore.getSchoolStudentStats(schoolScope);
    const bySchool: Record<string, { students: number; certified: number; pendingDiagnostic: number; averageLevel: number }> = {};
    let students = 0;
    let certified = 0;
    let pendingDiagnostic = 0;
    let levelTotal = 0;
    for (const [schoolId, stats] of scopedStats) {
      bySchool[schoolId] = stats;
      students += stats.students;
      certified += stats.certified;
      pendingDiagnostic += stats.pendingDiagnostic;
      levelTotal += stats.totalLevel;
    }

    const topStudents = await dbStore.getTopStudentsByLevel(5, schoolScope);
    const byClass = await dbStore.getStudentClassStats(schoolScope);
    res.json({
      totals: {
        students,
        certified,
        pendingDiagnostic,
        averageLevel: students ? Math.round(levelTotal / students) : 0,
      },
      bySchool,
      byClass,
      topStudents: topStudents.map(student => ({
        id: student.id,
        name: student.name,
        classGroup: student.classGroup,
        currentLevel: student.currentLevel || 0,
      })),
    });
    } catch (error) {
      console.error('GET /api/students/summary failed:', error);
      return res.status(500).json({ error: 'Unable to load student summary.' });
    }
  });

  // Students
  app.get('/api/students', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    try {

    // The students collection has 86400+ docs in Atlas; without a server-side
    // limit a single query takes multi-seconds and the dashboard hangs. Push the
    // limit/offset into mongo. Default 10 per page (most-recent-first), caller
    // can opt in to a larger page via `?limit=…` or to the full set via
    // `?all=1` for callers that genuinely need the whole roster.
    const DEFAULT_LIMIT = 10;
    const DEFAULT_MAX_LIMIT = 1000; // callers may page up to 5x default
    const requestedLimit = parseInt(String(req.query.limit ?? ''), 10);
    const requestedOffset = Math.max(0, parseInt(String(req.query.offset ?? ''), 10) || 0);
    const wantAll = req.query.all === '1' || req.query.all === 'true';
    // A full-roster request has no current superadmin screen consumer and can
    // hold an unbounded Mongo cursor open for minutes. Require bounded pages.
    if (wantAll && user.role === UserRole.SUPERADMIN) {
      return res.status(400).json({ error: 'Superadmin roster requests must be paginated.' });
    }
    const limit = wantAll
      ? 0
      : (Number.isFinite(requestedLimit) && requestedLimit > 0
          ? Math.min(requestedLimit, DEFAULT_MAX_LIMIT)
          : DEFAULT_LIMIT);

    // server-side role scoping
    let schoolScope: string | string[] | undefined = [];
    if (user.role === UserRole.SUPERADMIN) {
      schoolScope = undefined;
    } else if (user.role === UserRole.TEACHER || user.role === UserRole.SCHOOL) {
      schoolScope = user.schoolId ? [user.schoolId] : [];
    } else if (user.role === UserRole.VOLUNTEER) {
      schoolScope = Array.isArray(user.assignedSchools) ? user.assignedSchools : [];
    } else if (user.role === UserRole.ADMIN || user.role === UserRole.DISTRICT_ADMIN || user.role === UserRole.BLOCK_ADMIN) {
      // A state, district or block admin sees only the schools of their own area
      // (FLN #737); an account with no area code sees none.
      const scopedSchools = await dbStore.getSchools({ fields: ['id', 'stateCode', 'districtCode', 'blockCode'] });
      const inArea = scopedSchools.filter(sc => adminAreaIncludesSchool(user, sc)).map(sc => sc.id);
      schoolScope = inArea;
    }

    const requestedSchoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId.trim() : '';
    if (requestedSchoolId) {
      if (schoolScope && !schoolScope.includes(requestedSchoolId)) {
        return res.status(403).json({ error: 'Forbidden: school is outside your assigned scope.' });
      }
      schoolScope = [requestedSchoolId];
    }

    if (schoolScope && schoolScope.length === 0) {
      res.set('X-Total-Count', '0');
      return res.json([]);
    }

    // server-side search: `?q=foo` does a case-insensitive substring
    // match across the roster fields. Without this the client would have to
    // download the full roster to filter in-browser, which hangs on a large
    // payload. We deliberately allow callers to skip the search by passing
    // `?q=` (empty) so the same handler powers both the paged roster and the
    // search.
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const search = rawQ.toLowerCase();

    // Paged requests default to newest-first. Full-roster requests avoid
    // sorting the entire role-scoped result unless the caller explicitly
    // requests a sort. For Mongo, the `_id` ObjectId is time-prefixed, so a
    // descending sort preserves the same ordering when it is requested.
    // A paged roster defaults to newest-first. A full-roster request
    // leaves Mongo's index traversal order intact unless the caller explicitly
    // requests a sort; sorting a large multi-school $in result can force a
    // blocking in-memory sort across tens of thousands of documents.
    const requestedSort = typeof req.query.sort === 'string' ? req.query.sort : '';
    const sort = requestedSort || (wantAll ? '' : 'latest');
    const classGroup = typeof req.query.classGroup === 'string' ? req.query.classGroup.trim() : '';
    const section = typeof req.query.section === 'string' ? req.query.section.trim() : '';

    const opts: { limit?: number; offset?: number; schoolId?: string | string[]; sort?: 'latest' | 'level'; q?: string; classGroup?: string; section?: string; excludeGuardianPII?: boolean; excludeAssignedDiagnosticQuestions?: boolean } = {
      offset: requestedOffset,
    };
    if (limit > 0) opts.limit = limit;
    if (schoolScope) opts.schoolId = schoolScope;
    if (sort === 'latest' || sort === 'level') opts.sort = sort;
    if (classGroup) opts.classGroup = classGroup;
    if (section) opts.section = section;
    const canSeeGuardianPII =
      user.role === UserRole.SUPERADMIN || user.role === UserRole.SCHOOL || user.role === UserRole.TEACHER;
    if (!canSeeGuardianPII) opts.excludeGuardianPII = true;
    // Student profile and diagnostic batch screens use level history and
    // profile fields, but neither reads the embedded assigned question array.
    // Keep it out of large full-roster reads; per-student paper endpoints
    // continue to load the assigned questions when they are actually needed.
    // Roster consumers do not render embedded diagnostic question payloads.
    // Exclude it from paged and full-roster queries to reduce Atlas transfer size.
    opts.excludeAssignedDiagnosticQuestions = true;
    // Push the search into getStudents so it runs BEFORE the limit/offset
    // slice. A previous version of this handler applied the search AFTER
    // the page had been returned, which meant a match at position 500 of
    // 86,400 students was never visible to the user (the page only held
    // the 10 most-recent inserts, and the search filtered those 10). On
    // the user's screen this looked like "nothing happens when I type."
    if (search) opts.q = rawQ;

    let students = await dbStore.getStudents(opts);

    // Keep a final volunteer scope check as defence in depth; the query itself is already scoped.
    let filtered = (user.role === UserRole.VOLUNTEER)
      ? students.filter(s => user.assignedSchools?.includes(s.schoolId))
      : students;

    // Strip legacy Aadhaar fields and guardian PII for aggregate-scope roles.
    const masked = filtered.map(s => {
      const pub = toPublicStudent(s);
      if (!canSeeGuardianPII) {
        delete pub.guardianContact;
        delete pub.address;
      }
      return pub;
    });

    // total count (for client-side pagination headers). When a search
    // is active we count the full match set via the same query, so the
    // panel can show "Page 1 of N matching 'foo'" with the right N.
    // Done in the DB (not from `masked.length`) because masked only
    // holds the current page.
    const countOpts: { schoolId?: string | string[]; q?: string; classGroup?: string; section?: string } = {};
    if (schoolScope) countOpts.schoolId = schoolScope;
    if (search) countOpts.q = rawQ;
    if (classGroup) countOpts.classGroup = classGroup;
    if (section) countOpts.section = section;
    // The all=1 caller already has the complete scoped result; skip a duplicate count query.
    const total = wantAll ? masked.length : await dbStore.countStudents(countOpts);
    res.set('X-Total-Count', String(total));
    res.json(masked);
    } catch (error) {
      console.error('GET /api/students failed:', error);
      return res.status(500).json({ error: 'Unable to load students.' });
    }
  });

  // Returns a map of studentId -> { generatedByEmail, createdAt } for
  // every student who currently has a diagnostic paper (locked for
  // re-generation under the per-student cycle lock). The frontend uses
  // this to hide already-placed students from the selective-generation
  // dropdown — currentLevel-based filtering is not enough because a
  // paper can be generated but not yet graded/scanned, leaving
  // currentLevel still null.
  app.get('/api/students/locks', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    const locks = await dbStore.getStudentCycleLocks();
    const map: Record<string, { generatedByEmail: string; createdAt: string; paperType: string; cycle: string }> = {};
    for (const l of locks) {
      // Only surface diagnostic-paper locks; remedial/practice/etc. are
      // not in PAPER_TYPES_THAT_LOCK so this is mostly defensive.
      if (l.paperType === 'diagnostic') {
        map[l.studentId] = {
          generatedByEmail: l.generatedByEmail,
          createdAt: l.createdAt,
          paperType: l.paperType,
          cycle: l.cycle,
        };
      }
    }
    res.json({ locks: map });
  });

  // Per-concept feedback report for a student and cycle (Issue #846)
  app.get('/api/students/:id/feedback', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    if (user.isBanned) {
      return res.status(403).json({ error: 'Account suspended.' });
    }

    const cycleParam = typeof req.query.cycle === 'string' ? req.query.cycle.trim() : '';
    if (!(CYCLE_NAMES as readonly string[]).includes(cycleParam)) {
      return res.status(400).json({ error: `cycle must be one of: ${CYCLE_NAMES.join(', ')}` });
    }

    const studentId = req.params.id?.trim();
    if (!studentId) {
      return res.status(400).json({ error: 'Student id is required.' });
    }

    try {
      const student = await dbStore.getStudentById(studentId);
      if (!student) return res.status(404).json({ error: 'Student not found.' });
      if (!(await canAccessStudent(user, student))) {
        return res.status(403).json({ error: 'Forbidden.' });
      }

      const report = await buildFeedbackReport(
        student.id,
        cycleParam as typeof CYCLE_NAMES[number],
        { student },
      );
      return res.json(report);
    } catch (error: any) {
      if (error instanceof FeedbackScopeError) {
        return res.status(error.statusCode).json({ error: error.message });
      }
      console.error('[Feedback] report generation failed:', error?.message || error);
      return res.status(500).json({ error: 'Could not generate feedback report.' });
    }
  });

  // Get or generate student's assigned 10-question FLN paper from MongoDB Atlas (Class 2: Levels 22 to 31)
  app.get('/api/students/:id/diagnostic-paper', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const students = await dbStore.getStudents();

    // Roles with a direct, day-to-day relationship to the child (and superadmin)
    // see full contact/address PII; aggregate-scope admins and volunteers get it
    // redacted — they don't need a guardian's phone number to view rollups.
    const canSeeGuardianPII = (role: UserRole) =>
      role === UserRole.SUPERADMIN || role === UserRole.SCHOOL || role === UserRole.TEACHER;

    // Redact guardian contact/address for roles that do not need them.
    const maskedStudents = students.map(s => {
      const masked = toPublicStudent(s);
      if (!canSeeGuardianPII(user.role)) {
        delete masked.guardianContact;
        delete masked.address;
      }
      return masked;
    });

    let scoped: typeof maskedStudents;
    if (user.role === UserRole.SUPERADMIN) {
      // Superadmins keep guardian PII.
      scoped = students.map(s => toPublicStudent(s));
    } else if (user.role === UserRole.SCHOOL || user.role === UserRole.TEACHER) {
      scoped = maskedStudents.filter(s => s.schoolId === user.schoolId);
    } else if (user.role === UserRole.VOLUNTEER) {
      scoped = maskedStudents.filter(s => user.assignedSchools?.includes(s.schoolId));
    } else if (user.role === UserRole.ADMIN || user.role === UserRole.DISTRICT_ADMIN || user.role === UserRole.BLOCK_ADMIN) {
      // Geo-scope by the admin's own state/district/block, joined via each student's school.
      const schools = await dbStore.getSchools({ fields: ['id', 'stateCode', 'districtCode', 'blockCode'] });
      const schoolById = new Map(schools.map(sc => [sc.id, sc]));
      scoped = maskedStudents.filter(s => {
        const school = schoolById.get(s.schoolId);
        if (!school) return false;
        if (user.role === UserRole.ADMIN) return school.stateCode === user.stateCode;
        if (user.role === UserRole.DISTRICT_ADMIN) return school.districtCode === user.districtCode;
        return school.blockCode === user.blockCode; // BLOCK_ADMIN
      });
    } else {
      scoped = maskedStudents;
    }

    // Pagination is opt-in via ?page & ?limit — omitting them returns the full
    // scoped array exactly as before, so existing callers (aggregate/rollup
    // panels that need the whole scope) are unaffected. Callers that just need
    // a page to display (the Student List table) can request one directly
    // instead of always paying for the full national fetch.
    const pageParam = req.query.page as string | undefined;
    const limitParam = req.query.limit as string | undefined;
    if (pageParam || limitParam) {
      const page = Math.max(1, parseInt(pageParam || '1', 10) || 1);
      const limit = Math.max(1, Math.min(500, parseInt(limitParam || '50', 10) || 50));
      const total = scoped.length;
      const start = (page - 1) * limit;
      res.set('X-Total-Count', String(total));
      res.set('X-Page', String(page));
      res.set('X-Pages', String(Math.max(1, Math.ceil(total / limit))));
      return res.json(scoped.slice(start, start + limit));
    }

    res.json(scoped);
  });

  // ─── Shared student-creation helper ────────────────────────────────────────
  // Issue #178: bulk-import must reuse this exact validation/creation logic.
  // Both the single-student POST and the bulk-import POST call this helper so
  // validation is never duplicated and stays in one place.
  const VALID_CLASS_GROUPS = new Set([
    'Preschool 1', 'Preschool 2', 'Balvatika',
    'Class 1', 'Class 2', 'Class 3', 'Class 4',
  ]);

  async function createStudentFromData(
    data: Record<string, any>,
    actingUser: { id: string; email: string; role: UserRole; schoolId?: string; assignedSchools?: string[] },
  ): Promise<{ student: Student } | { error: string }> {
    const { name, classGroup, section, dob, gender,
      guardianName, guardianRelation, guardianContact, address,
      bloodGroup, disabilityStatus, midDayMealBeneficiary, busRoute, siblingsInSchool } = data;

    // Resolve schoolId — use row value for SUPERADMIN, otherwise auth context.
    // Volunteers carry `assignedSchools[]` (not a single `schoolId`), so the
    // resolver falls back to the only assigned school when there is exactly
    // one. A volunteer assigned to multiple schools gets a clear 400 so the
    // frontend can prompt for a choice (no implicit pick — that would mask
    // a product question). A volunteer with zero assigned schools is a
    // configuration error and is rejected explicitly.
    const isVolunteer = actingUser.role === UserRole.VOLUNTEER;
    const assigned = Array.isArray(actingUser.assignedSchools) ? actingUser.assignedSchools : [];
    let schoolId: string | undefined;
    if (actingUser.role === UserRole.SUPERADMIN && data.schoolId) {
      schoolId = String(data.schoolId).trim();
    } else if (actingUser.schoolId) {
      schoolId = actingUser.schoolId;
    } else if (isVolunteer) {
      if (assigned.length === 1) {
        schoolId = assigned[0];
      } else if (assigned.length > 1) {
        return { error: 'Volunteer is assigned to multiple schools; please select one.' };
      } else {
        return { error: 'Volunteer has no assigned school.' };
      }
    }

    // Required field check (mirrors issue.txt: name, class, dob, ID card)
    if (!name || !classGroup || !section || !schoolId) {
      return { error: 'Missing required fields: name, classGroup, section' + (!schoolId ? ', schoolId' : '') };
    }

    // classGroup must match enum (issue.txt: "class must match the existing classGroup enum")
    if (!VALID_CLASS_GROUPS.has(String(classGroup).trim())) {
      return { error: `Invalid classGroup "${classGroup}". Must be one of: ${[...VALID_CLASS_GROUPS].join(', ')}` };
    }

    // dob validation + age derivation (issue.txt: "date-of-birth format is valid")
    let age: number;
    if (dob) {
      const dobDate = new Date(String(dob));
      if (isNaN(dobDate.getTime()) || !/^\d{4}-\d{2}-\d{2}$/.test(String(dob).trim())) {
        return { error: `Invalid dob "${dob}". Must be YYYY-MM-DD.` };
      }
      // Compute age from dob
      const today = new Date();
      age = today.getFullYear() - dobDate.getFullYear()
        - (today < new Date(today.getFullYear(), dobDate.getMonth(), dobDate.getDate()) ? 1 : 0);
      if (age < 1 || age > 20) return { error: `Computed age (${age}) from dob is out of range.` };
    } else {
      // Fall back to explicit age field
      age = parseInt(String(data.age ?? ''), 10);
      if (!Number.isFinite(age) || age < 1 || age > 20) {
        return { error: 'age must be a number 1–20 when dob is not provided.' };
      }
    }

    // Derive the clean numeric display ID (#184) from the school's geo hierarchy
    // and this student's sequence within their class at this school. Falls back
    // to zeroed segments if the school record can't be found — should not
    // happen given schoolId was already required above, but a missing display
    // ID must never block student creation.
    const trimmedClassGroup = String(classGroup).trim();
    const trimmedSection = String(section).trim();
    let displayId: string | undefined;
    const school = await dbStore.getSchoolById(schoolId);
    if (school) {
      const classmates = (await dbStore.getStudents({ schoolId })).filter(
        s => s.classGroup === trimmedClassGroup && s.section === trimmedSection
      );
      displayId = computeStudentDisplayId({
        stateCode: school.stateCode,
        districtCode: school.districtCode,
        blockCode: school.blockCode,
        schoolId: school.id,
        classGroup: trimmedClassGroup,
        sequenceInClass: classmates.length + 1,
      });
    }

    const newStudent: Student = {
      id: generateStudentId(),
      displayId,
      name: String(name).trim(),
      age,
      classGroup: trimmedClassGroup,
      section: trimmedSection,
      schoolId,
      currentLevel: null,
      currentSubLevel: null,
      targetLevel: null,
      levelHistory: [],
      streak: 0,
    };

    if (actingUser.role === UserRole.TEACHER) {
      newStudent.teacherId = actingUser.id;
    }
    if (address) {
      newStudent.address = String(address).trim();
    }

    await dbStore.addStudent(newStudent);
    // Issue: bulk diagnostic generation ("not authorized for Class N")
    // traced back to no ClassGroup document ever being created for
    // live-registered classes — only the seed data had one. Ensure it
    // exists now so class-tabs, bulk-diagnostic authorization, etc. all
    // work for this student's class going forward.
    await dbStore.ensureClassExists(schoolId, trimmedClassGroup, trimmedSection, actingUser.id);
    return { student: newStudent };
  }

  // Add Student (single)
  app.post('/api/students', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    if (!['SCHOOL', 'TEACHER', 'ADMIN', 'SUPERADMIN', 'VOLUNTEER'].includes(user.role.toUpperCase()) &&
      user.role !== UserRole.SCHOOL && user.role !== UserRole.TEACHER &&
      user.role !== UserRole.ADMIN && user.role !== UserRole.SUPERADMIN &&
      user.role !== UserRole.VOLUNTEER) {
      return res.status(403).json({ error: 'Forbidden.' });
    }

    const result = await createStudentFromData(
      { ...req.body, schoolId: req.body.schoolId || user.schoolId },
      user,
    );

    if ('error' in result) return res.status(400).json({ error: result.error });

    await dbStore.addLog({
      id: 'log_' + Date.now(),
      timestamp: new Date().toISOString(),
      schoolId: result.student.schoolId,
      schoolName: 'GPS',
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      activityType: 'verify',
      status: 'Success',
      details: `Onboarded and verified student: ${result.student.name}`,
    });

    // Response hygiene: the creation response carries the same public shape
    // as GET /api/students.
    res.json(toPublicStudent(result.student));
  });

  // ─── POST /api/students/bulk-import ─────────────────────────────────────────
  // Accepts { rows: CsvRow[] }, validates and registers each row immediately.
  // Returns a per-row summary. Allowed roles: SCHOOL, TEACHER, VOLUNTEER, ADMIN+.
  app.post('/api/students/bulk-import', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    if (
      user.role === UserRole.DISTRICT_ADMIN ||
      user.role === UserRole.BLOCK_ADMIN
    ) {
      return res.status(403).json({ error: 'Forbidden: insufficient role for bulk import.' });
    }

    const rows: Record<string, any>[] = req.body?.rows;

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: '`rows` must be a non-empty array.' });
    }
    if (rows.length > 500) {
      return res.status(400).json({ error: 'Maximum 500 rows per request.' });
    }

    const results: {
      row: number; status: 'created' | 'failed'; name?: string; id?: string; reason?: string;
    }[] = [];

    let created = 0;
    let failed = 0;

    for (let i = 0; i < rows.length; i++) {
      const rowData = rows[i];
      const enriched = {
        ...rowData,
        schoolId: rowData.schoolId || user.schoolId,
      };

      const outcome = await createStudentFromData(enriched, user);

      if ('error' in outcome) {
        failed++;
        results.push({ row: i + 1, status: 'failed', name: rowData.name || '', reason: outcome.error });
      } else {
        created++;
        results.push({ row: i + 1, status: 'created', name: outcome.student.name, id: outcome.student.id });
        await dbStore.addLog({
          id: 'log_' + Date.now() + '_' + i,
          timestamp: new Date().toISOString(),
          schoolId: outcome.student.schoolId,
          schoolName: 'GPS',
          userId: user.id,
          userEmail: user.email,
          userRole: user.role,
          activityType: 'verify',
          status: 'Success',
          details: `[Bulk Import] Onboarded student: ${outcome.student.name}`,
        });
      }
    }

    return res.json({ created, failed, total: rows.length, results });
  });


  // Update Student (Bypass / manual override for demo ease)
  app.patch('/api/students/:id', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { currentLevel, currentSubLevel, targetLevel, levelHistory } = req.body;
    const student = await dbStore.getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: 'Student not found.' });
    if (!(await canAccessStudent(user, student))) return res.status(403).json({ error: 'Forbidden.' });

    await dbStore.updateStudent(student.id, {
      currentLevel: currentLevel !== null && currentLevel !== undefined ? Number(currentLevel) : null,
      currentSubLevel: currentSubLevel !== undefined ? Number(currentSubLevel) : student.currentSubLevel,
      targetLevel: targetLevel !== null && targetLevel !== undefined ? Number(targetLevel) : null,
      levelHistory: levelHistory || student.levelHistory
    });

    res.json({ success: true });
  });

  // Update Student Profile (guardian/medical/logistics fields) — only the
  // student's own school/teacher, or higher admins, may edit; kept separate
  // from the level-update PATCH above so neither contract has to change.
  app.patch('/api/students/:id/profile', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const student = await dbStore.getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: 'Student not found.' });
    if (!(await canAccessStudent(user, student))) return res.status(403).json({ error: 'Forbidden.' });

    const {
      gender, dob, guardianName, guardianRelation, guardianContact, address,
      bloodGroup, disabilityStatus, midDayMealBeneficiary, busRoute, siblingsInSchool, teacherNotes,
    } = req.body;

    const updates: Partial<Student> = {};
    if (gender !== undefined) updates.gender = gender;
    if (dob !== undefined) updates.dob = dob;
    if (guardianName !== undefined) updates.guardianName = guardianName;
    if (guardianRelation !== undefined) updates.guardianRelation = guardianRelation;
    if (guardianContact !== undefined) updates.guardianContact = guardianContact;
    if (address !== undefined) updates.address = address;
    if (bloodGroup !== undefined) updates.bloodGroup = bloodGroup;
    if (disabilityStatus !== undefined) updates.disabilityStatus = disabilityStatus;
    if (midDayMealBeneficiary !== undefined) updates.midDayMealBeneficiary = Boolean(midDayMealBeneficiary);
    if (busRoute !== undefined) updates.busRoute = busRoute;
    if (siblingsInSchool !== undefined) updates.siblingsInSchool = siblingsInSchool;
    if (teacherNotes !== undefined) updates.teacherNotes = teacherNotes;

    await dbStore.updateStudent(student.id, updates);

    res.json({ success: true });
  });

  // Run Onboarding AI Diagnostic Test
  app.post('/api/students/:id/diagnostic', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const student = await dbStore.getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: 'Student not found.' });
    if (!(await canAccessStudent(user, student))) return res.status(403).json({ error: 'Forbidden.' });

    // Parse class number from classGroup (e.g. "Class 2" -> 2)
    const classMatch = student.classGroup.match(/\d+/);
    const classNumber = classMatch ? parseInt(classMatch[0], 10) : 1;

    let questions: Question[];
    let pdfUrl = '';

    try {
      // Generate the official PDF worksheet paper via Puppeteer
      const result = await generateDiagnosticPaper({
        classNumber,
        students: [{
          name: student.name,
          studentId: student.id,
          qrData: {
            age: student.age, classGroup: student.classGroup, section: student.section,
            schoolId: student.schoolId, currentLevel: student.currentLevel,
            currentSubLevel: student.currentSubLevel, targetLevel: student.targetLevel
          }
        }]
      });
      questions = result.questions;
      pdfUrl = `/output/${result.fileName}`;
    } catch (err: any) {
      console.error("Puppeteer paper generation failed, using level generator mock:", err);
      const startLevel = (classNumber - 1) * 12 + 1;
      questions = [];
      for (let lvl = startLevel; lvl < startLevel + 8; lvl++) {
        let lvlQuestions: Question[];
        try {
          lvlQuestions = await generateQuestionsForLevel(Math.min(lvl, LEVEL_COUNT), 0);
        } catch (levelErr) {
          // A level with no written questions is skipped in this mock; a real error is not hidden.
          if (levelErr instanceof NoApprovedContentError) continue;
          throw levelErr;
        }
        lvlQuestions.forEach(q => {
          questions.push({
            ...q,
            question_id: `DIAG_${lvl}_${q.question_id}`,
            source_level: Math.min(lvl, LEVEL_COUNT)
          });
        });
      }
      questions = questions.slice(0, 12);
    }

    res.json({
      student: toPublicStudent(student),
      diagnosticPaper: {
        id: 'diag_' + student.id + '_' + Date.now(),
        studentId: student.id,
        studentName: student.name,
        questions,
        pdfUrl
      }
    });
  });

  // Generate multi-student PDF worksheet paper (Puppeteer pipeline)
  app.post('/api/paper/generate', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    try {
      const { class: classNumber, students } = req.body;
      if (classNumber === undefined || classNumber === null) {
        return res.status(400).json({ success: false, error: 'class is required.' });
      }
      if (!Array.isArray(students) || students.length === 0) {
        return res.status(400).json({ success: false, error: 'students must be a non-empty array.' });
      }

      const result = await generateDiagnosticPaper({
        classNumber: Number(classNumber),
        students: students.map((s: any) => ({ ...s, studentId: s.studentId || s.id || s.rollNo }))
      });

      const pdfUrl = `/output/${result.fileName}`;
      res.json({
        success: true,
        pdfUrl,
        totalSets: result.totalSets,
        studentOrder: result.studentOrder
      });
    } catch (err: any) {
      console.error('Failed to generate class paper sets:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Submit and evaluate Diagnostic responses
  // The diagnostic and baseline submits are the same assessment: same paper,
  // same grading, same placement. They differ only in how the answers arrive —
  // typed on the verification screen, or uploaded as a JSON answer map — and in
  // the response shape each screen reads. One handler, so the grading rules
  // cannot drift apart between them.
  // The paper printed for a child is the one stored on the student when it was
  // generated. Results are graded against exactly that. Going through
  // getStudentAssignedQuestions alone would discard it whenever its questions
  // carry no conceptId (the printed class paper) and quietly use a different,
  // freshly generated paper.
  const resolvePrintedPaper = async (student: Student, classNumber: number): Promise<Question[]> => {
    const printed = student.assignedDiagnosticQuestions;
    return Array.isArray(printed) && printed.length > 0
      ? printed
      : await dbStore.getStudentAssignedQuestions(student.id, classNumber);
  };

  const submitDiagnostic = (mode: 'diagnostic' | 'baseline') => async (req: express.Request, res: express.Response) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    // Both stay mutable: `questions` is resolved server-side below when the
    // caller sends answers alone, and `answers` is re-keyed from positional
    // ids ("Q1".."Qn") to real question ids before grading.
    let { questions, answers } = req.body;
    // Only set by POST /diagnostic/results (hand-marked sheet), never by a client scan.
    const teacherMarks: Record<string, string> | undefined = (req as any).teacherMarks;
    const student = await dbStore.getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: 'Student not found.' });
    if (!(await canAccessStudent(user, student))) return res.status(403).json({ error: 'Forbidden.' });

    // Parse class number from classGroup (e.g. "Class 2" -> 2)
    const classMatch = student.classGroup.match(/\d+/);
    const classNumber = classMatch ? parseInt(classMatch[0], 10) : 1;

    // Resolve the paper server-side when the caller sends answers alone.
    //
    // The scanner's verification screen has the child's answers but no business
    // holding the answer key — it arrives from the server for display and
    // sending it back would let a client decide what "correct" means. Callers
    // that already pass `questions` (the diagnostic workflow) are unaffected.
    if (!Array.isArray(questions) || questions.length === 0) {
      questions = await resolvePrintedPaper(student, classNumber);
    }
    if (!Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({ error: 'No diagnostic paper is on file for this student.' });
    }
    if (!answers || typeof answers !== 'object' || Object.keys(answers).length === 0) {
      return res.status(400).json({ error: 'No answers submitted.' });
    }

    // An uploaded answer sheet is keyed by position — {"Q1":"A","Q2":"5"} — the
    // format printed on the upload screen and the one the ICR pipeline emits.
    // The grading below reads answers by `question_id`, so translate before it
    // runs. Keys that already name a question are left alone, which makes this
    // a no-op for the on-screen diagnostic and lets a mixed sheet through.
    const questionIds = new Set(questions.map((q: Question) => q.question_id));
    const positional: Record<string, string> = {};
    let remapped = 0;
    for (const [key, value] of Object.entries(answers as Record<string, string>)) {
      if (questionIds.has(key)) {
        positional[key] = String(value);
        continue;
      }
      const posMatch = /^q_?(\d+)$/i.exec(key.trim());
      const q = posMatch ? questions[parseInt(posMatch[1], 10) - 1] : undefined;
      if (q) {
        positional[q.question_id] = String(value);
        remapped++;
      }
    }
    // Fallback: if the submitted answer keys don't match the student's
    // assignedDiagnosticQuestions paper (a known issue when the answer-key
    // endpoint returns IDs from the diagnostic_answer_keys collection using a
    // different ID scheme than the assigned paper), try the diagnostic
    // answer-key record directly. This unblocks the bulk-OCR submit path
    // where the verify UI pulls from one source and the submit checks
    // against another. Same translation rules as above.
    if (Object.keys(positional).length === 0) {
      try {
        const ak = await dbStore.getStudentDiagnosticAnswerKey(student.id);
        if (ak && Array.isArray(ak.questions) && ak.questions.length > 0) {
          const akQuestions = ak.questions as Array<Question & { qid?: string }>;
          const akIds = new Set(akQuestions.map((q) => q.question_id || q.qid || ''));
          for (const [key, value] of Object.entries(answers as Record<string, string>)) {
            if (akIds.has(key)) {
              positional[key] = String(value);
              continue;
            }
            const posMatch = /^q_?(\d+)$/i.exec(key.trim());
            const q = posMatch ? akQuestions[parseInt(posMatch[1], 10) - 1] : undefined;
            if (q) {
              positional[q.question_id || q.qid || ''] = String(value);
              remapped++;
            }
          }
          // If the answer-key questions actually match better, prefer them
          // for grading too (so the report uses the right paper).
          if (Object.keys(positional).length > 0) {
            console.log(`[baseline] fell back to diagnostic_answer_keys for ${student.id} (${Object.keys(positional).length} matched)`);
            questions = akQuestions.map((q) => ({
              ...q,
              question_id: q.question_id || q.qid || '',
            })) as Question[];
          }
        }
      } catch (_e) {
        // Non-fatal — we'll fall through to the original 400 below.
      }
    }
    if (Object.keys(positional).length === 0) {
      return res.status(400).json({
        error: `None of the ${Object.keys(answers).length} answer key(s) match this student's paper. Expected question ids like "${questions[0].question_id}" or positions "Q1".."Q${questions.length}" (also "q_1".."q_${questions.length}").`
      });
    }
    if (remapped > 0) console.log(`[baseline] remapped ${remapped} positional answer key(s) for ${student.id}`);
    answers = positional;

    const dateStr = new Date().toISOString().split('T')[0];

    // Idempotency: if this student's diagnostic was already submitted and
    // evaluated today (e.g. a client retry after a timeout), return that
    // existing report instead of re-running the pipeline and re-appending to
    // level history. A genuinely new diagnostic on a later date still runs
    // normally (legitimate re-assessment, not a duplicate retry).
    const existingReports = await dbStore.getEvaluationReports();
    const existingReport = existingReports.find(r =>
      r.worksheetId === 'diagnostic' && r.studentId === student.id && r.timestamp.startsWith(dateStr)
      // A "next paper" built today is a different paper from the earlier diagnostic, not a retry of it.
      && (r.paperId ?? null) === (student.assignedPaperId ?? null)
    );
    if (existingReport) {
      if (mode === 'baseline') {
        return res.json({
          assignedLevel: existingReport.recommendedLevel,
          classNumber,
          recommendedAction: null,
          narrative: existingReport.narrative,
          alreadySubmitted: true
        });
      }
      return res.json({
        student: toPublicStudent(student),
        evaluation: { score: existingReport.score, recommendedLevel: existingReport.recommendedLevel, narrative: existingReport.narrative },
        report: existingReport,
        alreadySubmitted: true
      });
    }

    // Issue #366 — OCR review gate (V0.1 Step 5): never score an uncertain
    // extraction silently. When the caller tells us which scan produced these
    // answers, refuse to grade until every low-confidence/ambiguous response
    // has been reviewed. Callers that send no scanSubmissionId (manual entry,
    // legacy clients, old submissions) are unaffected.
    //
    // Deliberately keyed on the scan's own id, NOT on studentId: a child can
    // have an unrelated pending scan, which must not block a typed submission.
    const scanSubmissionId = typeof req.body?.scanSubmissionId === 'string'
      ? req.body.scanSubmissionId.trim()
      : '';
    if (scanSubmissionId) {
      const scan = await dbStore.getScanSubmissionById(scanSubmissionId);
      if (!scan) {
        return res.status(404).json({
          error: 'Scan submission not found.',
          code: 'SCAN_NOT_FOUND',
          scanSubmissionId
        });
      }
      // The scan must belong to the student being scored. A bulk sheet may
      // legitimately have no studentId; in that case fall back to the student's
      // school so a scan can never be attached to an unrelated child by id.
      if (scan.studentId) {
        if (scan.studentId !== student.id) {
          return res.status(403).json({
            error: 'This scan belongs to a different student.',
            code: 'SCAN_STUDENT_MISMATCH',
            scanSubmissionId
          });
        }
      } else if (scan.schoolId && student.schoolId && scan.schoolId !== student.schoolId) {
        return res.status(403).json({
          error: 'This scan belongs to a different school.',
          code: 'SCAN_STUDENT_MISMATCH',
          scanSubmissionId
        });
      }

      // Block only genuinely-uncertain, not-yet-reviewed answers. A pending
      // high-confidence answer (requiresReview === false), or one already
      // reviewed/corrected, is safe to score.
      const responses = await dbStore.getExtractedResponses({ scanSubmissionId });
      const pendingReview = responses
        .filter(r => r.reviewState === 'pending' && r.requiresReview === true)
        .map(r => ({ questionId: r.questionId, pageNumber: r.pageNumber }));
      if (pendingReview.length > 0) {
        return res.status(409).json({
          error: `This scan has ${pendingReview.length} answer(s) awaiting review before scoring.`,
          code: 'SCAN_REVIEW_REQUIRED',
          scanSubmissionId,
          pendingReview
        });
      }
    }

    // Variables assigned by the scoring block below. Declared here (function
    // scope) so the rest of the handler can read them after the local block.
    let score = 0;
    let recommendedLevel = 1;
    let narrative = '';
    let pipelineDetail: {
      rootCauses?: EvaluationReport['rootCauses'];
      levelsFailed?: number[];
      prerequisitesToCheck?: string[];
      performanceByDifficulty?: EvaluationReport['performanceByDifficulty'];
    } = {};

    // Grade the submitted answers server-side. We do this ourselves instead
    // of trusting the Python pipeline / Gemini / evalData.demonstrated_level
    // because:
    //   - the Python pipeline frequently fails (503 retries logged in earlier
    //     sessions) and even when it succeeds, the demonstrated_level string
    //     can be empty or unparseable
    //   - Gemini's deterministic fallback maps `recommendedLevel` to the
    //     lowest source_level of any failed question, which for Class 2 papers
    //     is level 2 regardless of how many questions the student actually
    //     answered — that's the "always level 2" bug the user reported
    //   - the prior hardcoded `(classNumber - 1) * 10 + 1` formula was a
    //     placeholder that produced nonsense for partial scores
    //
    // The placement we return is computed purely from the paper's source_level
    // distribution and the answers the teacher keyed in. The placement has
    // three components:
    //   - score:          number of boxes answered correctly
    //   - recommendedLevel: lowest source_level where the student failed any
    //                       question (Weakest-Level Mapping). All-correct →
    //                       max source_level + 1, capped at 93.
    //   - subLevel:       0 (Mastery) / 1 (Easier) / 2 (Remedial) within the
    //                       recommended level based on how many of that level's
    //                       questions were missed.
    const questionResults = questions.map((q) => {
      const srcLevel = Number(q.source_level);
      return {
        q,
        // answersMatch, not string equality: these answers are OCR'd
        // handwriting, and "07" vs "7" is notation rather than a wrong
        // answer. Getting this wrong does not just lose a mark, it lowers
        // the child's placement. See backend/src/answerMatching.ts.
        // A teacher's mark is final when results were entered by hand. Some
        // printed question types (group-circle, fill-number) carry no stored
        // answer, so comparing a typed answer to it could never score them.
        isCorrect: teacherMarks
          ? teacherMarks[q.question_id] === 'correct'
          : answersMatch(answers[q.question_id], q.answer) || matchesChoiceLetter(answers[q.question_id], q),
        sourceLevel: Number.isFinite(srcLevel) ? srcLevel : NaN,
      };
    });
    score = questionResults.filter((r) => r.isCorrect).length;
    // One-to-one correspondence log: print every question's verdict so the
    // backend trace shows exactly what was matched against what. Format:
    //   [diag] qid=Q_L20_1_1_b1  submitted="2"  expected="2"  ✓  L20  S1.1
    // Lets the teacher + dev correlate the UI table with the grading pass
    // without needing to log every question's full payload.
    console.log(`[diag] ${student.id} (${student.name}, Class ${classNumber}) — grading ${questionResults.length} questions, ${score} correct`);
    for (const r of questionResults) {
      const submitted = String(answers[r.q.question_id] ?? '').trim();
      const mark = r.isCorrect ? '✓' : (submitted ? '✗' : '—');
      const lvl = Number.isFinite(r.sourceLevel) ? `L${r.sourceLevel}` : 'L?';
      const concept = r.q.conceptId ? ` ${r.q.conceptId}` : '';
      console.log(
        `[diag]   ${mark} qid=${r.q.question_id}  submitted=${JSON.stringify(submitted)}  expected=${JSON.stringify(String(r.q.answer ?? ''))}  ${lvl}${concept}`
      );
    }
    const allCorrect = questionResults.every((r) => r.isCorrect);
    const wrongResults = questionResults.filter((r) => !r.isCorrect);
    const assessedLevels: number[] = questionResults
      .map((r) => r.sourceLevel)
      .filter((l): l is number => Number.isFinite(l));
    const failedLevels: number[] = (Array.from(new Set(
      wrongResults
        .map((r) => r.sourceLevel)
        .filter((l): l is number => Number.isFinite(l))
    )) as number[]).sort((a, b) => a - b);

    if (failedLevels.length > 0) {
      // Weakest-Level Mapping: place at the lowest level the child failed.
      recommendedLevel = Math.max(1, failedLevels[0]);
    } else if (wrongResults.length > 0) {
      // The child got questions wrong, but none of those questions carries a
      // usable `source_level`. Branching on `failedLevels` alone would fall
      // through to the mastery case below and PROMOTE a child who failed —
      // `source_level` is typed `number` but arrives from Mongo unchecked,
      // which is why it is guarded at all. Hold at the lowest level the paper
      // actually assessed instead, and say so loudly: this is a data defect
      // in the paper, not a fact about the child.
      const lowestAssessed = assessedLevels.length > 0 ? Math.min(...assessedLevels) : 1;
      recommendedLevel = Math.max(1, lowestAssessed);
      console.warn(
        `[diag] ${student.id}: ${wrongResults.length} wrong answer(s) but none carry a numeric source_level. ` +
        `Holding at Level ${recommendedLevel} rather than promoting. Question ids: ` +
        wrongResults.map((r) => r.q.question_id).join(', ')
      );
    } else {
      // Genuinely all correct: advance one past the hardest level assessed.
      // Capped at 59, not 93: worksheet generation still throws UnknownLevelError above 59.
      const maxLevel = Math.max(0, ...assessedLevels);
      recommendedLevel = Math.min(59, maxLevel + 1);
      // Skip levels an earlier diagnostic already showed the child knows; stop at the
      // next level that failed or was never checked.
      recommendedLevel = await levelAfterPass(student.id, recommendedLevel, new Date().toISOString());
    }
    pipelineDetail = readPipelineDetail({}, questions, answers);
    narrative = `Determined locally: student solved ${score}/${questions.length} questions correctly. Placed at Level ${recommendedLevel} using Weakest-Level Mapping.`;

    // For the PASS case, the Python pipeline's deterministic fallback narrative
    // is unreliable — it emits a generic "Deterministic fallback" narrative
    // with fabricated root causes even when there are no wrong answers.
    // Generate a success narrative locally so the report reflects the
    // actual demonstrated mastery.
    if (allCorrect) {
      const masteredTitles = Array.from(new Set(
        questionResults
          .map((r) => describeConcept(r.q.conceptId)?.levelTitle)
          .filter((t): t is string => Boolean(t))
      ));

      narrative = [
        '='.repeat(60),
        '            FLN ASSESSMENT REPORT CARD',
        '='.repeat(60),
        '',
        `Student Name: ${student.name}`,
        `Student ID: ${student.id}`,
        `Enrolled Class: ${classNumber}`,
        `Test Date: ${dateStr}`,
        '',
        ' PLACEMENT',
        '-'.repeat(60),
        `Assigned Level: Level ${recommendedLevel}`,
        'Reason: Mastery demonstrated across all assessed competencies.',
        'Confidence: 95%',
        '',
        ' COMPETENCIES DEMONSTRATED',
        '-'.repeat(60),
        ...masteredTitles.map((t) => `  [OK] ${t}`),
        '',
        ' NEXT STEPS FOR TEACHER',
        '-'.repeat(60),
        'SHORT-TERM (Next 1-2 weeks):',
        '1. Reinforce demonstrated competencies through daily practice.',
        `2. Introduce next-level concepts to extend the student's growth.`,
        '3. Continue routine class participation and worksheet drills.',
        '',
        'MEDIUM-TERM (Next month):',
        `- Target next milestone: Level ${Math.min(59, recommendedLevel + 1)}.`,
        '',
        'The student demonstrated mastery in this attempt. No prerequisite remediation is required.',
        '',
        '='.repeat(60),
      ].join('\n');
    }

    // Determine the subLevel based on weakest-level mapping questions
    let subLevel = 0; // default Mastery
    // Reuses questionResults rather than re-grading: the same comparison
    // implemented twice is the same comparison waiting to drift apart, and
    // the second copy here previously used bare string equality even after
    // the first was fixed.
    const levelQuestions = questionResults.filter(r => r.sourceLevel === recommendedLevel);
    if (levelQuestions.length > 0) {
      const failedCount = levelQuestions.filter(r => !r.isCorrect).length;

      if (failedCount === levelQuestions.length) {
        subLevel = 2; // Remedial (failed all)
      } else if (failedCount > 0) {
        subLevel = 1; // Easier (failed some)
      } else {
        subLevel = 0; // Mastery
      }
    }

    // Per-level breakdown for the diagnostic panel: distinct level numbers
    // bucketed by pass/fail. De-duplicated with Set so multiple questions at
    // the same level collapse to a single "L5 passed" / "L5 failed" entry.
    const passedLevelSet = new Set<number>();
    const failedLevelSet = new Set<number>();
    for (const r of questionResults) {
      const lvl = r.sourceLevel;
      if (!Number.isFinite(lvl)) continue;
      (r.isCorrect ? passedLevelSet : failedLevelSet).add(lvl);
    }
    const passedLevels = Array.from(passedLevelSet).sort((a, b) => a - b);
    const failedLevelsList = Array.from(failedLevelSet).sort((a, b) => a - b);

    // Skill gaps: pull conceptIds from every FAILED level, plus each of those
    // concept's direct prerequisites (so the panel can show "you are also
    // shaky on the foundation skills that feed into these"). De-duped by
    // conceptId so each gap is listed once.
    const skillGapMap = new Map<string, { conceptId: string; level: number; levelTitle: string; strand: string }>();
    for (const lvl of failedLevelsList) {
      const cfg = CURRICULUM_MAPPING[lvl];
      if (!cfg) continue;
      const desc = describeConcept(cfg.conceptId);
      if (desc && !skillGapMap.has(desc.conceptId)) {
        skillGapMap.set(desc.conceptId, desc);
      }
    }
    // Direct prereqs of every failed concept — these are the foundation
    // skills the student needs to remediate before re-attempting the failed
    // levels. Use directPrerequisites() for the immediate one-hop edges
    // (resolvePrerequisites() returns the full transitive closure, which
    // would surface too many concepts and bury the real gaps).
    for (const lvl of failedLevelsList) {
      const cfg = CURRICULUM_MAPPING[lvl];
      if (!cfg) continue;
      for (const prereqId of directPrerequisites(cfg.conceptId)) {
        const desc = describeConcept(prereqId);
        if (desc && !skillGapMap.has(desc.conceptId)) {
          skillGapMap.set(desc.conceptId, desc);
        }
      }
    }
    const skillGaps = Array.from(skillGapMap.values()).sort((a, b) => a.level - b.level);

    // Update Student placing levels
    const levelHistory = [...student.levelHistory, {
      level: recommendedLevel,
      subLevel,
      date: new Date().toISOString().split('T')[0],
      reason: CYCLE_NAMES[0] // 'Baseline'
    }];

    await dbStore.updateStudent(student.id, {
      currentLevel: recommendedLevel,
      currentSubLevel: subLevel,
      targetLevel: Math.min(59, recommendedLevel + 1),
      levelHistory
    });

    // Concept mastery per strand, from how the student actually did on this
    // paper's questions in that strand: >= 80% correct is Strong, >= 60% is
    // Satisfactory, anything lower is Needs Practice. (It used to compare
    // recommendedLevel against four fixed thresholds that every class's level
    // range now exceeds, so every strand came out Strong regardless of score —
    // #577.)
    const strandOf = (r: (typeof questionResults)[number]) =>
      CURRICULUM_MAPPING[r.sourceLevel]?.strand
      || (r.q.conceptId ? describeConcept(r.q.conceptId)?.strand : undefined)
      || r.q.topic
      || 'General Mathematics';
    const strandOutcomes = new Map<string, { correct: number; total: number }>();
    for (const r of questionResults) {
      const strand = strandOf(r);
      const o = strandOutcomes.get(strand) ?? { correct: 0, total: 0 };
      o.total += 1;
      if (r.isCorrect) o.correct += 1;
      strandOutcomes.set(strand, o);
    }
    const conceptMastery: { [topic: string]: "Strong" | "Needs Practice" | "Satisfactory" } = {};
    for (const [strand, { correct, total }] of strandOutcomes) {
      const pct = total > 0 ? (correct / total) * 100 : 0;
      conceptMastery[strand] = pct >= 80 ? 'Strong' : pct >= 60 ? 'Satisfactory' : 'Needs Practice';
    }

    // Persist what the child actually wrote, alongside the verdict.
    //
    // The diagnostic is the assessment that sets a child's starting level, and
    // until now it was the one assessment whose evidence was discarded: only an
    // EvaluationReport was written, so a placement could never be traced back to
    // the answers that produced it. The paper travels with the submission
    // because a diagnostic is generated per child and is not stored as a
    // Worksheet — see the `questions` field on AnswerSubmission.
    const submission: AnswerSubmission = {
      id: 'sub_diag_' + student.id + '_' + Date.now(),
      worksheetId: 'diagnostic',
      studentId: student.id,
      studentName: student.name,
      schoolId: student.schoolId,
      classId: student.classGroup,
      submittedAt: new Date().toISOString(),
      isDelayed: false,
      answers,
      questions
    };
    await dbStore.addAnswerSubmission(submission);

    // For the PASS case (10/10), the Python pipeline's deterministic fallback
    // narrative is unreliable — it emits a generic "Deterministic fallback
    // based on wrong answers" narrative with fabricated root causes even
    // when there are no wrong answers. Generate a success narrative locally
    // so the report reflects the actual demonstrated mastery.
    if (allCorrect) {
      const masteredTitles = Array.from(new Set(
        questionResults
          .map((r) => describeConcept(r.q.conceptId)?.levelTitle)
          .filter((t): t is string => Boolean(t))
      ));

      narrative = [
        '='.repeat(60),
        '            FLN ASSESSMENT REPORT CARD',
        '='.repeat(60),
        '',
        `Student Name: ${student.name}`,
        `Student ID: ${student.id}`,
        `Enrolled Class: ${classNumber}`,
        `Test Date: ${dateStr}`,
        '',
        ' PLACEMENT',
        '-'.repeat(60),
        `Assigned Level: Level ${recommendedLevel}`,
        'Reason: Mastery demonstrated across all assessed competencies.',
        'Confidence: 95%',
        '',
        ' COMPETENCIES DEMONSTRATED',
        '-'.repeat(60),
        ...masteredTitles.map((t) => `  [OK] ${t}`),
        '',
        ' NEXT STEPS FOR TEACHER',
        '-'.repeat(60),
        'SHORT-TERM (Next 1-2 weeks):',
        '1. Reinforce demonstrated competencies through daily practice.',
        `2. Introduce next-level concepts to extend the student's growth.`,
        '3. Continue routine class participation and worksheet drills.',
        '',
        'MEDIUM-TERM (Next month):',
        `- Target next milestone: Level ${Math.min(59, recommendedLevel + 1)}.`,
        '',
        'The student demonstrated mastery in this attempt. No prerequisite remediation is required.',
        '',
        '='.repeat(60),
      ].join('\n');
    }

    // Aggregate outcomes per concept, in first-seen order so the result is
    // deterministic for a given paper.
    const conceptOutcomes = new Map<string, { correct: number; total: number }>();
    for (const r of questionResults) {
      const conceptId = r.q.conceptId;
      if (!conceptId) continue;
      const o = conceptOutcomes.get(conceptId) ?? { correct: 0, total: 0 };
      o.total += 1;
      if (r.isCorrect) o.correct += 1;
      conceptOutcomes.set(conceptId, o);
    }

    // A concept counts as failed only when the student got none of its
    // questions right. Per-question correctness is the only source of truth
    // here — conceptMastery above is per strand, which is coarser than the
    // per-concept grouping a failed concept needs.
    const failedConceptIds: string[] = [];
    for (const [conceptId, { correct }] of conceptOutcomes) {
      if (correct === 0) failedConceptIds.push(conceptId);
    }

    // PASS case: every strand on the paper is Strong. Per-strand scoring
    // already gives 100% everywhere here; this keeps the guarantee explicit
    // and uses the same strandOf() so the keys always match.
    if (allCorrect) {
      for (const r of questionResults) {
        conceptMastery[strandOf(r)] = 'Strong';
      }
    }

    // Prerequisite Learning Path.
    //
    // Identity comes from ONE authoritative field: Question.conceptId — the
    // immutable S1.1-S7.18 tag of the 93-level framework that the concept
    // question generator already stamps on every question it produces, and the
    // key CURRICULUM_MAPPING is built around.
    //
    //   question result (correct / incorrect, from the submitted answers)
    //     -> q.conceptId          (skip the question when absent)
    //     -> CONCEPT_PREREQUISITES (Research/02-93-levels/framework-build/fln_level_networks.md, prereq edges only)
    //     -> prerequisiteLearningPath
    //
    // There is no level-number arithmetic, no topic/subtopic string matching and
    // no translation table. A question whose conceptId is missing, or a concept
    // with no prerequisite edge, contributes nothing — the path is omitted
    // rather than guessed at.
    let prerequisiteLearningPath: EvaluationReasoning['prerequisiteLearningPath'];
    if (failedConceptIds.length > 0) {
      // Walk each failed concept's transitive prerequisites. `mergedPrereqs`
      // keeps first-seen order (deepest foundation first); `prereqCount` records
      // how many distinct failed concepts each prerequisite blocks.
      const mergedPrereqs: string[] = [];
      const prereqCount = new Map<string, number>();
      for (const conceptId of failedConceptIds) {
        const chain = resolvePrerequisites(conceptId);
        for (const p of chain) {
          if (!mergedPrereqs.includes(p)) mergedPrereqs.push(p);
          prereqCount.set(p, (prereqCount.get(p) ?? 0) + 1);
        }
      }

      if (mergedPrereqs.length > 0) {
        // Render ids as curriculum titles via CURRICULUM_MAPPING; an id the
        // curriculum does not know is dropped rather than shown raw.
        const titleOf = (conceptId: string): string | undefined =>
          describeConcept(conceptId)?.levelTitle;
        const titles = (ids: string[]): string[] =>
          ids.map(titleOf).filter((t): t is string => Boolean(t));

        // A prerequisite blocking two or more failed concepts is a shared
        // foundation; the rest are supporting skills.
        const highPriorityFoundations = titles(
          mergedPrereqs.filter((p) => (prereqCount.get(p) ?? 0) >= 2)
        );
        const supportingSkills = titles(
          mergedPrereqs.filter((p) => (prereqCount.get(p) ?? 0) < 2)
        );
        const affectedCompetencies = titles(failedConceptIds);

        prerequisiteLearningPath = {
          highPriorityFoundations,
          supportingSkills,
          affectedCompetencies,
          remediationSequence: [
            ...highPriorityFoundations,
            ...supportingSkills,
            ...affectedCompetencies,
          ],
        };
      }
    }

    // Assemble the full EvaluationReasoning payload. Two branches:
    //
    //   FAIL: existing behavior — emitted when prerequisiteLearningPath exists
    //   PASS: emitted when allCorrect (no failed concepts) — communicates
    //         mastery, progression toward the next milestone, no remediation.
    //
    // Every field is filled from a value this handler has already computed —
    // the narrative string, the conceptMastery object, the
    // recommendedLevel/subLevel placement, and the existing 93-level
    // CURRICULUM_MAPPING. Nothing is inferred or invented: where this handler
    // holds no real data (blockers, recommendations) the arrays are left
    // empty and the UI hides those sections.
    let reasoning: EvaluationReasoning | undefined;
    if (prerequisiteLearningPath) {
      // FAIL branch — derive the demonstrated level from the actual failed
      // concepts' source_levels (via CURRICULUM_MAPPING), NOT from
      // recommendedLevel. recommendedLevel is the *placement* (administrative,
      // set by the Python pipeline); the failed concepts live at the level
      // the student is actually working on. If multiple concepts failed, use
      // the minimum level (the most foundational gap). When no failed concept
      // could be resolved to a level, fall back to recommendedLevel.
      let demonstratedLevel = recommendedLevel;
      let nextDemonstratedLevel: number | null = recommendedLevel + 1;
      if (failedConceptIds.length > 0) {
        const failedFlnLevels: number[] = [];
        for (const cid of failedConceptIds) {
          const cfg = Object.values(CURRICULUM_MAPPING).find((c) => c.conceptId === cid);
          if (cfg) failedFlnLevels.push(cfg.levelNumber);
        }
        if (failedFlnLevels.length > 0) {
          demonstratedLevel = Math.min(...failedFlnLevels);
          nextDemonstratedLevel = Math.min(59, demonstratedLevel + 1);
        }
      }
      const currentCfg = CURRICULUM_MAPPING[demonstratedLevel];
      const nextCfg = nextDemonstratedLevel != null ? CURRICULUM_MAPPING[nextDemonstratedLevel] : undefined;
      reasoning = {
        explanation: {
          // Restatement of the already-computed score and placement; it
          // asserts nothing the report does not already say.
          headline: `Scored ${score}/${questions.length}. Placed at Level ${recommendedLevel}.${subLevel}.`,
          // The pipeline (or Gemini fallback) narrative, reused verbatim.
          narrative,
        },
        conceptMastery,
        learningProgression: {
          currentLevel: demonstratedLevel,
          currentLevelName: currentCfg?.levelTitle ?? '',
          currentStrand: currentCfg?.strand ?? '',
          nextMilestone: nextCfg
            ? { level: nextCfg.levelNumber, name: nextCfg.levelTitle, strand: nextCfg.strand }
            : null,
          // No blocker or recommendation data is produced anywhere in this
          // handler. Empty is the honest value; the UI renders neither.
          blockers: [],
          recommendations: [],
        },
        prerequisiteLearningPath,
      };
    } else if (allCorrect) {
      // PASS branch — student demonstrated mastery of all assessed
      // competencies. Communicate progression toward the next milestone;
      // no remediation needed.
      const currentCfg = CURRICULUM_MAPPING[recommendedLevel];
      const nextCfg = CURRICULUM_MAPPING[recommendedLevel + 1];
      reasoning = {
        explanation: {
          headline: `Scored ${score}/${questions.length}. Mastery demonstrated.`,
          // The locally-built success narrative (overrode Python's fallback
          // narrative above), or a generic PASS summary if Python somehow
          // produced an empty string.
          narrative: narrative || `All ${questions.length} assessed competencies demonstrated.`,
        },
        conceptMastery,
        learningProgression: {
          currentLevel: recommendedLevel,
          currentLevelName: currentCfg?.levelTitle ?? '',
          currentStrand: currentCfg?.strand ?? '',
          nextMilestone: nextCfg
            ? { level: nextCfg.levelNumber, name: nextCfg.levelTitle, strand: nextCfg.strand }
            : null,
          // Empty arrays — honest absence of remediation data; the UI hides
          // sections that would render only with blockers / recommendations.
          blockers: [],
          recommendations: [],
        },
        // prerequisiteLearningPath is OMITTED — there are no failed
        // competencies, so no remediation path. The frontend's
        // `{r.prerequisiteLearningPath && ...}` guard correctly hides the
        // Prerequisite Learning Path section when undefined.
      };
    }

    const report: EvaluationReport = {
      id: 'rep_diag_' + Date.now(),
      studentId: student.id,
      worksheetId: 'diagnostic',
      ...(student.assignedPaperId ? { paperId: student.assignedPaperId } : {}),
      score,
      totalQuestions: questions.length,
      conceptMastery,
      narrative,
      recommendedLevel,
      recommendedSubLevel: subLevel,
      timestamp: new Date().toISOString(),
      ...pipelineDetail,
      // Per-level pass/fail breakdown — the diagnostic does not assign a
      // placement level (intentional, per the new analytics-first model).
      // The UI uses these to show which levels were demonstrated vs which
      // need remediation, derived from the actual submitted answers.
      passedLevels,
      failedLevels,
      skillGaps,
      ...(reasoning ? { reasoning } : {}),
    };

    // Count this paper against the child's levels before it is saved: what they missed becomes pending
    // (or stays pending), what they now have fully right is cleared.
    await recordLevelResults(student, passedLevels, failedLevels, report.timestamp);

    await dbStore.addEvaluationReport(report);
    invalidateFingerprintCache();

    try {
      await assignStudentToArchetype(student.id);
    } catch (error) {
      console.error('[archetype] Failed to assign student to misconception archetype:', error);
    }

    // Issue #845: certification eligibility is NOT evaluated on diagnostic
    // submissions. Only End-of-year worksheet submissions trigger it
    // (see routes/evaluation.ts).

    await dbStore.addLog({
      id: 'log_' + Date.now(),
      timestamp: new Date().toISOString(),
      schoolId: student.schoolId,
      schoolName: 'GPS',
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      activityType: 'scan',
      status: 'Success',
      details: `Submitted and scored diagnostic for ${student.name}. Placed at Level ${recommendedLevel}`
    });

    if (mode === 'baseline') {
      // The upload screen places a child and reports the placement; it has no
      // roster row to refresh and renders the narrative on its own.
      return res.json({
        assignedLevel: recommendedLevel,
        classNumber,
        recommendedAction: report.rootCauses && report.rootCauses.length > 0
          ? `Focus on ${report.rootCauses.length} identified error pattern(s).`
          : null,
        narrative
      });
    }

    res.json({ student: toPublicStudent(student), evaluation: { score, recommendedLevel, narrative }, report });
  };

  app.post('/api/students/:id/diagnostic/submit', submitDiagnostic('diagnostic'));
  app.post('/api/students/:id/baseline/submit', submitDiagnostic('baseline'));

  // ─── Results entry without a scanner ────────────────────────────────────────
  // A teacher marks each question of the printed paper right, wrong or blank.
  // The browser never sees the answer key: it only receives the questions to
  // show, and the server turns the marks into answers before grading with the
  // same pipeline as a scanned sheet (submitDiagnostic).
  app.get('/api/students/:id/diagnostic/paper', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    const student = await dbStore.getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: 'Student not found.' });
    if (!(await canAccessStudent(user, student))) return res.status(403).json({ error: 'Forbidden.' });

    const printed = student.assignedDiagnosticQuestions;
    if (!Array.isArray(printed) || printed.length === 0) {
      // The level is still useful: a child with a level can have a next paper built.
      return res.status(404).json({ error: 'No worksheet has been generated for this student yet.', currentLevel: student.currentLevel ?? null });
    }
    res.json({
      studentId: student.id,
      name: student.name,
      classGroup: student.classGroup,
      currentLevel: student.currentLevel ?? null,
      questions: printed.map((q, i) => ({
        questionId: q.question_id,
        number: i + 1,
        prompt: String((q as any).question ?? (q as any).question_text ?? (q as any).text ?? ''),
      })),
    });
  });

  app.post('/api/students/:id/diagnostic/results', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    const student = await dbStore.getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: 'Student not found.' });
    if (!(await canAccessStudent(user, student))) return res.status(403).json({ error: 'Forbidden.' });

    const printed = student.assignedDiagnosticQuestions;
    if (!Array.isArray(printed) || printed.length === 0) {
      return res.status(404).json({ error: 'No worksheet has been generated for this student yet.' });
    }
    const marks = req.body?.results;
    if (!marks || typeof marks !== 'object') {
      return res.status(400).json({ error: '`results` must map each question id to "correct", "wrong" or "blank".' });
    }
    const answers: Record<string, string> = {};
    for (const q of printed) {
      const mark = (marks as Record<string, unknown>)[q.question_id];
      if (mark !== 'correct' && mark !== 'wrong' && mark !== 'blank') {
        return res.status(400).json({ error: `Missing result for ${q.question_id}. Mark every question correct, wrong or blank.` });
      }
      // A wrong or blank mark is sent as an empty answer, which never matches.
      answers[q.question_id] = mark === 'correct' ? String(q.answer ?? '') : '';
    }
    req.body = { answers };
    (req as any).teacherMarks = marks;
    return submitDiagnostic('diagnostic')(req, res);
  });
}
