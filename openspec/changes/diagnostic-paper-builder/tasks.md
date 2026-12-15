# Tasks

## 1. Data and question drawing from levels

- [x] 1.1 Add `types/diagnosticPaper.ts` (paper, item, limits) and the `diagnosticPapers` collection, indexes and file-store fallback in `db.ts`. Verify with a test that adds, reads, updates and soft-deletes a paper in the file store.
- [x] 1.2 Add `drawItems` in `services/diagnosticPaper.ts` (design D3). Verify with tests for: layout first, bank fallback, layouts topped up from the bank, observed and draft sources skipped, no repeats, shortfall reported.
- [x] 1.3 Add item signing and paper validation (design D2). Verify with tests for an edited answer, a missing name, 0 and 41 questions, a repeated question, and a level outside 19-46.

## 2. Printing

- [x] 2.1 Add a test that records the current text and page count of `renderConceptWorksheet` for text, choice, picture and circling questions. Verify it passes on the unchanged code.
- [x] 2.2 Extract `questionBlockPdf.ts` from `renderConceptWorksheet` (design D4). Verify the 2.1 test and `npm run test:concept-worksheet` still pass.
- [x] 2.3 Add the question paper in `diagnosticPaperPdf.ts`. Verify with tests that a mixed paper has blank student lines, page numbers, no answers or level codes, at most 4 questions per page, and prints Hindi.
- [x] 2.4 Add the answer key PDF. Verify with a test that numbers match the paper and a choice answer shows both letter and value.
- [x] 2.5 Render a mixed sample paper and its key to images. Verify by eye that pictures, choices and answer boxes are complete and nothing overlaps.

## 3. Routes

- [x] 3.1 Add and register `routes/diagnosticPapers.ts` (design D6). Verify with route tests for create, draw, preview, change, download and delete, and that a teacher and a signed-out user are refused on every route.
- [x] 3.2 Verify `npm run check:routes` passes and that no file is written to `output/` by preview or download.
- [x] 3.3 Add `test:diagnostic-papers` to `backend/package.json` and document the routes in `docs/diagnostic-paper-builder.md`. Verify the script runs all new tests.

## 4. Template Builder screen

- [x] 4.1 Add the **Question templates** and **Diagnostic papers** tabs. Verify the existing question template list and editor work as before.
- [ ] 4.2 Add the paper list: open, new, and delete with confirmation. Verify in the browser.
- [x] 4.3 Add the level picker with a count for each level and shortfall messages. Verify that picking 3 levels with 2 questions each gives 6 questions in level order.
- [ ] 4.4 Add the question list with drag, Move up, Move down, swap and remove. Verify with unit tests for the list changes and by using it with the keyboard only.
- [x] 4.5 Add the live PDF preview with the Paper / Answer key switch, save, and the two downloads. Verify the downloaded PDF matches the preview.
- [x] 4.6 Describe how to use the screen in `docs/diagnostic-paper-builder.md`. Verify each step against the running app.

## 5. Templates for every level

- [x] 5.1 Open the builder and papers to Class 1 (levels 47-60) and allow 6 blocks in a row. Verify the layout and paper tests pass.
- [x] 5.2 Write ready-made layouts for levels 19-60. Verify with `tests/level-layouts.test.ts` and by eye on a printed check sheet.
- [x] 5.3 Offer them in the Template Builder, then open and approve each one there. Verify every level from 19 to 60 can supply a question.

## 6. Integration check

- [x] 6.1 In the running app, build a paper for all 28 levels, save it, reopen it, and download both PDFs. Verify questions and answers match, and record which levels had nothing to print.
- [x] 6.2 Time the preview of a 40-question paper. Verify it takes under 2 seconds, or switch to the Refresh button (design, Risks).
- [x] 6.3 Run type checks, `npm run lint:eslint` and the frontend tests. Verify there are no new failures compared with the branch before this change.
