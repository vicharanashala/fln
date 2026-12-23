# Design

## Context

See proposal.md for motivation. What shapes the approach:

- **Layouts:** `services/layoutTemplateEngine.ts::resolveLayoutWithKey` turns a layout and a seed into a question, its answers and a key for spotting repeats. The live database has no layouts yet.
- **Question bank:** `services/worksheetContent.ts::resolveWorksheetContent` resolves approved, non-observed question templates into `ResolvedQuestion`, with the picture file and count.
- **PDF drawing is split in two.** `renderWorksheetPdf` draws layouts but prints no pictures for question-bank questions. `renderConceptWorksheet` draws those pictures but not layouts, and replaces Hindi text with `?`. A mixed paper needs both, plus Hindi.
- **`/output` is a public static folder**, so an answer key written there could be opened without signing in.
- **Level range:** `levelPrintsFromLayouts` limits layouts on worksheets to levels 19-46.

## Goals / Non-Goals

**Goals:**
- One stored form of a question that feeds the screen, the paper and the key.
- Reuse the existing engines and page-planning rules.

**Non-Goals:**
- Changing what the existing worksheet and diagnostic routes print.
- Joining the student lock, QR or scan pipeline.

## Decisions

### D1. Store resolved questions, not seeds
A paper holds `items[]`, each a full snapshot: `{ id, conceptId, levelNumber, source: 'layout' | 'bank', templateId, questionKey, content, signature }`. `content` is a `ResolvedLayout` without preview markup, or a `ResolvedQuestion`.
- **Why:** a seed reproduces a question only while the template and the picture library stay the same. Reprints must match keys already handed out.
- **Alternative:** store template id and seed. Smaller, but any template edit silently changes old papers.

### D2. The server signs each generated item
Unsaved papers live in the browser, so content returns to the server on preview and save. Each item carries an HMAC over its content, made with a key derived from the server's `JWT_SECRET`. Preview and save refuse an item that does not match.
- **Why:** this meets the "answers cannot be altered" requirement without storing temporary drafts.
- **Alternative:** save every draft on the server. This leaves abandoned drafts to clean up.
- **Saved items:** stored without a signature and signed again each time a paper is opened. Every save then checks every item the same way, and changing the secret does not lock old papers.

### D3. One composition service
`services/diagnosticPaper.ts` exposes `drawItems(conceptId, count, excludeKeys)`. It tries approved written layouts first, then the question bank, and returns the items plus any shortfall. Starting a paper, adding and swapping all use it; a swap is `drawItems(conceptId, 1, allKeysInPaper)`.
- It uses random seeds and a bounded number of tries, as the current generators do.
- It does not fall through to the older hard-coded generators, because their content is not approved.
- If layouts exist but give too few different questions, the bank supplies the rest.

### D4. Shared question drawing
Extract the measuring and drawing of one `ResolvedQuestion` from `renderConceptWorksheet` into `questionBlockPdf.ts`, taking a `fontFor` function. `renderConceptWorksheet` calls it with its current fonts, so its output does not change. The new `diagnosticPaperPdf.ts` uses it for bank items and `measureLayout`/`drawLayout` for layout items, with `planQuestionPages` for page breaks.
- **Alternative:** convert bank questions into layouts. Rejected: it would be a second version of the bank's drawing rules.

### D5. PDFs are returned, never written to `/output`
Routes send PDF bytes with `Cache-Control: no-store`. The browser fetches them with the session token and shows them from a blob URL in a frame. The preview is therefore the real PDF and needs no second HTML drawing.

### D6. Routes
All are in `routes/diagnosticPapers.ts` and use `requireSuperadmin`:

| Route | Purpose |
|---|---|
| `GET /api/diagnostic-papers` | list, without question content |
| `GET /api/diagnostic-papers/:id` | open one |
| `POST /api/diagnostic-papers/draw` | draw items for levels, also used to add and swap |
| `POST /api/diagnostic-papers/preview` | PDF of an unsaved paper, `kind: paper` or `key` |
| `POST`, `PATCH`, `DELETE /api/diagnostic-papers[/:id]` | save, change, soft delete |
| `GET /api/diagnostic-papers/:id/pdf?kind=paper\|key` | download |

### D7. Screen
`TemplateBuilderPanel` gets two tabs; today's content moves unchanged under **Question templates**. The paper editor uses the full width: levels and counts on the left, the question list in the middle, and the PDF preview on the right with a Paper / Answer key switch. Reordering uses the same drag approach as `BuilderCanvas`, plus Move up and Move down buttons for keyboard use. The preview refreshes shortly after a change and ignores late replies.

### D8. Layouts are printed at double size
Layouts draw text from 9 pt up, but a paper needs at least 18 pt. On these papers the whole layout is scaled by 2, including pictures and answer boxes. Existing worksheets keep their size. Because a doubled layout has half the width, choices that would overlap are stacked, and blocks too wide for a shared row get a row each. A question that still does not fit is named in an error, not cut.

### D9. Hindi and English on one line
The Hindi font has no Latin letters. Text that mixes scripts is measured and drawn run by run, each run in its own font.

### D10. Class 1, and ready-made templates for every level
`levelTakesLayouts` (levels 19-60) decides which levels can have a layout and appear on a paper. `levelPrintsFromLayouts` stays at Balvatika, so Class 1 worksheets do not change. `data/levelLayouts.ts` holds the ready-made layouts and the builder's catalogue sends them to the screen, where a superadmin opens and approves them.
- **Alternative:** a script that writes them to the database. Rejected by the user: templates are made in the Template Builder only.
- **Six blocks in a row**, up from four: a repeating pattern needs at least five shapes and a gap on one line.

## Risks / Trade-offs

- **Extracting the drawing code could change existing concept worksheets** → record text and page counts in a test before the extraction and compare afterwards.
- **The Hindi font makes PDFs larger and slower** → embed it only when the paper contains Devanagari.
- **A 40-question preview on each edit may be slow** → debounce. Measure a 40-question paper, and add a Refresh button in place of automatic refresh if it takes over 2 seconds.
- **Snapshots make documents larger** → a layout snapshot is a few KB without markup, so 40 questions stay far below MongoDB's limit. The request size is capped.
- **Two kinds of diagnostic paper may confuse people** → the tab says these are common papers and are not scanned or used to place students.

## Migration Plan

The new collection and its indexes are created at startup. To roll back, revert the change; the unused collection is harmless.
