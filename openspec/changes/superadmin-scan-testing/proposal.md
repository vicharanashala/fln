# Proposal

## Why

A superadmin can now build and print a diagnostic paper with a saved answer key, but cannot check whether a filled-in paper is read correctly. Scanning exists only on the teacher side and is tied to a student. Before a demo or a pilot we need to know two separate things: does Gemma 4 read the handwriting correctly, and is each answer then marked correctly?

## What Changes

- Add a **Scan test** tab to the Template Builder, beside **Diagnostic papers**.
- The superadmin picks a saved paper and uploads the filled-in sheet, as one PDF or as photos of the pages.
- The sheet is read by the same Gemma 4 reader that teachers use, so the test measures the real one.
- Until the Ollama account has credit, the superadmin can choose Google AI Studio's free Gemma 4 as the reader instead. Teacher scanning stays on Ollama.
- A results table shows, for each question: the question, what Gemma read, the saved answer, and Correct, Wrong, Blank or Check by hand.
- The superadmin confirms each reading, or types what was really written. This gives two scores: **reading accuracy** (did Gemma read it right?) and **marks** (how many answers were right?). A deliberately wrong answer that is read correctly counts as good reading.
- Each test is saved, so results can be compared after a change to the prompt or the model.
- Marking understands how this paper's answers are written: circled options, several boxes, matching, and drawn shapes.

**Out of scope for this change:**
- Any effect on students: no placement, report, lock, or scan submission.
- Changing the teacher scanning screens, or the prompt they use.
- Reading which paper was scanned from the sheet: the superadmin picks it.

## Capabilities

### New Capabilities
- `scan-testing/scan-reading`: uploading a filled-in paper and reading it with the shared Gemma 4 reader.
- `scan-testing/scan-marking`: comparing readings with the saved key, confirming readings, scoring and keeping results.

### Modified Capabilities

None.

## Impact

- **Backend:** the reader moves unchanged from `routes/evaluation.ts` into `services/sheetReader.ts`, used by both. New `services/scanMarking.ts`, `routes/scanTests.ts` and a `scanTests` collection.
- **Frontend:** a new tab and screen under `templateBuilder/`.
- **External service:** page images are sent to Ollama Cloud, as teacher scans already are. Test sheets should carry no real child's name.
- **Setup:** PDF scans need PyMuPDF, which is already listed in `ai-services/requirements.txt` but is not installed on the development computer. Photos work without it.
