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
- Aadhaar tokenization vault for student data privacy (`backend/src/modules/vault/`)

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
- Aadhaar tokenization with in-process vault
- Secure token storage and validation

**Code Quality:**
- TypeScript throughout backend and frontend
- ESLint configuration with suppressions
- PR gate checks (`scripts/ci/pr-checks.sh`)
- Type checking via `tsc --noEmit`

---

## 4. Gaps Observed in the Code

### **Gap 1: Hardcoded Level Cap (RESOLVED — Issue #706)**
- **Where:** `backend/src/routes/students.ts` (lines 990, 1035, 1116, 1207, 1338), `backend/src/routes/evaluation.ts` (lines 1206, 1505, 1550), `backend/src/gemini.ts` (line 505), `backend/src/gradeLevelCalculator.ts` (line 62)
- **What:** Student progression was capped at level 59 using hardcoded `Math.min(59, calculatedLevel)` throughout the backend, despite the curriculum expanding to 109 levels
- **Why it matters:** Class 2+ students (levels 60-109) who scored perfectly on diagnostics were incorrectly placed at level 59 instead of advancing properly. This affected 60% of curriculum levels and prevented proper student progression tracking.
- **Status:** ✅ Fixed in PR submitted 2026-11-28 by introducing dynamic `MAX_LEVEL` constant

### **Gap 2: DoS Vulnerability via Large Request Bodies (PLANNED — Issue #755)**
- **Where:** `backend/src/index.ts` (line ~214)
- **What:** ALL API routes accept 100 MB request bodies, including unauthenticated endpoints like `/api/auth/login`
- **Why it matters:** Attackers can send multiple large requests to exhaust server memory before authentication even runs, creating a Denial of Service vulnerability. Security risk for production deployment.
- **Status:** 📋 Planned for implementation

