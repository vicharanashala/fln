## Why
The ready-made questions for levels 19 to 60 were hard to read on paper: vague wording ("this many", "the other picture"), words that did not name the picture, one question with no checkable answer, uneven type sizes, and pages holding only two questions. They must be right before the remaining levels are written the same way.

## What Changes
- Questions name the printed picture through variables: `{{pic_one}}`, `{{pic_many}}`, `{{pic_a}}`.
- Every ready-made question for levels 19 to 60 is rewritten, and the other levels are written the same way: short, specific, with an answer that can be marked.
- One printed design for every Template Builder question, on papers and worksheets.
- Papers are packed by height, up to 6 questions a page, with the name section on page 1 only.
- New: a number line, and a large box to draw in.
- Tests check the wording, the answers, the marking and the fit of every template.

- Templates for all 109 levels. Levels 1 to 18 are read out by the teacher and answered by ticking a picture.
- Teacher tasks for levels checked by watching or listening, printed on their own pages at the end of a paper.
- Figures drawn from numbers: clock, fraction, tally, blocks, column sum, calendar, bar graph, grid, rectangle, angle.
- A saved ready-made template shows "New version" when its ready-made copy has changed.

Not in this change: worksheets outside Balvatika, which do not print from templates.

## Capabilities
### New Capabilities
- `template-quality`: wording, answer, design and page rules for Template Builder questions.

## Impact
`backend/src/data/levelLayouts.ts`, `data/drawingNames.ts`, `layoutTemplatePdf.ts`, `diagnosticPaperPdf.ts`, `paperGenerator.ts`, the layout engine, and the builder's preview and block settings. Approved templates already saved keep their old wording but print in the new design. Question-bank worksheets do not change.
