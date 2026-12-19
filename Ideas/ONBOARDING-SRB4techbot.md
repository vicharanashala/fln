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
- **Baseline verification:** *(Run `npm run lint --workspaces --if-present` locally and replace this line with the exact result.)*

## 4. Gaps Observed in the Code


### Gap 1: Normalized text/choice validators are not separated for deterministic scoring

- **Where:** `backend/src/routes/evaluation.ts` *(verify exact scoring/validation lines in your clone)*.
- **What:** Raw transcribed answers from OCR or manual entry (extra whitespace, casing differences, punctuation, or choice formatting like `"a)"` vs `"A"`) need pure, reusable normalization and choice-validation helpers before deterministic scoring.
- **Why it matters:** Without isolated validators, small formatting differences can cause false negatives during scoring and make evaluation behavior harder to unit-test.
- **Status:** Open; targeted by my work on issue #369.

### Gap 2: `'not enough evidence'` is not represented as a reporting status

- **Where:** `backend/src/db.ts` and evaluation/reporting modules *(verify exact status type/enum lines in your clone)*.
- **What:** Mastery and reporting statuses do not explicitly account for cases where a student has too few valid or readable answers to judge a concept reliably.
- **Why it matters:** Forcing sparse evidence into a mastery or failure state can mislead teachers about what a child actually knows.
- **Status:** Open; targeted by my work on issue #384.

### Gap 3: No deterministic positive report template for parents and teachers

- **Where:** Evaluation reporting modules *(verify exact report-generation path in your clone)*.
- **What:** There is no dedicated, deterministic template that converts verified concept evidence into a clear, encouraging, plain-language summary for parents and teachers.
- **Why it matters:** Raw scores and error tags are hard for families and non-technical stakeholders to act on. A deterministic template keeps feedback consistent and strictly grounded in recorded evidence.
- **Status:** Open; targeted by my work on issue #383.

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