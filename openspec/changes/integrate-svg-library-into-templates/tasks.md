# Tasks

## 1. Bring the SVG library into the branch

- [x] 1.1 Commit the in-progress Template Builder changes on `feat/template-builder-v2` (and the `openspec/` setup as its own commit). Verify `git status` shows a clean tree apart from this change's planning files.
- [x] 1.2 Merge `origin/svg` into `feat/template-builder-v2`. Verify the merge adds only `svg-library/**` (`git diff --stat HEAD~1 -- . ':!svg-library'` is empty) and that `svg-library/` has 276 SVGs in 17 folders.

## 2. Printable SVG parser (picture-printing)

- [x] 2.1 In `backend/src/svgPdf.ts`:
  - map near-black paint to `ink` and white to `paper`
  - change `SvgShape.fill`/`stroke` to `'ink' | 'paper' | null`
  - refuse any other colour with `UnsupportedSvgError`
  - skip `<title>`/`<desc>` text

  Verify with new cases in `backend/tests/svg-pdf.test.ts` (`npm run test:svg-pdf`).
- [x] 2.2 Parse `transform` (`translate`, `rotate` with and without centre, `scale`, `matrix`) into a matrix composed down the group stack, stored per shape. Verify with tests for nested group and rotate-about-point cases.
- [x] 2.3 Collect `<defs>`/`<clipPath id>` shapes without drawing them, attach `clip-path="url(#id)"` to shapes and groups, and read `stroke-dasharray`. Verify with tests on a clipped-stripes fixture and a dashed-line fixture.
- [x] 2.4 Extend the existing shared `drawSimpleSvg(page, parsed, x, yTop, size)` in `svgPdf.ts` (both writers already call it, so no new helper was needed). It applies the matrix, clip, white or black paint, dashes and scaled stroke width inside a graphics-state push and pop. Switch `layoutTemplatePdf.ts` and `paperGenerator.ts` to use it. Verify that `npm run test:svg-pdf`, `npm run test:layout-templates` and `npm run test:concept-worksheet` pass.

## 3. Picture catalogue (picture-library)

- [x] 3.1 Add `scripts/build-svg-catalog.ts` and the npm script `build:svg-catalog`. The script:
  - walks `svg-library/`
  - validates each file with `validateSvgMarkup` and `parseSimpleSvg`
  - takes labels from `<title>`
  - writes `svg-library/manifest.json`, failing with the file name on any bad drawing

  Verify it generates 17 categories and 276 drawings, and fails on a temporary fixture with a `<script>`.
- [x] 3.2 Rewrite `backend/src/svgAssetCatalog.ts`:
  - read `svg-library/manifest.json` (`SVG_LIBRARY_DIR` override)
  - support category ids, `category/drawing` ids and the `LEGACY_THEME_ALIASES` table from design D3
  - add `expandPictureChoice`
  - keep the `pickVariant`/`isKnownThemeId`/`listThemes` signatures
  - make `readVariantSvg` accept only manifest files

  Verify with a rewritten `backend/tests/svg-asset-catalog.test.ts` that covers:
  - every id kind resolves
  - every alias expands to existing drawings
  - the pick is deterministic per seed and varies across seeds
  - `..` and unknown ids are refused
- [x] 3.3 Add the library-wide print check to `svg-asset-catalog.test.ts`: every catalogued drawing parses and draws into a pdf-lib page with no fallback. Verify it passes for all 276.
- [x] 3.4 Add `backend/src/routes/svgLibrary.ts` (`GET /api/svg-library/:category/:drawing.svg`, lookup by manifest id, `image/svg+xml`, cache headers, 404 otherwise) and register it in `backend/src/index.ts`. Verify with a route test for 200, unknown id, and `..` traversal, and with curl against the dev server for `school/slate`.
- [x] 3.5 Delete `frontend/public/assets/svg/questions/`, and remove or adjust code and docs that point at it (for example the `svgAssetCatalog.ts` header and `extractQuestionBankSvgs.ts` comments). Verify `grep -r "assets/svg/questions"` over `backend/src`, `frontend/src`, `scripts` and `docs` returns nothing live.
- [x] 3.6 Add a CI check that `build:svg-catalog` output matches the committed manifest (wire it into `scripts/ci/pr-checks.sh`). Document the "add a drawing" steps in `svg-library/README.md`. Verify the check fails when one SVG is added without regenerating.

