# Proposal

## Why

The Template Builder designs one question for one level. Nobody can put questions from several levels together into one diagnostic paper, check it, and print it. Diagnostic papers today are either generated for a named student at that student's current level, or are hand-written HTML files.

## What Changes

- Add a **Diagnostic papers** tab to the Template Builder, beside the existing **Question templates** tab.
- A superadmin creates a paper by picking Balvatika (19-46) and Class 1 (47-60) levels and how many questions to take from each.
- Each level's questions come from its approved Template Builder layouts. A level with no approved layout uses its approved question-bank templates, so the builder works before any layouts exist, provided the question bank has approved Balvatika templates (the live database had none on 2026-12-15).
- The superadmin can reorder questions, remove one, add more, or swap one for a different question from the same level.
- The Question templates tab offers ready-made templates for every level from 19 to 60, to check and approve.
- A preview shows the real printed pages and the answer key.
- The question paper and the answer key download as two separate PDFs. The paper has blank Name, Class, Section and Date lines, so one paper serves a whole class.
- Papers are saved with their exact questions, so a reprint always matches its answer key.

**Out of scope for this change:**
- Replacing the per-student and bulk diagnostic generation that teachers use now.
- Scanning, marking or student placement from these papers.
- Levels outside 19-60. Worksheets still use layouts for Balvatika only.
- Teacher access: this is superadmin only, like the rest of the Template Builder.

## Capabilities

### New Capabilities
- `diagnostic-papers/paper-composition`: creating, editing, saving and deleting a diagnostic paper made of questions from chosen levels.
- `diagnostic-papers/paper-printing`: the preview, the printed question paper and the separate answer key.

### Modified Capabilities

None. `openspec/specs/` has no archived specs yet.

## Impact

- **Backend:** new `routes/diagnosticPapers.ts`, a composition service and a PDF renderer; a new `diagnosticPapers` collection in `db.ts`. Question drawing in `paperGenerator.ts` is extracted so it can be shared.
- **Frontend:** `TemplateBuilderPanel.tsx` gains tabs; new components under `templateBuilder/`.
- **Data:** one new collection. No existing data changes.
- **Dependencies:** none added.
