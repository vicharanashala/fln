# Scan testing

Checks how well the scanner reads a filled-in diagnostic paper. Superadmin only, under **Template Builder > Scan test**. It never changes a student's level, report or lock.

## Setup

- **Gemma key:** set `OLLAMA_API_KEY` in `backend/.env` and restart the backend. Without it, the key a superadmin stored through `POST /api/icr/cloud-config` is used.
- **Google instead of Ollama:** set `GEMINI_API_KEY` to a Google AI Studio key. The reader can then be chosen for each test. `VISION_PROVIDER=google` makes Google the reader for **teacher scanning too**. On the free tier Google may use what is sent to improve its products, so do not use it for real children's papers.
- **Optional:** `OLLAMA_MODEL` (default `gemma4:cloud`) and `OLLAMA_API_URL`, for example to compare another model.
- **PDF scans** need the packages in `ai-services/requirements.txt`. Photos do not.

## Running a test

1. Print a paper from **Diagnostic papers** and fill it in by hand. Include some wrong and some blank answers. Do not write a real child's name: the pages are sent to Ollama's cloud service.
2. Photograph or scan every page, upright and in good light.
3. Under **Scan test**, choose **New scan test**, pick the paper, add the pages, check their order, and choose **Read with Gemma 4**.
4. For each question, compare **Gemma read** with the paper. Choose **Yes** if that is what is written, or **No** and type what is really written.
5. Decide the rows marked **Check by hand**.

## Reading the result

- **Did Gemma read it correctly?** counts only the rows you checked, in total and for each kind of answer. A wrong answer that was read correctly counts as correct reading.
- **Marks on the paper** compares the answers with the key saved in the paper.

| Result | Meaning |
|---|---|
| Correct / Wrong | Compared with the saved key |
| Blank | Nothing was read |
| Check by hand | A drawing or made-up pattern, an unclear reading, or one that could not be lined up with the key |

Uploaded pages are not saved. Each test keeps its own copy of the questions and key, so changing the paper later does not change old results.

## How it works

- `backend/src/services/visionModel.ts` sends the request to Ollama or Google.
- `backend/src/services/sheetReader.ts` is the reader, shared with teacher scanning: same model, instructions and settings.
- `backend/src/services/scanMarking.ts` matches readings to questions by printed number, then position, and marks them.
- Tests: `npm run test:scan-tests --workspace @fln/backend`.

| Route | Purpose |
|---|---|
| `POST /api/scan-tests` | Read and save: `{ paperId, files: [data URL] }` |
| `GET /api/scan-tests` | List tests with scores |
| `GET`, `PATCH`, `DELETE /api/scan-tests/:id` | Open, record checks, delete |

## Results so far

Record the date, model, reading accuracy for each kind of answer, and marks.

| Date | Sheet | Model | Read correctly | Time |
|---|---|---|---|---|
| 2026-12-15 | Made up: 1 page, 5 questions, computer handwriting | gemma-4-31b-it (Google) | 5 of 5 | 66 s |
| 2026-12-15 | Made up: 14 pages, 28 questions, computer handwriting | gemma-4-31b-it (Google) | 28 of 28 | 104 s |

These were clean images with a handwriting font. Real handwriting and phone photos have not been tested yet.
