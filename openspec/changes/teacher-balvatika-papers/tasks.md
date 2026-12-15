# Tasks

## 1. Papers for teachers

- [ ] 1.1 Add owner, kind and student to papers, and one access function. Verify with tests for own school, another school, a superadmin paper, and older papers without the new fields.
- [ ] 1.2 Open the paper routes to teachers, limited to levels 19-46. Verify with route tests, including that template routes still refuse teachers.
- [ ] 1.3 Verify with a test that a changed template is used by the next teacher paper and does not change a saved one.
- [ ] 1.4 Print the child's name on worksheets. Verify with a PDF test.

## 2. Levels

- [ ] 2.1 Add `levelProgress.ts` (design D3). Verify with tests for every scenario in the student-results and next-worksheet specs.

## 3. Student papers

- [ ] 3.1 Add the `studentPapers` collection and routes to scan, check, reopen and confirm. Verify with route tests, including other schools, double confirm, and no change before confirming.
- [ ] 3.2 Use the server's reader and report which it is (design D5). Verify with tests that a teacher cannot choose another, and that the screen gets the Google warning.
- [ ] 3.3 Add the next worksheet and the level overview. Verify with tests for the loop: diagnostic, worksheet, improved level.
- [ ] 3.4 Document the loop in `docs/balvatika-teacher-workflow.md`. Verify the route check passes in a copy without `.env`.

## 4. Teacher screens

- [ ] 4.1 Share the paper editor and the reading table. Verify the superadmin tabs work as before.
- [ ] 4.2 Add the Balvatika Papers menu item and Papers tab. Verify in Chrome as a teacher.
- [ ] 4.3 Add the Scan tab: student, paper, pages, check, confirm. Verify in Chrome.
- [ ] 4.4 Add the Students tab: levels for each child and the next worksheet. Verify in Chrome.

## 5. Whole loop

- [ ] 5.1 In Chrome, change a template as superadmin, make a paper as a teacher and see the change, scan a made-up paper for a demo student, confirm, and make the next worksheet. Record the student used and restore their level afterwards.
- [ ] 5.2 Run type checks, lint and all tests. Verify there are no new failures.
