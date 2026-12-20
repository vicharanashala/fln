/**
 * Regression coverage for Issue #754's bounded roster fetch contract.
 *
 * These are source-level checks: they guard the request shape and route
 * support without requiring a live MongoDB or seeded 86k-student fixture.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8');

test('teacher dashboard uses a bounded, searchable student request', () => {
  const src = read('frontend/src/components/dashboards/TeacherDashboard.tsx');
  assert.doesNotMatch(src, /\/api\/students\?all=1/);
  assert.match(src, /limit:\s*String\(ROSTER_PAGE_SIZE\)/);
  assert.match(src, /offset:\s*String\(\(page\s*-\s*1\)\s*\*\s*ROSTER_PAGE_SIZE\)/);
  assert.match(src, /params\.set\('q',\s*debouncedSearch\)/);
});

test('volunteer dashboard uses a bounded, class-scoped, searchable request', () => {
  const src = read('frontend/src/components/dashboards/VolunteerDashboard.tsx');
  assert.doesNotMatch(src, /\/api\/students\?all=1/);
  assert.match(src, /limit:\s*String\(ROSTER_PAGE_SIZE\)/);
  // VolunteerDashboard builds these filter values in the URLSearchParams
  // initializer rather than calling params.set for each one.
  assert.match(src, /(?:params\.set\('classGroup'|classGroup:\s*activeClass\.className)/);
  assert.match(src, /(?:params\.set\('section'|section:\s*activeClass\.section)/);
  assert.match(src, /params\.set\('q',\s*debouncedSearch\)/);
});

test('student list and progress screens request 200-row pages with server search', () => {
  for (const relative of [
    'frontend/src/components/panels/StudentListPanel.tsx',
    'frontend/src/components/panels/StudentProgressPanel.tsx',
    'frontend/src/components/panels/AttendancePanel.tsx',
  ]) {
    const src = read(relative);
    assert.match(src, /const PAGE_SIZE = 200/);
    assert.match(src, /limit:\s*String\(PAGE_SIZE\)/);
    assert.match(src, /offset:\s*String\(\(page\s*-\s*1\)\s*\*\s*PAGE_SIZE\)/);
    // The student list uses debouncedSearch; progress and attendance use
    // debouncedQuery. All three send the debounced value as the server-side q.
    assert.match(src, /params\.set\('q',\s*debounced(?:Search|Query)\)/);
    assert.match(src, /X-Total-Count/);
  }
});

test('student API accepts class/section filters and returns the filtered total', () => {
  const route = read('backend/src/routes/students.ts');
  const db = read('backend/src/db.ts');
  assert.match(route, /req\.query\.classGroup/);
  assert.match(route, /req\.query\.section/);
  assert.match(route, /countOpts\.classGroup/);
  assert.match(route, /countOpts\.section/);
  assert.match(db, /classGroup\?: string; section\?: string/);
});

test('summary endpoint is scoped and does not fall back to unrestricted roles', () => {
  const route = read('backend/src/routes/students.ts');
  const summary = route.slice(route.indexOf("app.get('/api/students/summary'"), route.indexOf("// Students", route.indexOf("app.get('/api/students/summary'")));
  assert.match(summary, /UserRole\.SUPERADMIN/);
  assert.match(summary, /adminAreaIncludesSchool/);
  assert.match(summary, /UserRole\.VOLUNTEER/);
  assert.match(summary, /getSchoolStudentStats/);
  assert.match(summary, /getStudentClassStats/);
});

test('regional admin dashboard uses scoped aggregates rather than the default 10-student page', () => {
  const src = read('frontend/src/components/dashboards/AdminDashboard.tsx');
  assert.match(src, /\/api\/students\/summary/);
  assert.doesNotMatch(src, /apiFetch\(['"]\/api\/students['"]/);
  assert.match(src, /studentStatsBySchool\[school\.id\]/);
});

test('principal dashboard counts classes and loads only the selected class in pages', () => {
  const src = read('frontend/src/components/dashboards/SchoolDashboard.tsx');
  assert.doesNotMatch(src, /apiFetch\(['"]\/api\/students['"]/);
  assert.match(src, /limit:\s*'1'/);
  assert.match(src, /limit:\s*'200'/);
  assert.match(src, /classGroup:\s*activeClass\.className/);
  assert.match(src, /schoolId:\s*activeClass\.schoolId/);
});

test('worksheet panel loads selected class in 200-row pages rather than accepting a whole-school list', () => {
  const src = read('frontend/src/components/panels/WorksheetsPanel.tsx');
  assert.match(src, /limit:\s*'200'/);
  assert.match(src, /classGroup:\s*activeClass\.className/);
  assert.match(src, /section:\s*activeClass\.section/);
  assert.match(src, /schoolId:\s*activeClass\.schoolId/);
  assert.doesNotMatch(src, /interface WorksheetsPanelProps[\s\S]*?students:\s*Student\[\]/);
});

test('student list class recognition cards request true top-three records, not the current page', () => {
  const src = read('frontend/src/components/panels/StudentListPanel.tsx');
  assert.match(src, /limit:\s*'3'/);
  assert.match(src, /sort:\s*'level'/);
  assert.match(src, /params\.set\('classGroup'/);
  assert.match(src, /topStudentsByClass\[getClassTabKey\(c\)\]/);
  assert.match(src, /getClassTabKey\(c\)/);
});

test('Mongo class stats use valid $let variables, supporting indexes and shared certification cutoff', () => {
  const db = read('backend/src/db.ts');
  assert.ok(db.includes("$size: '$$history'"));
  assert.ok(db.includes("$arrayElemAt: ['$$history', -1]"));
  assert.ok(db.includes("'$$lastEntry.level'"));
  assert.ok(db.includes("'$$previousEntry.level'"));
  assert.match(db, /ensureStudentIndex\('school_latest_roster',\s*\{ schoolId:\s*1, _id:\s*-1 \}/);
  assert.match(db, /ensureStudentIndex\('school_class_section_latest',\s*\{ schoolId:\s*1, classGroup:\s*1, section:\s*1, _id:\s*-1 \}/);
  assert.match(db, /CERTIFICATION_LEVEL_THRESHOLD/);
});

test('summary and roster routes catch DB failures and skip a duplicate all-roster count', () => {
  const route = read('backend/src/routes/students.ts');
  const summary = route.slice(route.indexOf("app.get('/api/students/summary'"), route.indexOf('// Students'));
  const roster = route.slice(route.indexOf("app.get('/api/students',"), route.indexOf('// Returns a map of studentId'));
  assert.match(summary, /catch \(error\)/);
  assert.match(summary, /status\(500\)/);
  assert.match(roster, /catch \(error\)/);
  assert.match(roster, /status\(500\)/);
  assert.match(roster, /wantAll \? masked\.length : await dbStore\.countStudents/);
});

test('only profile and diagnostic workflows opt into a complete shared roster', () => {
  const hook = read('frontend/src/components/panels/usePanelData.ts');
  assert.ok(hook.includes("const FULL_ROSTER_PANELS = new Set(['student_profile', 'diagnostic_test']);"));
  assert.ok(hook.includes('!FULL_ROSTER_PANELS.has(activePanel)'), 'full-roster fetch must be gated by the allowlist');
});

test('TeacherDashboard shares its roster summary with ClassSummaryBar', () => {
  const teacher = read('frontend/src/components/dashboards/TeacherDashboard.tsx');
  const bar = read('frontend/src/components/dashboards/ClassSummaryBar.tsx');
  assert.match(teacher, /apiFetch\('\/api\/students\/summary'/);
  assert.match(teacher, /rosterSummary=\{rosterSummary\}/);
  assert.doesNotMatch(bar, /apiFetch\('\/api\/students\/summary'/);
});

test('roster benchmark covers both roles, both concurrency levels, latency and gzip', () => {
  const src = read('backend/scripts/benchmark-student-roster.mjs');
  assert.match(src, /MAX_MEDIAN_MS/);
  assert.match(src, /for \(const concurrency of \[10, 30\]\)/);
  assert.match(src, /TEACHER_AUTH_TOKEN/);
  assert.match(src, /STATE_ADMIN_AUTH_TOKEN/);
  assert.match(src, /allSuccessful = results\.every\(result => result\.status === 200\)/);
  assert.match(src, /allCompressed = results\.every\(result => result\.encoding === 'gzip'\)/);
  assert.match(src, /medianElapsedMs < maxMedianMs/);
  assert.match(src, /return allSuccessful && allCompressed && medianUnderTarget/);
});

test('full roster requests skip the global newest-first sort by default', () => {
  const route = read('backend/src/routes/students.ts');
  const roster = route.slice(route.indexOf("app.get('/api/students',"), route.indexOf('// Returns a map of studentId'));
  assert.match(roster, /requestedSort = typeof req\.query\.sort/);
  assert.match(roster, /requestedSort \|\| \(wantAll \? '' : 'latest'\)/);
});

test('full-roster queries project out embedded question arrays and restricted PII', () => {
  const route = read('backend/src/routes/students.ts');
  const db = read('backend/src/db.ts');
  const profile = read('frontend/src/components/panels/StudentProfilePanel.tsx');
  const diagnostic = read('frontend/src/components/panels/DiagnosticTestPanel.tsx');
  assert.match(route, /opts\.excludeAssignedDiagnosticQuestions = true/);
  assert.match(route, /if \(!canSeeGuardianPII\) opts\.excludeGuardianPII = true/);
  assert.match(db, /projection\.assignedDiagnosticQuestions = 0/);
  assert.match(db, /projection\.guardianContact = 0/);
  assert.match(db, /projection\.address = 0/);
  assert.doesNotMatch(profile, /assignedDiagnosticQuestions/);
  assert.doesNotMatch(diagnostic, /assignedDiagnosticQuestions/);
});

test('student roster indexes are attempted independently', () => {
  const db = read('backend/src/db.ts');
  assert.match(db, /const ensureStudentIndex = async/);
  assert.match(db, /ensureStudentIndex\('schoolId'/);
  assert.match(db, /ensureStudentIndex\('school_latest_roster'/);
  assert.match(db, /ensureStudentIndex\('school_class_section_latest'/);
  assert.match(db, /ensureStudentIndex\('teacherId'/);
  assert.match(db, /catch \(indexError:\s*any\)/);
});

test('shared all-student hook is retained only for profile and diagnostic workflows', () => {
  const hook = read('frontend/src/components/panels/usePanelData.ts');
  assert.ok(hook.includes("const FULL_ROSTER_PANELS = new Set(['student_profile', 'diagnostic_test']);"));
  assert.ok(hook.includes('!FULL_ROSTER_PANELS.has(activePanel)'), 'full-roster fetch must be gated by the allowlist');
});


test('paged roster requests omit assigned diagnostic questions and superadmin full roster is rejected', () => {
  const route = read('backend/src/routes/students.ts');
  const roster = route.slice(route.indexOf("app.get('/api/students',"), route.indexOf('// Returns a map of studentId'));
  assert.match(roster, /opts\.excludeAssignedDiagnosticQuestions = true/);
  assert.match(roster, /if \(wantAll && user\.role === UserRole\.SUPERADMIN\)/);
  assert.match(roster, /Superadmin roster requests must be paginated/);
});

test('administrative school scoping requests only IDs and area codes', () => {
  const route = read('backend/src/routes/students.ts');
  const db = read('backend/src/db.ts');
  assert.ok((route.match(/getSchools\(\{ fields: \['id', 'stateCode', 'districtCode', 'blockCode'\] \}\)/g) || []).length >= 3);
  assert.match(db, /async getSchools\(opts\?: \{ fields\?: Array<'id' \| 'stateCode' \| 'districtCode' \| 'blockCode'> \}\)/);
  assert.match(db, /opts\?\.fields/);
});

test('student list has one server-backed search and exports every matching page', () => {
  const panel = read('frontend/src/components/panels/StudentListPanel.tsx');
  const shared = read('frontend/src/components/panels/PanelShared.tsx');
  const table = read('frontend/src/components/Table.tsx');
  const exportHelper = read('frontend/src/utils/rosterExport.ts');
  assert.match(panel, /placeholder="Filter this roster by name or student ID"/);
  assert.match(panel, /handleExportRosterCsv/);
  assert.match(panel, /exportMatchingStudentsCsv/);
  assert.match(panel, /Export all matching CSV/);
  assert.match(exportHelper, /EXPORT_PAGE_SIZE\s*=\s*1000/);
  assert.match(exportHelper, /limit:\s*String\(EXPORT_PAGE_SIZE\)/);
  assert.match(exportHelper, /offset: String\(offset\)/);
  assert.match(exportHelper, /seenIds\.has/);
  assert.match(exportHelper, /collected\.length < expectedTotal/);
  assert.match(shared, /serverSide/);
  assert.match(shared, /No students registered yet/);
  assert.match(table, /serverSide\?: boolean/);
  assert.match(table, /!serverSide && !hideControls/);
});

test('student list distinguishes an empty search result from an empty roster', () => {
  const panel = read('frontend/src/components/panels/StudentListPanel.tsx');
  assert.match(panel, /No students match your search/);
  assert.match(panel, /No students found in this roster/);
});


test('teacher dashboard uses the summary total for the welcome state and keeps no-match searches visible', () => {
  const src = read('frontend/src/components/dashboards/TeacherDashboard.tsx');
  assert.match(src, /summaryLoaded/);
  assert.match(src, /rosterSummary\.totals\.students/);
  assert.match(src, /shouldShowTeacherWelcome/);
  assert.match(src, /No students match your search/);
});

test('teacher dashboard exports all matching roster pages and delegates local table controls', () => {
  const src = read('frontend/src/components/dashboards/TeacherDashboard.tsx');
  const volunteer = read('frontend/src/components/dashboards/VolunteerDashboard.tsx');
  const exportHelper = read('frontend/src/utils/rosterExport.ts');
  assert.match(src, /hideControls/);
  assert.match(src, /handleExportRosterCsv/);
  assert.match(src, /exportMatchingStudentsCsv/);
  assert.match(src, /Export all matching CSV/);
  assert.match(volunteer, /hideControls/);
  assert.match(volunteer, /exportMatchingStudentsCsv/);
  assert.match(exportHelper, /EXPORT_PAGE_SIZE\s*=\s*1000/);
  assert.match(exportHelper, /limit:\s*String\(EXPORT_PAGE_SIZE\)/);
  assert.match(exportHelper, /offset:\s*String\(offset\)/);
});


test('teacher dashboard hides the table search/export toolbar but keeps table pagination enabled', () => {
  const table = read('frontend/src/components/Table.tsx');
  const teacher = read('frontend/src/components/dashboards/TeacherDashboard.tsx');
  assert.match(table, /hideControls\?: boolean/);
  assert.match(table, /!serverSide && !hideControls/);
  assert.match(teacher, /columns=\{studentColumns\} hideControls/);
  assert.doesNotMatch(teacher, /columns=\{studentColumns\}[^>]*serverSide/);
});
