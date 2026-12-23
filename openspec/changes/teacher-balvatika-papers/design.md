# Design

## Context

- **Templates, papers and drawing** exist (`services/diagnosticPaper.ts`, `diagnosticPaperPdf.ts`), as do the reader and marking (`sheetReader.ts`, `scanMarking.ts`). All their routes are superadmin only.
- **Level changes today** happen in `/api/evaluation/submit` and `/api/students/:id/diagnostic/submit`. Both expect questions in an older form and cap levels at 59. They are not changed.
- **There is no Balvatika class in the data.** 20,898 students are on levels 19-46, all in Class 2 or 3. So this works by level, not class: any of the teacher's students can take a Balvatika paper.
- **One question per level is weak evidence.** The teacher's confirmation and the 5-question worksheet are there to correct for it.

## Goals / Non-Goals

**Goals:** one loop for one child that a teacher can follow without training; the same paper, reader and marking as the superadmin's.

**Non-Goals:** whole-class scanning, statistical mastery models, changes to Classes 1-4.

## Decisions

### D1. Same papers, with an owner
`diagnosticPapers` gains `schoolId` (null for superadmin), `kind` (`diagnostic` or `worksheet`) and `studentId` for a worksheet. Existing papers count as superadmin diagnostics. One access function decides list, open and change for every route.

### D2. Results are separate from scan tests
`studentPapers` holds one child's attempt: paper, copied items, rows, confirmed level, report id. It uses the same row type and marking as scan tests. Scan tests stay free of student data.

### D3. Judging and choosing levels
`services/levelProgress.ts` is pure: `judgeLevels(items, rows)`, `suggestLevel(judged)` and `nextLevels(judged)`. Needed levels come from the existing prerequisite table. 80% is the rule worksheets already use.

### D4. Confirming
In one route: claim the attempt first (update only if not confirmed), then write the report, level and history. A repeat finds it claimed and returns the first result. The report uses the existing shape, so dashboards need no change.

### D5. Reader for teachers
Teacher scans use the service named by `VISION_PROVIDER`, the setting the rest of the app already uses (#954): Ollama by default, Google when it is set to `google`. When it is Google, the screen warns that only made-up papers may be uploaded, because free-tier content may be used to improve Google's products. No second setting is added.

### D6. Screens
The paper editor and the reading table move to shared components that take the allowed levels and routes. The teacher panel has three tabs: Papers, Scan, Students. Full width, like the rest of the app.

## Risks / Trade-offs

- **A wrong level from one misread answer** → the teacher checks readings and confirms the level; the old level stays in the history.
- **No reader is available** (no key, or no credit) → teachers can make papers but not scan. The message says why.
- **Printing the child's name sends it to the reader** → the name is printed, but the instructions already tell the reader to ignore it. Real use needs the school's agreement.
- **Approved templates also feed existing worksheets** for levels 19-46, so both paths improve together.

## Migration Plan

New fields are optional and the new collection starts empty. To roll back, revert the change; confirmed levels and reports stay valid.
