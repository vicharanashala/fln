# Onboarding Document — Rakshana Devi

**GitHub:** rakshanadevimurali  
**Repository:** https://github.com/vicharanashala/fln  
**Fork:** https://github.com/rakshanadevimurali/fln
---

Closes #706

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
- **Block, District, State, National Officials:** Track data rolled up through a 7-role hierarchy
- **Superadmins:** System-wide administration and configuration

**Main Entities:**
- **Student Profiles:** Track current FLN level (1-109), assessment history, progress over time, certification status
- **Question Templates:** Stored questions mapped to specific levels with assessment modes (written/observed/both)
- **Worksheets:** Auto-generated, personalized question papers based on student's current level
- **Assessments:** Results from completed worksheets, evaluated automatically via AI
- **Certifications:** Issued when students clear the FLN benchmark for their grade

**Data Flow:**
1. Teacher generates a question paper (standard for new classes, personalized for profiled students)
2. Paper is printed and distributed
3. Students complete the assessment on paper
4. Teacher scans completed sheets via phone/scanner
5. System auto-evaluates using AI (Gemini) and updates student profile
6. Result: Pass → certificate issued, student advances; Fail → FLN level diagnosis + scheduled re-assessment at appropriate level
7. Cycle repeats with increasingly personalized worksheets until student clears grade-level qualifier

The system is built as a monorepo with frontend (React), backend (Node/Express), and AI services (Python evaluation pipeline), all centered around the 109-level curriculum framework where each level maps to specific skills and subskills.

---

## 3. Current State of the Repository — What Has Been Done So Far

### Tech Stack
- **Frontend:** React 19 + Vite + Tailwind CSS (port 5173)
- **Backend:** Node.js + Express + TypeScript, native MongoDB driver (not Mongoose), JSON file fallback for local dev (port 3000)
- **AI Services:** Python evaluation/OCR pipeline using Google Gemini
- **Database:** MongoDB (with JSON fallback for development)
- **Authentication:** JWT-based with bcrypt password hashing, role-based access control

### Implemented Features

**Authentication & Authorization:**
- JWT token-based authentication (`backend/src/auth.ts`)
- Role-based access control for 7 role types (superadmin, national, state, district, block, school, teacher/volunteer)
- Secure login with bcrypt password hashing

**Dashboard & UI:**
- Role-specific dashboards for all user types
- Teacher dashboard for class management, worksheet generation, analytics
- Multi-level admin dashboards (national, state, district, block, school)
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
- Gemini AI integration for automatic answer evaluation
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
- Hierarchical data rollup (school → block → district → state → national)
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

### **Gap 1: Hardcoded Level Cap (OPEN — Issue #706)**
- **Where:** `backend/src/routes/students.ts` (lines 948, 996, 1077, 1168, 1299), `backend/src/routes/evaluation.ts` (line 736), `backend/src/gemini.ts` (line 505), `backend/src/gradeLevelCalculator.ts` (line 62)
- **What:** Student progression was capped at level 59 using hardcoded `Math.min(59, calculatedLevel)` throughout the backend, despite the curriculum expanding to 109 levels
- **Why it matters:** Class 2+ students (levels 60-109) who scored perfectly on diagnostics were incorrectly placed at level 59 instead of advancing properly. This affected 60% of curriculum levels and prevented proper student progression tracking.
- **Status:** 📋 Open. PR #943 was closed on Dec 17 by the repository's 48-hour merge-conflict rule (not merged). Issue #706 remains open. The fix has been redone as PR #1008 (`fix/706-max-level-v2`), which is now in review.

### **Gap 2: DoS Vulnerability via Large Request Bodies (PLANNED — Issue #755)**
- **Where:** `backend/src/index.ts` (lines 185-186)
- **What:** ALL API routes accept 100 MB request bodies, including unauthenticated endpoints like `/api/auth/login`
- **Why it matters:** Attackers can send multiple large requests to exhaust server memory before authentication even runs, creating a Denial of Service vulnerability. Security risk for production deployment.
- **Status:** 📋 Planned for implementation

