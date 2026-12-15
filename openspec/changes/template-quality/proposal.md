## Why
The ready-made questions for levels 19 to 60 were hard to read on paper: vague wording ("this many", "the other picture"), words that did not name the picture, one question with no checkable answer, uneven type sizes, and pages holding only two questions. They must be right before the remaining levels are written the same way.

## What Changes
- Questions name the printed picture through variables: `{{pic_one}}`, `{{pic_many}}`, `{{pic_a}}`.
- Every ready-made question for levels 19 to 60 is rewritten: short, specific, with an answer that can be marked.
- One printed design for every Template Builder question, on papers and worksheets.
- Papers are packed by height, up to 6 questions a page, with the name section on page 1 only.
- New: a number line, and a large box to draw in.
- Tests check the wording, the answers, the marking and the fit of every template.

Not in this change: templates for levels 1 to 18 and 61 to 109, and replacing templates already approved in the database.

## Capabilities
### New Capabilities
- `template-quality`: wording, answer, design and page rules for Template Builder questions.

## Impact
`backend/src/data/levelLayouts.ts`, `data/drawingNames.ts`, `layoutTemplatePdf.ts`, `diagnosticPaperPdf.ts`, `paperGenerator.ts`, the layout engine, and the builder's preview and block settings. Approved templates already saved keep their old wording but print in the new design. Question-bank worksheets do not change.