### **Gap 3: Assessment Mode Not Visible in UI (PLANNED — Issue #703)**
- **Where:** `frontend/src/components/panels/QuestionTemplatePanel.tsx` (table rendering, lines ~845-866)
- **What:** The question templates table shows Level, Name, Skills, Tags, Created by, and Actions, but does NOT show the assessment mode (written/observed/both)
- **Why it matters:** Teachers must click "Edit" on every question to see if it's written or observed. This is critical because observed questions don't print on worksheets (#616). Without visibility, teachers cannot filter or identify question types at a glance.
- **Status:** 📋 Planned for implementation
---

## 5. Ideas for the Project

### **Idea 1: Implement Rate Limiting Middleware**
- **What:** Add express-rate-limit middleware to prevent brute-force attacks on authentication endpoints
- **Why:** Complements the tiered body size limits (Issue #755). Even with smaller payload limits, attackers can still send many small authentication requests. Rate limiting adds another layer of DoS protection.
- **How:** 
  - Install `express-rate-limit` package
  - Configure different limits for different route types (strict for auth, relaxed for authenticated routes)
  - Add Redis support for distributed rate limiting in production

### **Idea 2: Automated Integration Testing for Critical Paths**
- **What:** Implement automated end-to-end tests for core workflows (login → generate worksheet → evaluate → certify)
- **Why:** Currently only have `tsc --noEmit` type checking and manual verification. No automated test suite catches regressions in critical user flows. The system is complex enough that manual testing doesn't scale.
- **How:**
  - Use Playwright or Cypress for E2E tests
  - Test each role's critical path
  - Add to PR gate checks (`scripts/ci/pr-checks.sh`)
  - Mock Gemini AI calls for deterministic results

### **Idea 3: Component Library Extraction**
- **What:** Extract reusable UI components (badges, tables, filters, dropdowns) into a shared component library with Storybook documentation
- **Why:** God files (#4 in Gaps) are partly caused by duplication of common UI patterns. A component library would reduce duplication, improve consistency, and make the god files smaller. Would also help with the assessment mode badge work (Issue #703).
- **How:**
  - Create `frontend/src/components/ui/` directory
  - Extract common patterns (Badge, Table, FilterDropdown, etc.)
  - Add prop types and documentation
  - Set up Storybook for component showcase
  - Gradually refactor god files to use library components

### **Idea 4: Curriculum Version Control & Migration System**
- **What:** Implement a versioned curriculum schema with migration scripts for level framework changes
- **Why:** README states "levels can't be freely renumbered" because `questionBankId()` bakes level numbers into stored IDs. The curriculum is expected to change as pedagogy is refined. Need a system to handle these changes without orphaning data.
- **How:**
  - Add `curriculumVersion` field to database collections
  - Create migration scripts in `backend/scripts/migrations/curriculum/`
  - Implement ID aliasing (internal immutable ID + display level number)
  - Add rollback capability for failed migrations

### **Idea 5: Detailed Audit Logging for Security-Critical Operations**
- **What:** Log all authentication attempts, role changes, Aadhaar detokenization requests, and admin actions with timestamps, IP addresses, and user IDs
- **Why:** Currently no audit trail for security investigations. If there's unauthorized access or data breach, no way to trace what happened. Critical for compliance and security.
- **How:**
  - Create audit log collection in MongoDB
  - Add middleware to capture security-relevant events
  - Log format: timestamp, userId, action, resource, IP, success/failure
  - Build admin UI to view audit logs
  - Set up alerts for suspicious patterns (multiple failed logins, mass data exports)

---

## 6. Your Contribution

---

### **A. COMPLETED CONTRIBUTION**

### **Issue #706: Replace Hardcoded 59 Level Cap with MAX_LEVEL Constant**

**Type:** Backend Refactoring / Bug Fix  
**Status:** ✅ Pull Request Already Submitted (2026-11-28)  
**Branch:** `fix/max-level-constant`  
**PR Link:** https://github.com/vicharanashala/fln/pull/943

**Problem:**
Student progression was capped at level 59 across the backend, despite the curriculum expanding to 109 levels. This caused students in Class 2+ (levels 60-109) who scored perfectly on diagnostics to be incorrectly placed at level 59 instead of advancing properly.

The root cause was that when the curriculum originally had 59 levels, developers wrote `Math.min(59, calculatedLevel)` throughout the backend. The curriculum later expanded to 109 levels, but the hardcoded 59 caps remained in student progression logic.

**Impact:**
- Class 2 students (levels 61-77): Capped at 59 ❌
- Class 3 students (levels 78-91): Capped at 59 ❌
- Class 4 students (levels 92-109): Capped at 59 ❌
- Affected ~60% of the curriculum levels

**Solution Implemented:**
Created a dynamic `MAX_LEVEL` constant that automatically calculates the maximum level from the curriculum mapping, then replaced all 10 hardcoded instances of `Math.min(59, ...)` with `Math.min(MAX_LEVEL, ...)`.

**Technical Details:**

1. **Added MAX_LEVEL constant** in `backend/src/config/curriculumMap.ts`:
   ```typescript
   export const MAX_LEVEL = Math.max(...Object.keys(CURRICULUM_MAPPING).map(Number));
   ```
   - Automatically calculated from curriculum data
   - Evaluates to 109
   - Future-proof: updates automatically when curriculum expands

2. **Replaced hardcoded caps in 5 files:**
   - `backend/src/routes/students.ts` (5 instances)
   - `backend/src/routes/evaluation.ts` (3 instances)
   - `backend/src/gemini.ts` (1 instance)
   - `backend/src/gradeLevelCalculator.ts` (1 instance)

3. **Testing:**
   - Created `backend/src/test-max-level.js` test script
   - Verified MAX_LEVEL calculation (109)
   - Tested bug scenario (Class 2 max level 77 → before: 59, after: 78)
   - Verified all classes can progress correctly (Class 1-4)
   - Used grep to confirm no hardcoded 59 caps remain

---

### **B. PROPOSED CONTRIBUTIONS**

### **Issue #755: Implement Tiered Request Body Size Limits to Prevent DoS**

**Problem Identified:**
Currently, ALL API routes accept 100 MB request bodies, including unauthenticated endpoints like `/api/auth/login`. This creates a Denial of Service (DoS) vulnerability where attackers can send multiple large requests to exhaust server memory before authentication even runs.

**Current Code:**
```typescript
// backend/src/index.ts, line ~214
app.use(express.json({ limit: '100mb' }));  // 100 MB for ALL routes!
app.use(express.urlencoded({ extended: true }));
```

**Proposed Solution:**
Implement tiered body size limits where only specific file upload routes accept large bodies, while all other routes (especially unauthenticated ones) are limited to 1 MB.

**Implementation Plan:**

1. **Define large-body routes** (line ~214 in `backend/src/index.ts`):
   ```typescript
   // Large bodies only where a scan or bulk file is uploaded
   const LARGE_BODY_PATHS = [
     '/api/icr/check-quality',      // Scan quality check
     '/api/icr/evaluate-cloud',     // Cloud evaluation
     '/api/icr/evaluate-bulk',      // Bulk scan evaluation
     '/api/students/bulk-import'    // Student CSV import
   ];
   ```

2. **Apply tiered limits**:
   ```typescript
   app.use(LARGE_BODY_PATHS, express.json({ limit: '100mb' }));
   app.use(express.json({ limit: '1mb' }));
   app.use(express.urlencoded({ limit: '1mb', extended: true }));
   ```

**Files to Change:** 
- `backend/src/index.ts` (1 file, ~10 lines modified)

**Testing Strategy:**
1. Test large body rejection on unauthenticated routes:
   ```bash
   curl -X POST http://localhost:3000/api/auth/login \
     -H "Content-Type: application/json" \
     -d "$(python -c 'print("x" * 5000000)')"
   # Expected: HTTP 413 Payload Too Large
   ```

2. Test large body acceptance for allowed routes:
   ```bash
   curl -X POST http://localhost:3000/api/icr/evaluate-bulk \
     -H "Authorization: Bearer <token>" \
     -H "Content-Type: application/json" \
     -d "@large-file.json"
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

### **Issue #703: Show Assessment Mode Column in Question Templates Table**

**Problem Identified:**
The "Existing questions" table in QuestionTemplatePanel shows Level, Name, Skills, Tags, Created by, and Actions, but does NOT show the assessment mode (written/observed/both). Teachers must click "Edit" on every question to see if it's written or observed. This is critical because observed questions don't print on worksheets (#616), so teachers need to know the mode at a glance.

**Current Code:**
```tsx
// frontend/src/components/panels/QuestionTemplatePanel.tsx, line ~845
<thead>
  <tr>
    <th>Level</th>
    <th>Name</th>
    <th>What it asks for</th>
    <th>Skills</th>
    <th>Tags</th>
    <th>Created by</th>
    <th>Actions</th>
  </tr>
</thead>
```

**Proposed Solution:**
Add a "Mode" column with color-coded badges (grey for written, amber for observed, blue for both) and a filter dropdown to allow teachers to quickly identify and filter questions by assessment mode.

**Implementation Plan:**

1. **Add Mode column header** (line ~845):
   ```tsx
   <thead>
     <tr>
       <th>Level</th>
       <th>Name</th>
       <th>What it asks for</th>
       <th>Skills</th>
       <th className="py-2 pr-3 font-medium">Mode</th>  {/* NEW */}
       <th>Tags</th>
       <th>Created by</th>
       <th>Actions</th>
     </tr>
   </thead>
   ```

2. **Create badge rendering helper function**:
   ```tsx
   const renderModeBadge = (mode: 'written' | 'observed' | 'both') => {
     const badgeClasses = {
       written: 'bg-gray-100 text-gray-700',
       observed: 'bg-amber-100 text-amber-700',
       both: 'bg-blue-100 text-blue-700'
     };
     
     return (
       <span className={`px-2 py-1 rounded text-xs font-medium ${badgeClasses[mode]}`}>
         {mode}
       </span>
     );
   };
   ```

3. **Add mode cell in table body** (line ~866):
   ```tsx
   <td className="py-2 pr-3">
     {renderModeBadge(template.assessmentMode ?? 'written')}
   </td>
   ```

4. **Add mode filter state**:
   ```tsx
   const [modeFilter, setModeFilter] = useState<string>('all');
   ```

5. **Add mode filter dropdown**:
   ```tsx
   <select
     value={modeFilter}
     onChange={(e) => setModeFilter(e.target.value)}
     className="border rounded px-2 py-1"
   >
     <option value="all">All modes</option>
     <option value="written">written</option>
     <option value="observed">observed</option>
     <option value="both">both</option>
   </select>
   ```

6. **Update filter logic** (line ~810):
   ```tsx
   const visibleTemplates = templates.filter(t => {
     if (levelFilter !== 'all' && t.levelNumber !== parseInt(levelFilter)) return false;
     if (skillFilter !== 'all' && !t.skills?.includes(skillFilter)) return false;
     if (tagFilter !== 'all' && !t.tags?.includes(tagFilter)) return false;
     if (modeFilter !== 'all' && (t.assessmentMode ?? 'written') !== modeFilter) return false;
     return true;
   });
   ```

**Files to Change:**
- `frontend/src/components/panels/QuestionTemplatePanel.tsx` (1 file, ~40 lines added/modified)

**Testing Strategy:**
1. Start frontend: `npm run dev:frontend`
2. Login and navigate to Question Templates panel
3. Verify Mode column appears with colored badges:
   - Grey badges for "written" questions
   - Amber badges for "observed" questions
   - Blue badges for "both" mode questions
   - Legacy templates (no assessmentMode field) show "written"
4. Test mode filter dropdown:
   - Filter by "written" - only written questions appear
   - Filter by "observed" - only observed questions appear
   - Filter by "both" - only both-mode questions appear
   - Combine with level/skills/tags filters - all filters work together
5. Edit a question's mode and verify badge updates without page reload

**Expected Impact:**

| Feature | Before | After |
|---------|--------|-------|
| Mode visible in table | No ❌ | Yes ✅ |
| Color-coded badges | No | Yes (grey/amber/blue) ✅ |
| Filter by mode | No | Yes ✅ |
| Legacy template handling | N/A | Defaults to 'written' ✅ |

**User Benefit:** Teachers can now identify observed vs. written questions at a glance without clicking Edit on each one, and can filter the list by assessment mode. This is critical since observed questions don't print on worksheets.

