# FLN Contributor Onboarding

**Contributor:** Suhruth R Bharadwaj (@SRB4techbot)

**Date:** December 19, 2026

**Repository:** [vicharanashala/fln](https://github.com/vicharanashala/fln)

**Fork:** [SRB4techbot/fln](https://github.com/SRB4techbot/fln)

---

## 1. What is FLN?

FLN means Foundational Literacy and Numeracy. The broader goal is to help children build the basic skills they need to keep learning through primary school. In this repository, the software focuses on foundational **mathematics and numeracy**; literacy assessment is not implemented yet.

The platform helps teachers assess what students understand, identify concepts that need more practice, and follow progress over time. Its paper-based workflow connects question or worksheet generation with printing, scanning completed work, and evaluation. Students work on printed sheets rather than screens, and the project is built out stage by stage from Balvatika through Class 3.

## 2. What do you understand by FLN as a system?

FLN is a workflow for students, teachers, and education administrators. Students belong to a class, section, and school, and they do not log into the system themselves. Teachers manage their students and run assessments, while volunteers can help administer assessments across assigned schools. School, block, district, state, and superadmin roles have different levels of operational access and reporting scope.

At a high level, the workflow is:

1. A teacher prepares a diagnostic or worksheet for a class or student.
2. Students complete the paper assessment.
3. The completed work is scanned or entered for evaluation.
4. The backend stores the assessment result and updates the student's record.
5. Teachers use the result to understand progress and plan follow-up practice or assessment.
6. Administrators view data within their authorized scope.

Important entities include students, schools, classes, curriculum levels and concepts, question templates, worksheets, answer submissions, evaluation reports, and misconception clusters. A level appearing in the curriculum configuration does not by itself guarantee that generation, printing, scanning, and evaluation all work for that level end to end.

## 3. Current State of the Repository — What Has Been Done So Far

This is a focused review of the repository and the areas related to my onboarding issues, rather than a claim that I have inspected every file and historical branch.

- **Frontend:** React 19, Vite, and Tailwind CSS in `frontend/`, with role-based dashboards and panels.
- **Primary API:** Node.js, Express, and TypeScript in `backend/`. Route handlers are split under `backend/src/routes/`. It uses MongoDB when configured and supports a local JSON-file fallback for solo development.
- **Other services:** `ai-services/` contains the Python evaluation and OCR pipeline.
- **Authentication:** The primary backend uses signed JWTs and bcrypt-backed password checks (`backend/src/auth.ts`). API routes use the established auth helpers to enforce role and school scope.
- **Assessment workflow:** The repository includes student and school management, algorithmic worksheet generation (`backend/src/levelGenerator.ts`), PDF rendering, scanning/evaluation paths (`backend/src/routes/evaluation.ts`), and analytics.
- **Baseline verification (`npm run lint --workspaces --if-present`):** Both workspaces passed TypeScript checking (`tsc --noEmit`) with zero errors after running `npm install`.

  ```text
  > @fln/frontend@0.0.0 lint
  > tsc --noEmit

  > @fln/backend@0.0.0 lint
  > tsc --noEmit
  

## 4. Gaps Observed in the Code

### Gap 1: Answer-specification validators for accepted equivalent forms are not yet implemented

- **Where:** `backend/src/answerMatching.ts` (`normalizeAnswer` line 20, `answersMatch` line 48, `matchesChoiceLetter` line 94), `backend/src/answerMatching.test.ts`, and `backend/src/routes/evaluation.ts` (lines 1074–1081, where `questionResults` sets `isCorrect` using an inline `.trim().toLowerCase()` check and `matchesChoiceLetter`).
- **What:** Basic normalization and choice-letter matching helpers already exist in `backend/src/answerMatching.ts`. However, issue #369 requires more specific validators for the **answer specification**, including each question's accepted equivalent forms.
- **Why it matters:** Without answer-specification validation covering accepted equivalent forms, deterministic scoring in `POST /api/evaluation/submit` can miss valid equivalent responses or fail to reject malformed answer specs before scoring runs.
- **Status:** Open; targeted for my follow-up work on issue #369.

### Gap 2: `'not enough evidence'` is not represented as a top-level reporting status

- **Where:** `backend/src/misconceptionFingerprint.ts` (around line 1711, where the `insufficient-evidence` verdict exists), `backend/src/db.ts` (line 558, `export interface EvaluationReport`), and `backend/src/routes/evaluation.ts` (lines 1061–1089 in `POST /api/evaluation/submit` where `const report: EvaluationReport` is constructed, and lines 1302–1383 in `PATCH /api/evaluation/:reportId/override` where `recommendedLevel` is recomputed at line 1379).
- **What:** While an `insufficient-evidence` verdict already exists inside `backend/src/misconceptionFingerprint.ts` (around line 1711), that verdict is scoped to internal misconception-fingerprint detection. In `backend/src/routes/evaluation.ts`, both `POST /api/evaluation/submit` and `PATCH /api/evaluation/:reportId/override` always emit a numeric `score` and derived `recommendedLevel` / `recommendedSubLevel` with no top-level `'not enough evidence'` **report status** when valid or readable answers are below threshold.
- **Why it matters:** Forcing sparse evidence into a mastery or remediation level in evaluation reports can mislead teachers about what a child actually knows.
- **Status:** Open; targeted for my follow-up work on issue #384.

### Gap 3: No deterministic positive report template for parents and teachers

- **Where:** `backend/src/routes/evaluation.ts` (line 1068, where `report.narrative` is set directly from `evaluation.narrative` returned by `evaluateAIWorksheet(...)`, and line 1011 where `existingReport.narrative` is returned).
- **What:** There is no dedicated, deterministic template that converts verified concept evidence into a clear, encouraging, plain-language summary for parents and teachers. Currently, the report relies on the AI-generated `narrative` field returned by `evaluateAIWorksheet`.
- **Why it matters:** Raw scores and error tags are hard for families and non-technical stakeholders to act on. A deterministic template keeps feedback consistent, positive, and strictly grounded in recorded evidence.
- **Status:** Open; targeted for my follow-up work on issue #383.
## 5. Ideas for the Project

### Idea 1: Add pure, unit-tested text and choice validators

- **What:** Introduce small, side-effect-free normalization and choice-validation utilities for Stage 8 deterministic scoring.
- **Why:** Prevents false negatives from minor whitespace, casing, or choice-wrapper variations and makes scoring logic straightforward to test without a live database.
- **How:** Add a dedicated helper module (matching the repo's scoring layout) exporting functions for trimming, collapsing whitespace, case normalization, and choice parsing, backed by unit tests for blank, mixed-case, and invalid inputs (issue #369).

### Idea 2: Guard reporting with a `'not enough evidence'` status

- **What:** Add `'not enough evidence'` to the relevant reporting/mastery status type and return it when valid response count is below the minimum threshold.
- **Why:** Avoids misclassifying students when items are skipped or unreadable after OCR.
- **How:** Update the status union/enum, add a minimum-evidence guard before assigning a mastery verdict, and ensure downstream report formatting handles it neutrally (issue #384).

### Idea 3: Build a deterministic strength-first report template

- **What:** Add a pure template function that formats deterministic concept evidence into a concise, positive parent/teacher report.
- **Why:** Gives teachers and parents consistent, actionable feedback without relying on free-form AI generation.
- **How:** Accept structured evidence (strengths, developing areas, and `'not enough evidence'` items from #384) and render neutral, supportive sections with no pass/fail labels, covered by unit tests for strong, mixed, and sparse profiles (issue #383).

## 6. My Contributions

I am targeting issues #369, #384, and #383 for my initial contributions. They are described below as scoped onboarding work
### Onboarding Document (`Ideas/ONBOARDING-SRB4techbot.md`)

- Prepared this onboarding summary covering the FLN domain, system workflow, current repository layout, observed gaps, and grounded ideas for the deterministic scoring and reporting pipeline.
- Submitted on branch `docs/onboarding-srb4techbot`.

### Issue #369: Implement normalized text/choice validators

- **Branch:** `feat/normalized-text-validators`
- **Scope:** Add isolated text/choice normalization and validation helpers with unit tests for deterministic scoring.

### Issue #384: Add `'not enough evidence'` status

- **Branch:** `feat/not-enough-evidence-status`
- **Scope:** Add the `'not enough evidence'` status and minimum-evidence guard so sparse/unreadable responses are not misclassified.

### Issue #383: Add parent/teacher positive report template from deterministic evidence

- **Branch:** `feat/positive-report-template`
- **Scope:** Add a deterministic, strength-first report template consuming recorded evidence (including `'not enough evidence'` items) with unit tests.
