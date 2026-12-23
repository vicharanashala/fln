# Proposal

## Why

Superadmins can build papers from approved templates and test how they are scanned. Teachers cannot use any of it: their diagnostic papers cover only each child's current level, and a scan does not lead to a worksheet built from the levels the child got wrong. Balvatika teachers need one loop: make a paper, scan it, see what each child knows, and print the next worksheet.

## What Changes

- Add **Balvatika Papers** to the teacher's Assessment menu, with three steps: make a paper, scan, results.
- **Make a paper:** the teacher picks any levels from 19 to 46 and how many questions from each, then previews, saves and downloads the paper and its answer key. Questions come only from templates the superadmin has approved, read fresh each time. A changed or removed template affects the next paper straight away; saved papers keep their questions so they still match their key.
- **Scan:** the teacher picks the paper and one of their students, uploads the pages, and checks the readings on the same screen as the superadmin's scan test.
- **Results:** each level is shown as Secure, Not yet or Check, with the level the child should work on next. Nothing is saved to the child until the teacher confirms.
- **On confirm:** the child's level, level history and report are updated, so existing dashboards and the profile show the result.
- **Next worksheet:** one button makes a worksheet for that child from their weakest levels. It is scanned in the same way, which starts the loop again.

**Out of scope for this change:**
- Classes 1-4: their existing diagnostic and worksheet screens do not change.
- Scanning a whole class in one upload. Each child's paper is scanned separately.
- Teachers editing templates.

## Capabilities

### New Capabilities
- `balvatika-assessment/teacher-papers`: teachers making papers from approved templates.
- `balvatika-assessment/student-results`: scanning a child's paper, judging each level, and recording a confirmed result.
- `balvatika-assessment/next-worksheet`: choosing the child's next levels and making their worksheet.

### Modified Capabilities

None archived yet. This builds on the in-progress changes `diagnostic-paper-builder` and `superadmin-scan-testing`, which must be finished first.

## Impact

- **Backend:** the paper and scan routes accept teachers within their own school; new `services/levelProgress.ts` and `routes/studentPapers.ts`; a `studentPapers` collection.
- **Frontend:** the paper editor and the reading-check table are shared; a new teacher panel and menu item.
- **Student data:** confirming a result changes a child's level. This is the first part of this work that does.
- **External service:** children's pages are sent to the reader. Google's free tier must not be used for real children, because Google may use what is sent to improve its products.
