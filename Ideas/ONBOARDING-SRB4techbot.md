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
```
  

## 4. Gaps Observed in the Code

### Gap 1: Answer-specification validators for accepted equivalent forms are not yet implemented

- **Where:** `backend/src/answerMatching.ts` (`normalizeAnswer` line 20, `answersMatch` line 48, `matchesChoiceLetter` line 94), `backend/src/answerMatching.test.ts`, and `backend/src/routes/evaluation.ts` (lines 694–695, where `isCorrect` is computed using an inline `.trim().toLowerCase()` check and `matchesChoiceLetter`).
- **What:** Basic normalization and choice-letter matching helpers already exist in `backend/src/answerMatching.ts`. However, issue #369 requires more specific validators for the **answer specification**, including each question's accepted equivalent forms.
- **Why it matters:** Without answer-specification validation covering accepted equivalent forms, deterministic scoring in `POST /api/evaluation/submit` can miss valid equivalent responses or fail to reject malformed answer specs before scoring runs.
- **Status:** Open; targeted for my follow-up work on issue #369.

### Gap 2: `'not enough evidence'` is not represented as a top-level reporting status

- **Where:** `backend/src/misconceptionFingerprint.ts` (around line 1711, where the `insufficient-evidence` verdict exists), `backend/src/evaluation.types.ts` (line 91, `EvaluationReport`), and `backend/src/routes/evaluation.ts` (in `POST /api/evaluation/submit` where `report` is constructed, and in `PATCH /api/evaluation/:reportId/override` starting at line 920).
- **What:** While an `insufficient-evidence` verdict already exists inside `backend/src/misconceptionFingerprint.ts` (around line 1711), that verdict is scoped to internal misconception-fingerprint detection. In `backend/src/routes/evaluation.ts`, both `POST /api/evaluation/submit` and `PATCH /api/evaluation/:reportId/override` always emit a numeric `score` and derived `recommendedLevel` / `recommendedSubLevel` with no top-level `'not enough evidence'` **report status** when valid or readable answers are below threshold.
- **Why it matters:** Forcing sparse evidence into a mastery or remediation level in evaluation reports can mislead teachers about what a child actually knows.
- **Status:** Open; targeted for my follow-up work on issue #384.

### Gap 3: Deterministic parent report exists separately, while `POST /api/evaluation/submit` still uses an AI narrative

- **Where:** `backend/src/services/feedbackReport.ts`, `buildParentCopyData` in `frontend/src/utils/feedbackView.ts`, and the "Parent Copy" view in `StudentFeedbackTab.tsx` (merged on 22 Dec in PR #991 / #846), alongside `backend/src/routes/evaluation.ts` (lines 621 and 683, where `POST /api/evaluation/submit` still uses the AI-generated `evaluation.narrative`).
- **What:** A deterministic, per-concept parent feedback report is now on `main` (PR #991). However, `POST /api/evaluation/submit` still populates `report.narrative` directly from `evaluateAIWorksheet(...)` rather than reusing or wiring into that deterministic feedback report.
- **Why it matters:** Having the main evaluation submission path still rely on a free-form AI narrative means reports generated there can be inconsistent compared with the new deterministic "Parent Copy" view.
- **Status:** Partially addressed by PR #991 (#846); remaining work on issue #383 covers aligning/connecting deterministic evidence-based reporting across the submission flow.

## 5. Ideas for the Project

### Idea 1: Extend `backend/src/answerMatching.ts` with answer-specification validators

- **What:** Build on the existing `normalizeAnswer`, `answersMatch`, and `matchesChoiceLetter` helpers in `backend/src/answerMatching.ts` to add validators for answer specifications and accepted equivalent forms.
- **Why:** Reuses the repository's existing matching logic rather than introducing a duplicate module, and directly addresses the remaining scope of issue #369.
- **How:** Add answer-specification validation functions directly in `backend/src/answerMatching.ts` covering accepted equivalent forms, and expand `backend/src/answerMatching.test.ts` with unit tests for valid, equivalent, and invalid specifications.

### Idea 2: Guard reporting with a `'not enough evidence'` status

- **What:** Add `'not enough evidence'` to the relevant reporting/mastery status type and return it when valid response count is below the minimum threshold.
- **Why:** Avoids misclassifying students when items are skipped or unreadable after OCR.
- **How:** Update the status union/enum, add a minimum-evidence guard before assigning a mastery verdict, and ensure downstream report formatting handles it neutrally (issue #384).

### Idea 3: Reuse the existing deterministic feedback report in `POST /api/evaluation/submit`

- **What:** Build on the deterministic per-concept report already merged in PR #991 (`backend/src/services/feedbackReport.ts`, `buildParentCopyData` in `frontend/src/utils/feedbackView.ts`, and `StudentFeedbackTab.tsx`) instead of creating a second template.
- **Why:** Avoids duplicating reporting logic and keeps feedback consistent and strictly grounded in recorded evidence (including `'not enough evidence'` items from #384) across both views.
- **How:** Reuse the deterministic formatter from `backend/src/services/feedbackReport.ts` where `POST /api/evaluation/submit` currently sets `report.narrative` (lines 621 and 683), backed by unit tests for strong, mixed, and sparse profiles (issue #383).

## 6. My Contributions

The items below reflect only the work completed so far during onboarding:

### Onboarding Document (`Ideas/ONBOARDING-SRB4techbot.md`)

- Prepared and revised this onboarding summary covering the FLN domain, system workflow, current repository layout, verified gaps (incorporating feedback on `backend/src/answerMatching.ts`, `backend/src/misconceptionFingerprint.ts`, `backend/src/evaluation.types.ts`, and `backend/src/routes/evaluation.ts`), and grounded ideas for issues #369, #384, and #383.
- Submitted on branch `docs/onboarding-srb4techbot` in [PR #986](https://github.com/vicharanashala/fln/pull/986).

### Local Environment & Baseline Lint Verification

- Installed monorepo dependencies with `npm install`.
- Ran `npm run lint --workspaces --if-present`; both `@fln/frontend` and `@fln/backend` passed `tsc --noEmit` with zero errors:

  ```text
  > @fln/frontend@0.0.0 lint
  > tsc --noEmit

  > @fln/backend@0.0.0 lint
  > tsc --noEmit
  ```
