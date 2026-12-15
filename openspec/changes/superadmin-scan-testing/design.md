# Design

## Context

See proposal.md for motivation. What shapes the approach:

- **The reader** is `runCloudOcrOnImage`, a closure inside `registerEvaluationRoutes`. It sends every page in one request to Ollama's `gemma4:cloud` with a long prompt, and returns `answers[]` and `extractedQuestions[]` in row order. It accepts one file: an image or a PDF.
- **The key** comes from a saved paper's items (`services/diagnosticPaper.ts`). Layout answers are one string per answering block; a choice is a letter.
- **The existing comparison**, `answersMatch`, handles numbers and comma lists. `matchesChoiceLetter` needs a stored text answer, which is the opposite of how layouts store choices.
- **PyMuPDF is not installed** on the development computer, so every PDF scan fails there today, for teachers too.
- **The API key** stored in the database since August was tried on 2026-12-15 and Ollama refused it ("Unauthorized"). Teacher scans fail for the same reason until a new key is set.

## Goals / Non-Goals

**Goals:** measure the real reader; keep reading quality and answer quality apart; make results repeatable and comparable.

**Non-Goals:** improving the prompt or model. That should follow from what the tests show, as its own change.

## Decisions

### D1. Move the reader, do not copy it
`services/sheetReader.ts` holds the key lookup and the read function. Its logic and prompt do not change. It accepts a list of images as well as one file, and the teacher routes keep passing one file. A test with a fake Ollama server pins the request teachers send today, before and after the move.
- **Alternative:** a separate prompt for these papers that includes their questions. It would probably read better, but the test would no longer say anything about what teachers get.

### D2. Match by printed number, then by position
These papers print "Q7." before each question, and the reader returns the question text. A leading number gives the question; rows without one use their position between numbered neighbours. This stops one skipped row from shifting every later answer.

### D3. Marking by kind of answer
`services/scanMarking.ts` is pure: `markReading(item, reading)` gives a result. It walks the answering blocks of the layout and compares part by part with `answersMatch`, after putting each part in one form:
- **Choice:** letter, "letter) text" or option text becomes the letter.
- **Match:** arrows, dashes and colons become pairs, compared as a set.
- **Several blocks or boxes:** the reading is split on commas. Digits read from separate boxes of one number ("2, 9") are joined.
- **Open answers:** blocks whose key is a description (the made-up pattern and drawings) become Check by hand. A key of four or more words is treated as a description. This needs no new field and works for papers already saved.

When a reading cannot be split into the expected parts, the result is Check by hand, not Wrong.

### D4. Data
`scanTests`: `{ id, paperId, paperName, model, processingTimeMs, rows[], warnings[], createdAt, createdByEmail, deletedAt }`. Each row holds `{ itemId, number, reading, readQuestion, confirmed, written, manualResult }`. Results and scores are worked out from these and the paper, so they cannot go out of step. The paper's items are copied into the test, so editing the paper later does not change an old result.

### D5. Routes
In `routes/scanTests.ts`, superadmin only: `POST /api/scan-tests` (read and save), `GET /api/scan-tests`, `GET`, `PATCH` and `DELETE /api/scan-tests/:id`. Reading 14 pages can take a minute or more, so the screen shows elapsed time and the server sets a 5-minute limit.

### D6. Screen
A third tab, full width. Left: choose the paper, add files, reorder them, start. Right: the results table with the two scores above it. While the files are still in the browser, the page image is shown beside the table for checking.

### D7. Google as a stand-in reader
The Ollama key was replaced, but the account now needs paid credit. Google AI Studio serves the same Gemma 4 31B model for free. `sheetReader.ts` can send the same instructions and images to either; only the request format differs. The screen offers Google when `GOOGLE_AI_API_KEY` is set, and each result names who read it. Results may differ a little from what teachers get, because Google prepares images and settings its own way.
- **Not offered to teachers:** Google may use free-tier content to improve its products, so children's papers must not go there.

## Risks / Trade-offs

- **The stored API key may no longer work** → task 1.1 tries it first, before anything is built on it.
- **14 pages in one request may be read poorly or time out** → this is a finding, not a failure of the tool. The result records it, and reading page by page can be proposed next.
- **Answers are small and oddly placed for a model** (a ticked bubble, a loop) → kept as separate kinds in the results, so weak kinds are visible.
- **Handwriting leaves the computer** → already true for teacher scans. The screen asks testers not to use a real child's name.
- **A tester may skip confirming** → reading accuracy counts only checked rows and shows how many are left.

## Migration Plan

One new collection. To roll back, revert the change. The teacher routes behave the same before and after.
