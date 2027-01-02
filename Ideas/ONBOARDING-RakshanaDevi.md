# Onboarding Document — Rakshana Devi

**GitHub:** rakshanadevimurali  
**Repository:** https://github.com/vicharanashala/fln  
**Fork:** https://github.com/rakshanadevimurali/fln

---

## 1. What is FLN?

**Foundational Literacy and Numeracy (FLN)** refers to the basic ability to read with comprehension and perform simple arithmetic operations — the core skills every child needs before they can meaningfully engage with the rest of their school curriculum. It typically covers children from pre-school through Grade 3 (roughly ages 3–9), and includes skills like letter and word recognition, reading fluency, basic comprehension, number sense, and elementary arithmetic.

FLN is considered the "foundation" of all future learning — without it, a child cannot effectively progress through later grades, no matter how good the rest of the curriculum is.

This software project addresses the critical problem identified in India's education system where enrollment has not translated into actual learning. Large-scale assessments have repeatedly shown that a significant share of children in upper primary grades cannot read a simple grade-appropriate text or solve basic arithmetic problems. This learning gap compounds over time, leading to disengagement, grade repetition, and eventually dropout. The National Education Policy (NEP) 2020 recognized this and stated that achieving universal foundational literacy and numeracy in primary school is the highest near-term priority for the Indian education system.

---

## 2. What do you understand by FLN (as a system)?

FLN is a comprehensive, personalized assessment platform built around a 109-level curriculum framework that tracks and improves student numeracy outcomes (currently mathematics only; literacy is deferred).

**Key Users:**
- **Students:** The primary beneficiaries who take assessments and receive personalized worksheets
- **Teachers:** Manage classes, generate assessments, scan results, view analytics
- **Volunteers:** Support teachers in assessment administration
- **School Administrators:** Monitor school-level progress
- **Block, District, and State Officials:** Track data rolled up through a 7-role hierarchy
- **Superadmins:** System-wide administration and configuration

**Main Entities:**
- **Student Profiles:** Track current FLN level (1-109), assessment history, progress over time, certification status
- **Question Templates:** Stored questions mapped to specific levels with assessment modes (written/observed/both)
- **Worksheets:** Auto-generated, personalized question papers based on student's current level
- **Assessments:** Results from completed worksheets, evaluated automatically via AI
- **Certifications:** Certification records and eligibility rules exist, but no certificate is issued until #838 supplies concept-level evidence; eligibility is only re-evaluated on End-of-year worksheets