### **Gap 3: Test Files That CI Never Runs (PLANNED — Issue #759)**
- **Where:** `scripts/ci/pr-checks.sh`, `run_backend_tests()`. It runs the `test:*` scripts listed in `backend/package.json`, then `npm test`, so a test file with no script is never run by any pull request. Five files are in that state on `main` today:
  - `backend/tests/paper-generator.test.ts` (the regression test for the 4-question PDF cap, #631)
  - `backend/tests/user-scoping.test.ts`
  - `backend/tests/teacher-roster-pagination.test.cjs`
  - `backend/tests/repo-health.test.cjs`
  - `backend/src/scanQuality.test.ts`
- **What:** Since #759 was written, `svg-asset-catalog.test.ts` gained a script and `mfa-enrollment.test.ts` and `binary-roundtrip.test.ts` were deleted from the repo. `main` today has 67 test files and 73 `test:*` scripts. All five pass when run by hand.
- **Why it matters:** A test that CI does not run protects nothing. `paper-generator.test.ts` guards the 4-question PDF cap from #631, so a PR can break PDF generation and still show green. The rule that a test only runs once someone adds a `test:*` line to `backend/package.json` is also what makes two PRs adding such a line conflict in the same place.
- **Status:** 📋 Planned for implementation

---

## 5. Ideas for the Project

### **Idea 1: Worksheet Templates Above Level 59**
- **What:** `frontend/public/worksheets/levels_main.html` builds the worksheet PDFs from a `LEVELS` table that still covers levels 1-59 only, and its `requireLevel()` (around line 8540) throws `UnknownLevelError` for any id above the highest it knows. Extend that table above 59, or route the PDF request through the 59→93 crosswalk, so a student placed above 59 can actually get a worksheet.
- **Why:** Removing the 59 cap (Gap 1) is only half the fix. The reviewer tested PR #943 with a Class 2 student who scored 10/10 on a paper covering levels 61-70: the student was placed at 71, which is correct, and then printing the worksheet failed with `UnknownLevelError`. A failed print also leaves the student locked, so they cannot try again. The level fix is not usable for those students until the PDF can be built for them.
- **How:**
 - Agree the approach with a maintainer first. The comment in the file itself says ids above 59 need "the reviewed 59→93 crosswalk and a re-keyed LEVELS table (migration step 3)".
 - Option A: re-key `LEVELS` with the reviewed crosswalk so levels 60-109 have templates.
 - Option B: make `POST /api/worksheets/generate-level-pdf` fall back to the nearest level it can build and say which level it used, instead of returning 500.
 - Either way, add a test that generates a PDF for a level 70 and a level 109 student.

### **Idea 2: Automated End-to-End Browser Tests for Critical Paths**
- **What:** Implement automated end-to-end browser tests for core workflows (login → generate worksheet → evaluate → certify)
- **Why:** The backend does have a test suite: `backend/tests/` holds files and `backend/package.json` defines 73 `test:*` scripts, all of which `scripts/ci/pr-checks.sh` runs together with `npm test`. Main today has 67 test files total across `backend/tests/` and `backend/src/`. What none of it covers is the app running in a browser, so a flow can break between the frontend and the API and every check still passes. (`CONTRIBUTING.md` still says there are no automated tests and `CLAUDE.md` says there is no test suite beyond `backend/src/__checks__/`; both lines are out of date, and they are where the earlier wording of this idea came from.)
- **How:**
 - Use Playwright or Cypress for E2E tests
 - Test each role's critical path
 - Add to PR gate checks (`scripts/ci/pr-checks.sh`)
 - Mock Gemini AI calls for deterministic results

### **Idea 3: Component Library Extraction**
- **What:** Extract reusable UI components (badges, tables, filters, dropdowns) into a shared component library with Storybook documentation
- **Why:** The same UI patterns are written again in each panel, which is why the largest files keep growing: 8 of the 32 panels in `frontend/src/components/panels/` render their own `<table>` and 12 their own `<select>`. `frontend/src/components/IcrScanner.tsx` is already about 2,450 lines, `backend/src/routes/evaluation.ts` about 1,560 and `backend/src/routes/students.ts` about 1,470. A component library would reduce duplication, improve consistency, and make these files smaller.
- **How:**
 - Create `frontend/src/components/ui/` directory
 - Extract common patterns (Badge, Table, FilterDropdown, etc.)
 - Add prop types and documentation
 - Set up Storybook for component showcase
 - Gradually refactor the largest panels and routes to use library components

### **Idea 4: Curriculum Version Control & Migration System**
- **What:** Implement a versioned curriculum schema with migration scripts for level framework changes
- **Why:** README states "levels can't be freely renumbered" because `questionBankId()` bakes level numbers into stored IDs. The curriculum is expected to change as pedagogy is refined. Need a system to handle these changes without orphaning data.
- **How:**
  - Add `curriculumVersion` field to database collections
  - Create migration scripts in `backend/scripts/migrations/curriculum/`
  - Implement ID aliasing (internal immutable ID + display level number)
  - Add rollback capability for failed migrations

### **Idea 5: Detailed Audit Logging for Security-Critical Operations**
- **What:** Log all authentication attempts, role changes, and admin actions with timestamps, IP addresses, and user IDs
- **Why:** Currently no audit trail for security investigations. If there's unauthorized access or data breach, no way to trace what happened. Critical for compliance and security.
- **How:**
  - Create audit log collection in MongoDB
  - Add middleware to capture security-relevant events
  - Log format: timestamp, userId, action, resource, IP, success/failure
  - Build admin UI to view audit logs
  - Set up alerts for suspicious patterns (multiple failed logins, mass data exports)

---

## 6. Your Contribution

PR #943 (the original fix for #706) was closed by the merge-conflict rule on Dec 17; a fresh fix has been raised as PR #1008 (`fix/706-max-level-v2`). The two proposed next are #755 and #759.

---

### **A. CONTRIBUTION IN REVIEW**

### **Issue #706: Replace the Hardcoded 59 Level Cap with LEVEL_COUNT**

**Type:** Backend Refactoring / Bug Fix 
**Status:** 📋 Open — PR #943 was closed Dec 17 by the 48-hour merge-conflict rule; fresh fix is PR #1008 
**Branch:** `fix/706-max-level-v2` 
**PR Link:** https://github.com/vicharanashala/fln/pull/1008

**Problem:**
Student progression was capped at level 59 across the backend, despite the curriculum expanding to 109 levels. This caused students in Class 2+ (levels 60-109) who scored perfectly on diagnostics to be incorrectly placed at level 59 instead of advancing properly.

The root cause was that when the curriculum originally had 59 levels, developers wrote `Math.min(59, calculatedLevel)` throughout the backend. The curriculum later expanded to 109 levels, but the hardcoded 59 caps remained in student progression logic.

**Impact:**
- Class 2 students (levels 61-77): Capped at 59 ❌
- Class 3 students (levels 78-91): Capped at 59 ❌
- Class 4 students (levels 92-109): Capped at 59 ❌
- Affected ~60% of the curriculum levels

**Solution Implemented:**
Replaced the ten hardcoded `Math.min(59, ...)` caps so the cap follows the curriculum instead of a number left over from when it had 59 levels. The constant to use is `LEVEL_COUNT`, which already exists: it is exported from `backend/src/config/skillLevelMap.ts` (line 61, read from the `skillLevelMap.json` snapshot) and `backend/src/gemini.ts` already imports it. The first version of the PR added a second constant (`MAX_LEVEL` in `curriculumMap.ts`); the review on #943 asked for the existing one instead, and the branch is being updated to use `LEVEL_COUNT`.

No new constant is needed. `scripts/ci/check-levels.ts` fails new code that uses a retired count (59, 93) as a cap or loop bound, and `docs/PR_REVIEW_RULES.md` section 2 asks for `LEVEL_COUNT` (backend) or `MAX_FLN_LEVEL` (frontend).

**Technical Details:**

1. **Imports:** `LEVEL_COUNT` in the three files that did not already have it (`students.ts`, `evaluation.ts`, `gradeLevelCalculator.ts`); `gemini.ts` already imported it.

2. **Replaced eight hardcoded caps** (current `main` line numbers):
 - `backend/src/routes/students.ts` lines 948, 996, 1077, 1168, 1299 (5)
 - `backend/src/routes/evaluation.ts` line 736 (1)
 - `backend/src/gemini.ts` line 505 (1)
 - `backend/src/gradeLevelCalculator.ts` line 62 (1)

 **Not changed — scan-path diagnostic reset (`evaluation.ts` lines 1035–1080):** this code path sets `recommendedLevel` using `(classNumber − 1) × 10 + Math.ceil(percentage / 10)`, which cannot exceed ~40 for any class (Class 4 at 100% = 40). The `Math.min(59, …)` there never fires, so swapping the constant changes nothing for that path.

3. **Testing:** the reviewer's check on #943, through the real `/diagnostic/submit` route, confirms the fix: a Class 2 student scoring 10/10 on a paper covering levels 61-70 is placed at 71 (`main` gives 59), and a level 109 student stays at 109. A test under `backend/tests/` for the all-correct case is the remaining ask on PR #1008.

**Open item:** a student placed above 59 can now be given a level but cannot yet be printed a worksheet (Idea 1). The missing templates above 59 and the print lock are older problems, but this change sends those students into them, so the reviewer asked for the result to be posted on #706 and agreed with the maintainers.

---

### **B. PROPOSED CONTRIBUTIONS**

### **Issue #755: Implement Tiered Request Body Size Limits to Prevent DoS**

**Problem Identified:**
Currently, ALL API routes accept 100 MB request bodies, including unauthenticated endpoints like `/api/auth/login`. This creates a Denial of Service (DoS) vulnerability where attackers can send multiple large requests to exhaust server memory before authentication even runs.

**Current Code:**
```typescript
// backend/src/index.ts, lines 185-186
app.use(express.json({ limit: '100mb' })); // 100 MB for ALL routes!
app.use(express.urlencoded({ limit: '100mb', extended: true }));
```

**Proposed Solution:**
Implement tiered body size limits where only the five routes that receive a scan or a bulk file accept large bodies, while all other routes (especially unauthenticated ones) are limited to 1 MB.

**Implementation Plan:**

1. **Name the large-body routes:**
 - `POST /api/icr/check-quality` (`backend/src/routes/evaluation.ts` line 101)
 - `POST /api/icr/evaluate-cloud` (`backend/src/routes/evaluation.ts` line 127)
 - `POST /api/icr/evaluate-bulk` (`backend/src/routes/evaluation.ts` line 325)
 - `POST /api/students/bulk-import` (`backend/src/routes/students.ts` line 426)
 - `POST /api/question-templates/import` (`backend/src/routes/questionTemplates.ts` line 591)

2. **Apply tiered limits in `backend/src/index.ts`, replacing lines 185-186:**
 ```typescript
 // Large bodies only where a scan or a bulk file is uploaded
 const LARGE_BODY_PATHS = [
 '/api/icr/check-quality', // Scan quality check
 '/api/icr/evaluate-cloud', // Cloud evaluation
 '/api/icr/evaluate-bulk', // Bulk scan evaluation
 '/api/students/bulk-import', // Student CSV import
 '/api/question-templates/import' // Template bulk import
 ];
 app.use(LARGE_BODY_PATHS, express.json({ limit: '100mb' }));
 app.use(express.json({ limit: '1mb' }));
 app.use(express.urlencoded({ limit: '1mb', extended: true }));
 ```
 `express.json` skips a request that has already been parsed, so the 1 MB line only applies to the other routes.

3. **Check the frontend before merging:** search for `apiFetch` calls that send `dataUrl` or `base64`, and add any route they hit to `LARGE_BODY_PATHS`.

**Files to Change:** 
- `backend/src/index.ts` (1 file, ~10 lines modified)

**Testing Strategy:**
1. Test large body rejection on unauthenticated routes. The body has to come from a file: a 5 MB body cannot be passed as a shell argument, the OS argument limit is far below that.
 ```bash
 python3 -c 'print("x" * 5000000)' > /tmp/big-login.json
 curl -X POST http://localhost:3000/api/auth/login \
 -H "Content-Type: application/json" \
 -d @/tmp/big-login.json
 # Expected: HTTP 413 Payload Too Large
 ```

2. Test large body acceptance for allowed routes:
 ```bash
 curl -X POST http://localhost:3000/api/icr/evaluate-bulk \
 -H "Authorization: Bearer <token>" \
 -H "Content-Type: application/json" \
 -d @large-file.json
 # Expected: HTTP 200 or appropriate auth error
 ```

3. Test normal requests still work (< 1 MB on any route)

**Expected Impact:**

| Scenario | Before | After |
|----------|--------|-------|
| 5 MB to /api/auth/login | Accepted (DoS risk) ❌ | Rejected with 413 ✅ |
| 100 MB to /api/icr/evaluate-bulk | Accepted ✅ | Accepted ✅ |
| Small requests to any route | Works ✅ | Works ✅ |

**Security Benefit:** Prevents DoS attacks via oversized payloads on unauthenticated endpoints, reducing server resource exhaustion risk.

---

### **Issue #759: Make the PR Checks Run Every Test File**

**Problem Identified:**
`scripts/ci/pr-checks.sh` runs the backend tests by looping over the `test:*` scripts in `backend/package.json` and then running `npm test`. A test file with no script is therefore never run by any pull request. Eight files are in that state on `main` today (listed in Gap 3), and the issue reports that all of them pass when run by hand. One of them, `backend/tests/paper-generator.test.ts`, is the regression test for the 4-question PDF cap (#631), so a change can break PDF generation and the PR still shows green.

**Current Code:**
```bash
# scripts/ci/pr-checks.sh, run_backend_tests() at line 90
for t in $(node -e 'const s=require("./backend/package.json").scripts;console.log(Object.keys(s).filter(k=>k.startsWith("test:")).join(" "))'); do
 printf -- '--- backend %s\n' "$t"
 npm run "$t" --workspace @fln/backend --silent || { echo "FAILED: $t"; rc=1; }
done
```

**Proposed Solution:**
Have the script find the test files itself, so a new test file is run automatically and no `package.json` edit is needed. That also removes the `test:*` line as the place where two PRs conflict.

**Implementation Plan:**

1. **Replace the `test:*` loop with a loop over the files** (inside `run_backend_tests()`):
 ```bash
 for f in $(find backend/tests backend/src -name '*.test.ts' -o -name '*.test.cjs' -o -name '*.check.ts' | grep -v node_modules | grep -v 'tests/dist' | grep -v aadhaar- | grep -v manual-e2e | grep -v students-search-index | sort); do
 printf -- '--- backend %s\n' "$f"
 case "$f" in
 *.cjs) node "$f" || { echo "FAILED: $f"; rc=1; } ;;
 *) npx tsx --test "$f" || { echo "FAILED: $f"; rc=1; } ;;
 esac
 done
 ```

2. **Keep the three exclusions, with the reason:**
 - `backend/tests/aadhaar-*.test.ts` need an esbuild bundle step first; `npm test`, which still runs after the loop, already covers them.
 - `backend/tests/manual-e2e-totp.cjs` is a manual script, not a test.
 - `backend/tests/students-search-index.test.ts` needs the Atlas `*_ci` indexes and fails against a plain local MongoDB, so it stays as the explicit `test:search-index` script.

3. **Keep the existing `test:*` scripts** for running one test by hand, but stop requiring a new `package.json` line before CI sees a test.

**Files to Change:**
- `scripts/ci/pr-checks.sh` (`run_backend_tests()`, ~20 lines modified)

**Testing Strategy:**
1. Run `bash scripts/ci/pr-checks.sh` locally: the eight files listed in Gap 3 appear in the output and pass, and so do the `backend/src/__checks__/*.check.ts` files the loop now picks up.
2. Add a new `*.test.ts` file without touching `backend/package.json`, push, and confirm the PR checks run it.
3. Break one assertion in a test that already runs and confirm the check fails, so the loop is really gating.

**Expected Impact:**

| Scenario | Before | After |
|----------|--------|-------|
| Test file with no `test:*` script | Never run by CI ❌ | Run by CI ✅ |
| New test file added in a PR | Needs a `package.json` edit, and every such PR conflicts on the same line ❌ | Nothing to edit ✅ |
| `paper-generator.test.ts` (4-question PDF cap, #631) | Not run ❌ | Run ✅ |

**Benefit:** Tests that exist actually protect `main`, and adding a test stops being a merge-conflict hotspot.
