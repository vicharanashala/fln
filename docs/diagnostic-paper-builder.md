# Diagnostic paper builder

A superadmin can put questions from several Balvatika (19-46) and Class 1 (47-60) levels into one printable diagnostic paper, with a separate answer key. Find it under **Template Builder > Diagnostic papers**.

These are common papers: the Name, Class, Section and Date lines are blank, so one paper serves a whole class. They do not place students. To check how well the scanner reads a filled-in paper, see [scan testing](scan-testing.md). Papers for a named student still come from the [teacher diagnostic workflow](teacher-diagnostic-workflow.md).

## Building a paper

1. Choose **New paper** and give it a name. The name is printed at the top.
2. Set how many questions you want from each level, or choose **1 from each: Balvatika** or **Class 1**, then **Add questions**. A paper holds up to 40.
3. Arrange the questions: drag them, or use the arrow buttons. Swap a question for another from the same level, or remove it.
4. Check the preview. It is the PDF that will be printed. Switch between **Question paper** and **Answer key**.
5. **Save**, then download the two PDFs. Downloads are available once every change is saved.

## Ready-made templates

**Question templates** offers at least one ready-made template for every level from 19 to 60. Filter by level, open one, check the preview, then choose **Save & approve**. Nothing is printed from a template until it is approved. They are defined in `backend/src/data/levelLayouts.ts`.

Levels marked **Oral** (28, 29, 33, 36, 37, 38, 40, 41, 42) are normally checked by talking to the child. Their templates are written stand-ins and do not replace the teacher's observation.

Approved Balvatika templates are also used for teachers' worksheets. Class 1 templates are used only on diagnostic papers.

## Where questions come from

For each level, in this order:

1. Approved layouts made under **Question templates**.
2. Approved question-bank templates, when the level has no approved layout or its layouts run out of different questions.

Drafts, deleted templates and observation-only questions are never used. A level with none of the above adds nothing, and the screen says which levels those are.

## What is saved

A paper keeps the exact wording, numbers, pictures and answers it was saved with. Editing a template later does not change it, so a reprint always matches its answer key.

## Printing rules

- Question text is at least 18 pt, with at most 4 questions on a page. Layouts are printed at double their worksheet size to reach this.
- A question is never split or cut. One that cannot fit is named in an error, so it can be swapped or shortened.
- Level numbers appear only on the answer key.

## API

Every route needs a signed-in superadmin. PDFs are sent directly and never written to `backend/output/`, which is public.

| Route | Purpose |
|---|---|
| `GET /api/diagnostic-papers` | List papers, newest first |
| `POST /api/diagnostic-papers/draw` | Draw questions: `{ levels: [{ levelNumber, count }], excludeKeys }` |
| `POST /api/diagnostic-papers/preview` | PDF of an unsaved paper: `{ name, items, kind }`, where `kind` is `paper` or `key` |
| `POST /api/diagnostic-papers` | Save a new paper: `{ name, items }` |
| `GET`, `PATCH`, `DELETE /api/diagnostic-papers/:id` | Open, change or delete a paper |
| `GET /api/diagnostic-papers/:id/pdf?kind=paper\|key` | Download a saved paper or its key |

Each drawn question is signed by the server. Preview and save refuse a question whose content has changed since it was drawn.

## Tests

`npm run test:diagnostic-papers --workspace @fln/backend`
