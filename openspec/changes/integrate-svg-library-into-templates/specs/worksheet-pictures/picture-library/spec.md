# Spec Delta

## Purpose

Defines the single catalogue of printable picture artwork that worksheets draw from: where approved drawings live, how they are named and chosen, how older theme ids keep working, and how the files are safely read and served.

## ADDED Requirements

### Requirement: The approved SVG library is the only artwork source
The system SHALL take every worksheet picture from the approved drawings in the `svg-library/<category>/<drawing>.svg` folder. It SHALL NOT read artwork from any other folder. Adding or removing an approved drawing SHALL need no code change beyond regenerating the catalogue.

#### Scenario: A new approved drawing becomes available
- **WHEN** an approved `svg-library/fruits/banana.svg` is added and the catalogue is regenerated
- **THEN** `fruits/banana` appears in the catalogue and can be chosen without any other code change

#### Scenario: Old artwork is gone
- **WHEN** the catalogue is loaded after this change
- **THEN** none of the 51 drawings formerly under `assets/svg/questions/` are offered or printed

### Requirement: Categories and drawings have stable ids
Each library folder SHALL be a category whose id is the folder name (e.g. `fruits`). Each drawing SHALL have the id `<category>/<drawing>` (e.g. `vegetables/carrot`). Both kinds of id SHALL be accepted wherever a picture choice is stored. Each SHALL carry a human-readable label.

#### Scenario: Category id
- **WHEN** a client asks for the catalogue
- **THEN** it lists each of the 19 library categories with its id, label and the drawings it holds

#### Scenario: Drawing id
- **WHEN** a stored picture choice is `vegetables/carrot`
- **THEN** it is accepted as known and always resolves to the carrot drawing

#### Scenario: Unknown id is rejected
- **WHEN** a template is saved with the picture choice `fruits/dragonfruit` and no such drawing exists
- **THEN** the save is rejected with a message naming the unknown picture

### Requirement: Old theme ids remain valid as aliases
Each of the 11 old theme ids (`fruits`, `vegetables`, `animals`, `pets`, `vehicles`, `street-furniture`, `buildings`, `clothing`, `flowers-trees`, `classroom-objects`, `mixed`) SHALL stay accepted. Each SHALL resolve to a fixed, non-empty set of new-library drawings. Stored templates SHALL need no data migration.

#### Scenario: Stored question template using an old id
- **WHEN** one of the existing question templates with `svgThemeIds: ["fruits"]` is validated and rendered
- **THEN** it validates and its pictures are drawn from the new-library fruits

#### Scenario: Old id with a different new name
- **WHEN** a template uses the old id `vehicles`
- **THEN** it resolves to drawings from the `transport` category

### Requirement: Category choice picks a drawing deterministically
When a picture choice is a category or an alias, the system SHALL choose one drawing from it using the question seed. The same seed SHALL always give the same drawing, so regenerating a sheet reproduces its artwork.

#### Scenario: Regenerated sheet keeps its pictures
- **WHEN** the same template is resolved twice with the same seed and the category choice `animals`
- **THEN** both resolutions use the same animal drawing

#### Scenario: Different seeds vary the drawing
- **WHEN** the template is resolved with many different seeds
- **THEN** more than one drawing from the category is used across them

### Requirement: Artwork files are read and served safely
The system SHALL read or serve only files that appear in the catalogue, by catalogue id, and never a client-supplied path. Every catalogued drawing SHALL pass the existing SVG safety rules: no scripts, event handlers, external references or foreignObject, and a declared viewBox. Library files SHALL be served read-only so the authoring UI can show thumbnails.

#### Scenario: Path traversal is refused
- **WHEN** a request asks for a drawing whose id contains `..` or a path not in the catalogue
- **THEN** no file is read and the request fails as not found

#### Scenario: Thumbnail available
- **WHEN** the authoring UI requests the image for `school/slate`
- **THEN** the SVG is returned with an SVG content type

#### Scenario: Unsafe drawing blocks the catalogue build
- **WHEN** a drawing in the library contains a script element
- **THEN** generating the catalogue fails and names that file
