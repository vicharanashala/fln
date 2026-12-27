## Context
Layouts were drawn at 9 to 14 pt for worksheets and doubled for papers, so sizes and spacing were hard to control and differed between the two.

## Decisions
- **One set of sizes, drawn at actual size.** Text 18 pt, writing boxes 60 x 58 pt, taken from the worksheet rules. The doubling is gone. Alternative: a separate style for papers. Rejected: two designs to keep in step.
- **The picture is chosen before the text is filled in**, so its name is an ordinary variable. Names come from the file name, with a table for irregular ones.
- **Counting uses a fixed list of drawings** that show one whole thing. A drawing of two strawberries gives a wrong count.
- **Question number in its own column**, with the question beside it. This saves a line per question.
- **Matching:** one dot at the inner edge of each column and nothing printed between them. The shuffle never leaves partners side by side.
- **"Make your own pattern" becomes "which shape is missing"**, because an open answer cannot be marked.

- **Figures are a list of simple marks built on the server.** The PDF and the preview draw the same marks, so they cannot disagree.
- **Teacher tasks use the existing "observed" answer format.** A superadmin's paper starts an observed level with its task. A child's next paper uses a task only when the level has no written question, such as counting aloud.
- **Ticks are Yes, With help, Not yet, always in that order.** Only Yes counts as correct.

## Risks
- Saved templates built with the old sizes may wrap differently. Blocks that no longer fit side by side still move to their own rows.
- A drawn shape is marked by the name the reader gives it, so it needs a trial with real handwriting.