## 4. Template engine and authoring API (template-picture-selection)

- [x] 4.1 Add the optional `excludedDrawingIds` to the layout-template Picture variable type (backend and the route's save and update validation). Update `layoutTemplateEngine.ts`:
  - Picture variables resolve through `expandPictureChoice` minus the exclusions, picking the entry and then the drawing by seed, with one drawing per variable per question
  - validation accepts category, drawing and alias ids, and rejects with author-readable messages: no entries, unknown ids, unknown excluded ids, and a category with every drawing excluded

  Verify with new cases in `backend/tests/layout-templates.test.ts`:
  - an excluded drawing never appears across 500 seeds
  - multiple categories with exclusions
  - same drawing in two blocks
  - a template with no exclusions behaves as before
  - each error case
- [x] 4.2 Replace `svgThemes` in the `/api/layout-templates` catalogue with `pictureCatalog` (categories, drawings, aliases) per design D5. Keep `/api/question-templates` returning `svgThemes` derived from categories and aliases. Verify with a route test or curl showing both payloads, and confirm the 14 stored `fruits` question templates still validate via `npm run test:template-renderer`.
- [x] 4.3 Update `seedBalvatikaQuestionTemplates.ts` theme filtering and any test fixtures that pin old file names (`concept-worksheet`, `observation-sheet-with-worksheet`, `questionTemplateRenderer.test`). Verify that `npm run test:concept-worksheet`, `test:observation-sheet-with-worksheet`, `test:seed-balvatika` and `test:template-renderer` pass.

## 5. Template Builder picker (template-picture-selection)

- [x] 5.1 Update `frontend/src/components/panels/templateBuilder/types.ts` for `pictureCatalog` and `excludedDrawingIds`, and add a `PicturePicker` component with:
  - category chips showing "n of total"
  - a thumbnail grid per chosen category, all ticked at first
  - Select all / Clear all and a filter box
  - unticking that writes `excludedDrawingIds`
  - removing a category that also drops its exclusions
  - stored alias and single-drawing ids shown as described in design D6

  Verify that `npm run lint` passes.
- [x] 5.2 Use `PicturePicker` in `VariablesEditor.tsx`, default new Picture variables to `fruits` (all ticked), and keep `starters.ts` ids working. Verify in the running app (superadmin, Template Builder) that:
  - ticking Animals shows all 23 drawings ticked
  - unticking shark and saving shows "22 of 23", and the shark never appears across 20+ preview refreshes
  - a second template using Animals still includes the shark
  - Clear all in a category blocks saving with the "no pictures left" message
  - a starter using `vehicles` previews a transport drawing
- [x] 5.3 Check `QuestionTemplatePanel.tsx` still lists themes from the derived `svgThemes`. Verify in the running app that the theme chips appear and saving a template with `transport` succeeds.

## 6. End-to-end verification

- [x] 6.1 In the running app, build a layout template using each of: a full category, a category with some drawings unticked, an old alias and two categories together. Approve it, generate a concept worksheet PDF, and confirm the drawings print as drawn (white fills hide lines; rotated, clipped and dashed parts are correct). Check at least `fruits/watermelon`, `sports/football` and `animals/bee`.
  - Result: a level 19 sheet (15 questions from 5 layouts, printed through `generateQuestionsFromLayouts` and `renderWorksheetPdf` with no student records) printed every drawing as drawn. No unticked drawing (shark, octopus, kiwi) was picked, and `vehicles` printed transport drawings. The UI check in the running app (task 5.2) covered saving and approving.
- [x] 6.2 Render a side-by-side review page (browser SVG vs PDF render) for the 12 clipped and 6 matrix-transform drawings, and record any mismatch. Compare a 20-question sheet's PDF size before and after and note it for the PR.
  - Result: browser and PDF renders matched for all 12 clipped drawings plus `numbers-counting/dice` (the matrix-transform file) and 3 others. A 20-question sheet (100 pictures) is 46.5 KB before and 81.6 KB after.

## Workflow follow-up

- Open a PR from `feat/template-builder-v2` to `vicharanashala/fln` after review (authored only under the user's name).
- Run `openspec-sync-specs` / `openspec-archive-change` once merged.
