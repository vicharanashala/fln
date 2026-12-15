# Tasks

## 1. Check that the reader works here

- [ ] 1.1 With the user's agreement, send one made-up test page to Gemma 4 through the existing route. Verify that the stored key works, and record the time taken and the raw reply. (Tried on 2026-12-15: the stored key was refused. Waiting for a new key.)
- [ ] 1.2 With the user's agreement, install `ai-services/requirements.txt` into `ai-services/.venv`. Verify a 2-page PDF is converted to 2 images. (Postponed by the user.)

## 2. Shared reader

- [x] 2.1 Add a test with a fake Ollama server that pins the request and reply handling of `/api/icr/evaluate-cloud`. Verify it passes on the unchanged code.
- [x] 2.2 Move the reader to `services/sheetReader.ts` and accept a list of images (design D1). Verify the 2.1 test, `test:icr-cloud-config` and `bulk-pdf-page-count` still pass.

## 3. Marking

- [x] 3.1 Add `matchRows` (design D2). Verify with tests for all rows present, a skipped row, an extra row, and no printed numbers.
- [x] 3.2 Add `markReading` (design D3). Verify with a test for every ready-made Balvatika template: its own key marks Correct, a changed answer marks Wrong, and a blank marks Blank.
- [x] 3.3 Treat descriptive keys as open answers. Verify the drawing and own-pattern templates give Check by hand, and no others do.
- [x] 3.4 Add the two scores. Verify a wrong answer that was read correctly raises reading accuracy and not marks.

## 4. Routes and storage

- [x] 4.1 Add the `scanTests` collection and `routes/scanTests.ts` (design D4, D5). Verify with route tests, including file type and size limits, a missing key, and refusal of a teacher and a signed-out user.
- [x] 4.2 Verify with a test that running a scan test changes no student, report, lock or scan submission.
- [x] 4.3 Document the routes and the testing steps in `docs/scan-testing.md`. Verify the route check passes in a copy without `.env`.

## 5. Screen

- [x] 5.1 Add the **Scan test** tab with paper choice, upload, page order and progress. Verify in Chrome with photos and, if 1.2 is done, a PDF.
- [x] 5.2 Add the results table with confirm, correct and Check by hand. Verify both scores change as expected.
- [x] 5.3 Add the list of past tests with reopen and delete. Verify in Chrome.

## 6. Real test

- [ ] 6.1 The user prints the Balvatika paper, fills it in by hand with some wrong and blank answers, and scans it. Run it, confirm every row, and record both scores for each kind of answer in `docs/scan-testing.md`.
- [x] 6.2 Run type checks, lint and all tests. Verify there are no new failures.
