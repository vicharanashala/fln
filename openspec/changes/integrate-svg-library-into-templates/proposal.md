# Proposal

## Why

We now have 276 approved black-and-white SVG drawings in 19 categories, kept on the `svg` branch under `svg-library/`. The worksheet templating system (the Template Builder's Pictures block and the question-template pipeline) still draws from an older set of 51 drawings in 11 themes under `frontend/public/assets/svg/questions/`. Worksheets can't use the new drawings until the two are connected. The older set is also smaller, in a different style, and doesn't follow the print style guide.

## What Changes

- Bring the `svg` branch into `feat/template-builder-v2` so `svg-library/` sits in the same tree as the templating code.
- Make `svg-library/` the only source of picture artwork. A script generates a manifest from the folder, so adding an approved drawing needs no code change.
- The picture catalogue offers two kinds of choice:
  - **a category** (e.g. `fruits`), where one drawing from that category is chosen per question, deterministically from the seed (as today)
  - **an exact drawing** (e.g. `vegetables/carrot`), which always uses that drawing. This id is accepted in stored data, but the builder picks by category with unticks, as described below.
- **BREAKING (artwork only):** remove the 51 old drawings and their manifest. Each of the 11 old theme ids (`fruits`, `vehicles`, `pets`, `mixed`, ...) becomes an alias for new-library drawings. Templates that store old ids keep validating and generating, but they print the new drawings.
- The Template Builder's Picture variable gets a category picker:
  - choosing a category shows every drawing in it as a thumbnail, all ticked
  - the superadmin unticks any drawings they don't want
  - the unticks are saved on that template's Picture variable only
  - every ticked drawing is used
- The PDF renderer learns the SVG features the new library uses: near-black and white paint, `transform`, `<title>`/`<desc>`, `<defs>`/`clipPath` and `stroke-dasharray`. Library drawings then print as drawn, not as fallback circles or a stopped sheet.
- A check runs over every drawing in `svg-library/` and fails the build if any drawing cannot be catalogued, served or printed.

## Capabilities

### New Capabilities
- `worksheet-pictures/picture-library`: the catalogue of printable picture artwork. Covers the source folder, categories and drawing ids, legacy theme aliases, deterministic choice, safe file access and serving.
- `worksheet-pictures/template-picture-selection`: how a template author chooses picture categories for a Picture variable, reviews every drawing in them and unticks drawings to exclude them from that template, and how those choices resolve into a previewed question.
- `worksheet-pictures/picture-printing`: how a chosen drawing is drawn into a worksheet PDF faithfully, including the SVG features it must support and how it fails.

### Modified Capabilities
- None. The repository has no main specs yet.

## Impact

- **Branch:** merge `origin/svg` (adds only `svg-library/`, 278 files) into `feat/template-builder-v2`.
- **Backend:**
  - `src/svgAssetCatalog.ts` (rewritten around the library and aliases)
  - `src/svgPdf.ts` (parser extended)
  - `src/layoutTemplatePdf.ts`, `src/paperGenerator.ts` (draw white fills, transforms and clips)
  - `src/services/layoutTemplateEngine.ts` (category or exact-drawing resolution)
  - `src/routes/layoutTemplates.ts` (catalogue payload with drawings)
  - a static route for library files
  - `src/types/questionTemplateParams.ts` and `src/services/questionTemplateRenderer.ts` (nouns for new categories)
  - `src/seedBalvatikaQuestionTemplates.ts` (theme validation)
- **Frontend:**
  - `components/panels/templateBuilder/VariablesEditor.tsx` (new picker), `types.ts`, `starters.ts`
  - `components/panels/QuestionTemplatePanel.tsx` (theme chips use the new catalogue)
- **Assets:** delete `frontend/public/assets/svg/questions/*` (51 SVGs and the manifest). Add a generated `svg-library/manifest.json`.
- **Tests:**
  - `backend/tests/svg-asset-catalog.test.ts` and `backend/tests/layout-templates.test.ts` (rewritten for the new catalogue)
  - `backend/tests/concept-worksheet.test.ts`, `backend/tests/observation-sheet-with-worksheet.test.ts` and `backend/src/services/questionTemplateRenderer.test.ts` (updated where they name old files)
  - new library-wide print check
- **Data:** no migration. The live database has 14 `questionTemplates` that reference the old theme id `fruits`; aliases cover them. `layoutTemplates` is empty, and generated questions store no artwork file names.
- **Out of scope:**
  - the legacy hand-drawn `frontend/src/components/SvgLibraryResolver.tsx`
  - the `legacy-question-bank` SVG extracts
  - drawings the library README lists but doesn't have yet (e.g. `people/`, potato, banana)
