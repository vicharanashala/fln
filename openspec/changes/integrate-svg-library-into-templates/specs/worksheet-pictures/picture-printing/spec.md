# Spec Delta

## Purpose

Defines how a chosen library drawing is drawn into a printed worksheet PDF so it matches the approved artwork, which SVG features must be supported for that, and how the system behaves when a drawing cannot be printed.

## ADDED Requirements

### Requirement: Every library drawing prints as drawn
Every drawing in the catalogue SHALL render into worksheet PDFs (layout-template sheets and generated question papers) with its outlines and shapes in the right places. It SHALL NOT be replaced by a fallback shape.

#### Scenario: Library-wide print check
- **WHEN** the automated print check renders every catalogued drawing to PDF
- **THEN** every drawing renders without error and none falls back to placeholder circles

### Requirement: Near-black and white paint are honoured
Near-black paint (e.g. `#1A1A1A`) SHALL print as black ink. White fill (`#FFFFFF`, `white`) SHALL print as opaque white, so shapes drawn later hide the lines beneath them as in the original. Any other colour SHALL be refused as unprintable.

#### Scenario: White fill hides lines behind it
- **WHEN** a drawing has a white-filled shape drawn over earlier outlines
- **THEN** the printed PDF shows the earlier outlines hidden behind that shape

#### Scenario: Colour is refused
- **WHEN** a drawing uses `fill="#FF0000"`
- **THEN** it is reported as unprintable and the catalogue print check fails naming the file

### Requirement: Transforms, clipping and dashes are honoured
The printer SHALL apply `translate`, `rotate`, `scale` and `matrix` transforms on shapes and groups, including nested ones. It SHALL apply `clip-path` references to shapes defined in `<defs>`/`<clipPath>`, and draw `stroke-dasharray` as dashed lines. `<title>` and `<desc>` SHALL be ignored for drawing.

#### Scenario: Rotated shape
- **WHEN** a drawing contains `<ellipse transform="rotate(30 256 256)" .../>`
- **THEN** the printed ellipse is rotated 30 degrees about (256, 256)

#### Scenario: Clipped stripes
- **WHEN** a drawing clips stripes to a circle through `clip-path="url(#c)"`
- **THEN** no stripe ink appears outside the circle in the PDF

### Requirement: Drawings scale to the picture size
A drawing SHALL be scaled from its viewBox to the picture block size (small, medium or large) without distortion, and its stroke widths SHALL scale with it.

#### Scenario: 512 viewBox at small size
- **WHEN** a 512x512 drawing is printed in a small picture slot
- **THEN** it fills the slot's square proportionally with thinner, proportionally scaled outlines

### Requirement: Unprintable artwork fails loudly in generated papers
If a drawing cannot be read or drawn while generating a question paper, generation SHALL stop with an error naming the drawing and the question. It SHALL NOT print a question without its picture.

#### Scenario: Missing file at generation time
- **WHEN** a catalogued drawing file is missing while a paper is generated
- **THEN** generation fails with an error that names the drawing id and question id