**Data Flow:**
1. Teacher generates a question paper (standard for new classes, personalized for profiled students)
2. Paper is printed and distributed
3. Students complete the assessment on paper
4. Teacher scans completed sheets via phone/scanner
5. System reads scanned sheets using Gemma 4 (default: Ollama with `gemma4:cloud`; set `VISION_PROVIDER=google` for Google API with `gemma-4-31b-it`); the written-answer submission path (`/api/evaluation/submit`) uses Gemini
6. Result: Pass → student advances (no certificate is issued yet — `runCertificationEligibility` is called without concept-level evidence, so no certificate is created until issue #838 is done); Fail → FLN level diagnosis + scheduled re-assessment at appropriate level
7. Cycle repeats with increasingly personalized worksheets until student clears grade-level qualifier

The system is built as a monorepo with frontend (React), backend (Node/Express), and AI services (Python evaluation pipeline), all centered around the 109-level curriculum framework where each level maps to specific skills and subskills.

---

## 3. Current State of the Repository — What Has Been Done So Far

### Tech Stack
- **Frontend:** React 19 + Vite + Tailwind CSS (port 5173)
- **Backend:** Node.js + Express + TypeScript, native MongoDB driver (not Mongoose), JSON file fallback for local dev (port 3000)
- **AI Services:** Python evaluation/OCR pipeline; scanned sheets are read by Gemma 4 (default: Ollama with `gemma4:cloud`; set `VISION_PROVIDER=google` for Google API with `gemma-4-31b-it`); Gemini handles written-answer evaluation (`/api/evaluation/submit`)
- **Database:** MongoDB (with JSON fallback for development)
- **Authentication:** JWT-based with bcrypt password hashing, role-based access control

### Implemented Features

**Authentication & Authorization:**
- JWT token-based authentication (`backend/src/auth.ts`)
- Role-based access control for 7 role types (superadmin, admin, district_admin, block_admin, school, teacher, volunteer)
- Secure login with bcrypt password hashing

**Dashboard & UI:**
- Role-specific dashboards for all user types
- Teacher dashboard for class management, worksheet generation, analytics
- Multi-level admin dashboards (state, district, block, school)
- Question template management panel
- Diagnostic test panel

**Worksheet Generation:**
- 109-level curriculum framework (Preschool 1 to Class 4)
- Automatic question paper generation based on student level
- Intent-based question authoring system (issue #486)
- Personalized worksheets per student profile
- Puppeteer-based PDF generation
- Observable and written assessment modes

**OMR & Evaluation:**
- Scan upload functionality (phone/scanner)
- Python AI evaluation pipeline (`ai-services/`)
- Gemma 4 for scan/OCR evaluation (default: Ollama with `gemma4:cloud`; set `VISION_PROVIDER=google` for Google API with `gemma-4-31b-it`); Gemini for written-answer evaluation (`/api/evaluation/submit`)
- ICR (Intelligent Character Recognition) quality checks
- Bulk scan evaluation support

**Student Management:**
- Student profiling with current level tracking
- Assessment history
- Bulk student import via CSV
- Progress tracking across 109 levels
- Certification eligibility determination

**Analytics & Reporting:**
- Student progress analytics
- Class-level performance metrics
- Hierarchical data rollup (school → block → district → admin (state level))
- Certification tracking

**Data Security:**
- Secure token storage and validation

**Code Quality:**
- TypeScript throughout backend and frontend
- ESLint configuration with suppressions
- PR gate checks (`scripts/ci/pr-checks.sh`)
- Type checking via `tsc --noEmit`

---

## 4. Gaps Observed in the Code

### **Gap 1: Hardcoded Level Cap — Issue #706 (PR #1008 merged; issue still open)**
- **Where:** `backend/src/routes/students.ts` (lines 948, 996, 1077, 1168, 1299), `backend/src/routes/evaluation.ts` (lines 736, 1034, 1079), `backend/src/gemini.ts` (line 504), `backend/src/gradeLevelCalculator.ts` (line 63)
- **What:** Student progression was capped at level 59 using hardcoded `Math.min(59, calculatedLevel)` throughout the backend, despite the curriculum expanding to 109 levels
- **Why it matters:** Class 2+ students (levels 61-109) who scored perfectly on diagnostics were incorrectly placed at level 59 instead of advancing properly. Levels 60–109 are 50 of 109 levels, about 46% of the curriculum. `backend/src/config/printableLevels.ts` now sets `PRINTABLE_LEVEL_CAP = 59` deliberately until the level 60+ templates are ready, so progression is capped again on purpose at the printable boundary.
- **Status:** PR #943 closed Dec 17 (merge conflict); PR #1008 (`fix/706-max-level-v2`) merged Dec 31 (commit `1cb6de6e`). Issue #706 is still open — the remaining work is the worksheet templates above level 59 (Idea 1).

### **Gap 2: DoS Vulnerability via Large Request Bodies (RESOLVED — Issue #755)**
- **Where:** `backend/src/index.ts` (lines 185-186)
- **What:** ALL API routes accept 100 MB request bodies, including unauthenticated endpoints like `/api/auth/login`
- **Why it matters:** Attackers can send multiple large requests to exhaust server memory before authentication even runs, creating a Denial of Service vulnerability. Security risk for production deployment.
- **Status:** ✅ Merged as PR #1009 (`fix/755-request-limit-scoping`).

### **Gap 3: Test Files That CI Never Runs (RESOLVED — Issue #759)**
- **Where:** `scripts/ci/pr-checks.sh`, `run_backend_tests()`. It ran the `test:*` scripts listed in `backend/package.json`, then `npm test`, so a test file with no script was never run by any pull request. Five files were in that state:
  - `backend/tests/paper-generator.test.ts` (the regression test for the 4-question PDF cap, #631)
  - `backend/tests/user-scoping.test.ts`
  - `backend/tests/teacher-roster-pagination.test.cjs`
  - `backend/tests/repo-health.test.cjs`
  - `backend/src/scanQuality.test.ts`
- **What:** Since #759 was written, `svg-asset-catalog.test.ts` gained a script and `mfa-enrollment.test.ts` and `binary-roundtrip.test.ts` were deleted from the repo. `main` today has 82 test files (70 in `backend/tests/` and 12 in `backend/src/`) and 75 `test:*` scripts. Four of the five passed when run by hand — `backend/tests/repo-health.test.cjs` fails because the changelog is out of date and because it looks for `Research/fln_L_to_S_crosswalk.json`, which has moved to `Research/02-93-levels/crosswalks/`.
- **Why it mattered:** A test that CI did not run protected nothing. `paper-generator.test.ts` guards the 4-question PDF cap from #631, so a PR could break PDF generation and still show green. That a test only ran once someone added a `test:*` line to `backend/package.json` was also what made two PRs adding such a line conflict in the same place.
- **Status:** ✅ Merged as PR #1010 (`fix/759-ci-test-discovery`).

---

## 5. Ideas for the Project

### **Idea 1: Worksheet Templates Above Level 59**
- **What:** `frontend/public/worksheets/levels_main.html` builds the worksheet PDFs from a `LEVELS` table that still covers levels 1-59 only, and its `requireLevel()` (around line 8540) throws `UnknownLevelError` for any id above the highest it knows. `backend/src/routes/worksheets.ts` catches that and returns HTTP 422 with "Worksheet templates for level N are not ready yet. This button can print levels 1 to 59 only." Add the templates for levels 60-109 so the cap in `PRINTABLE_LEVEL_CAP` can be lifted.
- **Why:** `PRINTABLE_LEVEL_CAP` is deliberately set to 59 (with a comment "Lifting that cap is #706") because the worksheet templates stop at 59. When a Class 2 student scores perfectly on a diagnostic, they should advance to level 71, but today both the placement and the print are capped at 59 — the print path fails with an explicit error rather than a 500 now, but it still fails. The reviewer's test on PR #943 showed the exact scenario: a student placed at 71 triggered `UnknownLevelError` at print time. Adding the templates is what would allow the maintainers to raise `PRINTABLE_LEVEL_CAP` and complete #706.
- **How:**
 - Agree the approach with a maintainer first. The comment in the file itself says ids above 59 need "the reviewed 59→93 crosswalk and a re-keyed LEVELS table (migration step 3)".
 - Option A: re-key `LEVELS` with the reviewed crosswalk so levels 60-109 have templates.
 - Option B: make `POST /api/worksheets/generate-level-pdf` fall back to the nearest level it can build and say which level it used, instead of returning 422.
 - Either way, add a test that generates a PDF for a level 70 and a level 109 student.

### **Idea 2: Automated End-to-End Browser Tests for Critical Paths**
- **What:** Implement automated end-to-end browser tests for core workflows (login → generate worksheet → evaluate → certify)
- **Why:** The backend does have a test suite: `backend/tests/` holds files and `backend/package.json` defines 75 `test:*` scripts (for running individual tests by hand). `scripts/ci/pr-checks.sh` now runs discovered test files via `test-discovery.sh`, plus 5 explicit scripts, plus `npm test`. Main today has 82 test files total (70 in `backend/tests/` and 12 in `backend/src/`). What none of it covers is the app running in a browser, so a flow can break between the frontend and the API and every check still passes. (`CONTRIBUTING.md` says there are no automated tests at the repository root; `CLAUDE.md` says there is no test suite beyond `backend/src/__checks__/` — both are out of date, and they are where the earlier wording of this idea came from.)
- **How:**
 - Use Playwright or Cypress for E2E tests
 - Test each role's critical path
 - Add to PR gate checks (`scripts/ci/pr-checks.sh`)
 - Mock Gemini AI calls for deterministic results

### **Idea 3: Component Library Extraction**
- **What:** Extract reusable UI components (badges, tables, filters, dropdowns) into a shared component library with Storybook documentation
- **Why:** Most panels hand-roll their own markup instead of reusing shared components, which is why the largest files keep growing: `frontend/src/components/panels/` has 34 panel components (39 `.tsx` files minus 5 `.test.tsx`), and only `PanelShared.tsx` imports the shared `Table` helper — only three files mention Table at all. `frontend/src/components/IcrScanner.tsx` is already 2,454 lines, `backend/src/routes/evaluation.ts` about 1,090 and `backend/src/routes/students.ts` about 1,491. A component library would reduce duplication, improve consistency, and make these files smaller.
- **How:**
 - Create `frontend/src/components/ui/` directory
 - Extract common patterns (Badge, Table, FilterDropdown, etc.)
 - Add prop types and documentation
 - Set up Storybook for component showcase
 - Gradually refactor the largest panels and routes to use library components

### **Idea 4: Curriculum Version Control & Migration System**
- **What:** Implement a versioned curriculum schema with migration scripts for level framework changes
- **Why:** `docs/curriculum.md` states "levels can't be freely renumbered" because `questionBankId()` bakes level numbers into stored IDs. The curriculum is expected to change as pedagogy is refined. Need a system to handle these changes without orphaning data. (A `curriculumVersion` field already exists in `backend/src/curriculum.types.ts`; what is missing are migration scripts and ID aliasing.)
- **How:**
  - Create migration scripts in `backend/scripts/migrations/curriculum/`
  - Implement ID aliasing (internal immutable ID + display level number)
  - Add rollback capability for failed migrations

### **Idea 5: Extend the Existing Activity Log with Sign-in Attempts and IP Addresses**
- **What:** Extend the existing activity log (`dbStore.addLog`) to record sign-in attempts and IP addresses alongside the role changes and admin actions it already captures.
- **Why:** An activity log exists, but it does not currently capture sign-in attempts or the requester's IP address. Without those, tracing unauthorized access or a data breach is incomplete.
- **How:**
  - In `backend/src/routes/auth.ts`, call `dbStore.addLog` on every login attempt (success and failure) with the IP from `req.ip`
  - Add `ip` and `success` fields to the existing `LogEntry` interface in `backend/src/operations.types.ts` (line 66)
  - Build admin UI to filter and view audit logs
  - Set up alerts for suspicious patterns (multiple failed logins from one IP, mass data exports)

---

## 6. Your Contribution

PR #943 (the original fix for #706) was closed by the merge-conflict rule on Dec 17. The fix was redone as PR #1008 (`fix/706-max-level-v2`), which has merged. #755 merged as PR #1009 (`fix/755-request-limit-scoping`) and #759 merged as PR #1010 (`fix/759-ci-test-discovery`).

---

### **A. MERGED CONTRIBUTION**

### **Issue #706: Replace the Hardcoded 59 Level Cap with LEVEL_COUNT**

**Type:** Backend Refactoring / Bug Fix 
**Status:** PR #1008 merged Dec 31 (commit `1cb6de6e`). Issue #706 is still open — the outstanding work is the worksheet templates above level 59. 
**Branch:** `fix/706-max-level-v2` 
**PR Link:** https://github.com/vicharanashala/fln/pull/1008

**Problem:**
Student progression was capped at level 59 across the backend, despite the curriculum expanding to 109 levels. This caused students in Class 2+ (levels 61-109) who scored perfectly on diagnostics to be incorrectly placed at level 59 instead of advancing properly.

The root cause was that when the curriculum originally had 59 levels, developers wrote `Math.min(59, calculatedLevel)` throughout the backend. The curriculum later expanded to 109 levels, but the hardcoded 59 caps remained in student progression logic.

**Impact:**
- Class 2 students (levels 61-77): Capped at 59 ❌
- Class 3 students (levels 78-91): Capped at 59 ❌
- Class 4 students (levels 92-109): Capped at 59 ❌
- Affected ~46% of the curriculum levels (levels 60–109 are 50 of 109)

**Solution Implemented:**
Replaced the ten hardcoded `Math.min(59, ...)` caps so the cap follows the level boundary instead of a number left over from when the curriculum had 59 levels. The first version of the PR used a new `MAX_LEVEL` constant; the review asked to use an existing one, and #1008 merged with `LEVEL_COUNT`. `PRINTABLE_LEVEL_CAP` (from `backend/src/config/printableLevels.ts`) came in the follow-up #1014, as described below.

One hardcoded 59 remains as a level cap: `backend/src/services/levelProgression.ts` line 20, `cap = 59` in `skipPassedLevels`. `scripts/ci/check-levels.ts` fails new code that uses a retired count (59, 93) as a cap or loop bound.

**Technical Details:**

1. **Imports:** `PRINTABLE_LEVEL_CAP` in the files that did not already have it.

2. **Replaced ten hardcoded caps** (current `main` line numbers):
 - `backend/src/routes/students.ts` lines 948, 996, 1077, 1168, 1299 (5)
 - `backend/src/routes/evaluation.ts` lines 736, 1034, 1079 (3)
 - `backend/src/gemini.ts` line 504 (1)
 - `backend/src/gradeLevelCalculator.ts` line 63 (1)

3. **What actually landed:** The scattered hardcoded `59` is gone, replaced by one named constant (`PRINTABLE_LEVEL_CAP`) with a comment explaining why it is 59 and a pointer to #706. A maintainer follow-up (`175aafef`) applied the same constant to every remaining placement site in `students.ts`, `evaluation.ts`, `gemini.ts`, and `gradeLevelCalculator.ts` minutes after the merge. The net result is: visible progression stays at 59 until the worksheet templates above 59 exist; the print path now fails with an explicit "levels 1 to 59 only" error rather than a 500; `backend/tests/max-level-progression.test.ts` covers the all-correct case. What `#706` still needs — which the maintainers confirmed — is the worksheet templates themselves (Idea 1).

---

### **B. SHIPPED CONTRIBUTIONS**

### **Issue #755: Implement Tiered Request Body Size Limits to Prevent DoS**

**Status:** ✅ Merged as PR #1009 (`fix/755-request-limit-scoping`).

**Problem:**
All API routes accepted 100 MB request bodies, including unauthenticated endpoints like `/api/auth/login`. This created a Denial of Service (DoS) vulnerability.

**Before (backend/src/index.ts, lines 185-186):**
```typescript
app.use(express.json({ limit: '100mb' })); // 100 MB for ALL routes!
app.use(express.urlencoded({ limit: '100mb', extended: true }));
```

**What #1009 shipped:**
A per-path body-size middleware (`backend/src/bodyLimits.ts`) that maps seven routes to their minimum required limit and falls back to 1 MB for everything else:

```typescript
export const BODY_LIMIT_MAP: Record<string, string> = {
 '/api/icr/check-quality': '100mb',
 '/api/icr/evaluate-cloud': '100mb',
 '/api/icr/evaluate-bulk': '100mb',
 '/api/students/bulk-import': '100mb',
 '/api/question-templates/import': '100mb',
 '/api/scan-tests': '25mb',      // route enforces MAX_BODY_BYTES (~24.1 MiB)
 '/api/diagnostic-papers': '3mb', // route allows 2,000,000 bytes
};
```

All other routes (including unauthenticated ones like `/api/auth/login`) are capped at 1 MB.

**#1012 follow-up:** The `/api/diagnostic-papers` 3 MB limit and the increase of `/api/scan-tests` from 24 MB to 25 MB were shipped in the follow-up PR #1012, not #1009.

**Impact:**

| Scenario | Before | After |
|----------|--------|-------|
| 5 MB to /api/auth/login | Accepted (DoS risk) ❌ | Rejected with 413 ✅ |
| 100 MB to /api/icr/evaluate-bulk | Accepted ✅ | Accepted ✅ |
| Small requests to any route | Works ✅ | Works ✅ |

---

### **Issue #759: Make the PR Checks Run Every Test File**

**Status:** ✅ Merged as PR #1010 (`fix/759-ci-test-discovery`).

**Problem:**
`scripts/ci/pr-checks.sh` looped over `test:*` scripts in `backend/package.json`, so any test file with no `test:*` entry was never run by CI. Five files were in that state (listed in Gap 3). One of them, `backend/tests/paper-generator.test.ts`, guards the 4-question PDF cap from #631.

**What #1010 shipped:**
A separate `scripts/ci/test-discovery.sh` script discovers all `*.test.ts`, `*.test.cjs`, and `*.check.ts` files under `backend/tests/` and `backend/src/` automatically. `run_backend_tests()` in `pr-checks.sh` calls it and has a gate that fails the job if discovery returns nothing (so no test runs and the check still reports success):

```bash
found=$(bash "$ROOT/scripts/ci/test-discovery.sh") || { echo "FAILED: test discovery"; return 1; }
[ -n "$found" ] || { echo "FAILED: test discovery found no files"; return 1; }
```

**Exclusions in `test-discovery.sh`:**
- `balvatika-worksheet-routes.test.ts` — needs esbuild + bcrypt native stub; run via the explicit `test:assessment-mode-routes` script
- `students-search-index.test.ts` — needs Atlas `*_ci` search indexes; run via `test:search-index` which skips without `MONGODB_URI`
- `repo-health.test.cjs` — checks changelog staleness (always fails outside release cycles) and reads `Research/fln_L_to_S_crosswalk.json` (old path; file has moved)
- `diagnostic-results-entry.test.ts` — needs esbuild + node bundle; covered by `npm test`
- `aadhaar-*` — esbuild step required (no such files exist on main today, kept as a guard)
- `manual-e2e-totp.cjs` — manual TOTP workflow, not a CI test
- `backend/src/__checks__/` — assert+process.exit scripts; the three safe ones are listed explicitly in `pr-checks.sh`

`.cjs` files are run with `npx tsx` (not `node`) because some of them `require()` TypeScript sources that Node 20 cannot load directly. For example, `roster-filters-persistence.test.cjs` requires `frontend/src/hooks/useRosterFilters.ts`; Node 20 cannot load a `.ts` file, so it failed loudly before the fix.

The four files from Gap 3 that pass (paper-generator, user-scoping, teacher-roster-pagination, scanQuality) are now covered by discovery. Only `repo-health.test.cjs` remains excluded, deliberately, with the reason written in the script. The `test:*` scripts remain for running individual tests by hand.

**#1012 follow-up:** The discovery gate that fails when no test files are found, and running `.cjs` files with `tsx` instead of `node`, were shipped in the follow-up PR #1012, not #1010.

**Impact:**

| Scenario | Before | After |
|----------|--------|-------|
| Test file with no `test:*` script | Never run by CI ❌ | Run by CI ✅ |
| New test file added in a PR | Needs a `package.json` edit, conflicting with every other PR that adds one ❌ | Nothing to edit ✅ |
| Discovery script fails or finds nothing | Silently passes ❌ | Job fails ✅ |
| `paper-generator.test.ts` (4-question PDF cap, #631) | Not run ❌ | Run ✅ |
