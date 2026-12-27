# Design

## Context

- **Picture catalogue.** All pictures come from `backend/src/svgAssetCatalog.ts`. It reads `frontend/public/assets/svg/questions/manifest.json` (11 themes, 51 drawings, `viewBox 0 0 64 64`). Its callers are:
  - the layout-template engine (`layoutTemplateEngine.ts`, picture blocks)
  - the question-template renderer (`questionTemplateRenderer.ts` → `worksheetContent.ts`, `svgVariant`)
  - both PDF writers (`layoutTemplatePdf.ts` and `paperGenerator.ts`)
  - the authoring routes (`routes/layoutTemplates.ts`, `routes/questionTemplates.ts`)
- **Stored picture choices.** Templates store theme ids only (`variables[].themeIds` on layout templates, `svgThemeIds` on question templates). The drawing is picked at render time with `pickVariant(themeId, seed)`, so stored data holds no file names. Live data: 14 question templates use `fruits`, and there are 0 layout templates.
- **PDF parser.** Both PDF writers use `svgPdf.ts::parseSimpleSvg`. It accepts `svg`, `g`, `path`, `circle`, `ellipse` and `rect`, and only black-or-none paint.
- **New library profile.** All 276 drawings use `viewBox 0 0 512 512`. They use:
  - stroke and fill `#1A1A1A`, with fill `#FFFFFF` used to hide lines behind a shape
  - 353 `transform`s (translate, rotate, matrix)
  - `<title>` and `<desc>`
  - `<defs>`/`<clipPath>` in 12 files
  - `stroke-dasharray` in 11 files

  Today every one of them fails `parseSimpleSvg`: layout PDFs fall back to circles, and paper generation stops with an error.
- **File names.** File basenames are unique across categories, but ids still carry the category for readability.
- **Static serving.** The backend serves `/worksheets` and `/output` statically. `WORKSHEET_ASSETS_DIR` relocates frontend assets in production.

## Goals / Non-Goals

**Goals:**
- One artwork source (`svg-library/`), one catalogue module, and one parser shared by preview and both PDF paths.
- Keep the stored-data contract: plain strings in the existing `themeIds` and `svgThemeIds` fields. Nothing to migrate.
- A build-time check proves every drawing can be catalogued, served and printed.

**Non-Goals:**
- Changing question wording. `SUBJECT_NOUNS` and `SUBJECT_CATEGORIES` (the text noun such as "mangoes") stay as they are.
- Colour artwork, user uploads, or editing drawings in the app.
- Reworking the legacy `SvgLibraryResolver.tsx` or the `legacy-question-bank` extracts.

## Decisions

### D1. Keep `svg-library/` at the repo root as the source, and generate `svg-library/manifest.json` from it
- **How:** a script `scripts/build-svg-catalog.ts` walks `svg-library/<category>/*.svg`. For each drawing it:
  - validates the file with `validateSvgMarkup` and `parseSimpleSvg`
  - takes the label from `<title>`, falling back to the title-cased filename
  - writes `{ version, categories: [{ id, label, drawings: [{ id, label, file }] }] }`

  The manifest is committed, and a check fails CI if it is out of date.
- **Alternative considered:** copy the files into `frontend/public/assets/svg/...`. Rejected: two copies of every drawing would drift, and the approval workflow already commits into `svg-library/`.
- **Alternative considered:** scan the folder at runtime. Rejected: an unprintable drawing would only fail on a live request, not at build time.

### D2. One id space: category, drawing and alias, all stored in the existing fields
- **Ids:**
  - a category is `fruits`
  - a drawing is `fruits/apple`
  - an alias is one of the 11 old ids, defined in a small `LEGACY_THEME_ALIASES` table
- **Lookup:** `isKnownThemeId` accepts all three. A new `expandPictureChoice(id)` returns the candidate drawings (a whole category, a single drawing, or an alias set).
- **Choosing a drawing:** `pickVariant(id, seed)` keeps its signature and its deterministic hash. It now picks from the expanded candidates. `SvgThemeVariant` becomes `{ variantId: "<category>/<drawing>", file: "<category>/<drawing>.svg" }`. Callers that cache by `variant.file` keep working.
- **Alternative considered:** a new structured field, e.g. `{ kind, id }`. Rejected: it needs a data migration and validation changes in two routes, for no gain over a `/` in the string.
- **Per-template exclusions:** a layout-template Picture variable gains an optional `excludedDrawingIds: string[]` next to `themeIds`. Resolution works like this:
  1. expand each entry in `themeIds`
  2. remove the excluded drawings
  3. pick a non-empty entry by seed, then a drawing within it by seed

  An entry left with no drawings is a validation error. A missing field means no exclusions, so existing templates behave exactly as before.
- **Why an exclusion list:** storing what's excluded, not the ticked list, keeps "all ticked" the default. It also means a drawing newly approved into a category becomes available automatically.
- **Scope of exclusions:** they live only on layout templates (the Template Builder). Question templates keep plain `svgThemeIds`.
- **Alternatives considered:**
  - storing the full ticked list: rejected, because new drawings would never appear without re-editing every template
  - a global exclusion list: rejected by the user, who wants exclusions per template

### D3. Legacy alias table
The old ids where `id === new category` (`fruits`, `vegetables`, `animals`, `clothing`) resolve to that category. The rest map as follows:

| Old id | Resolves to |
|---|---|
| `vehicles` | the `transport` category |
| `flowers-trees` | the `flowers-plants` category |
| `mixed` | the `shapes-colors` category |
| `classroom-objects` | the `stationery` category plus `school/book` and `school/slate` |
| `pets` | `animals/cat`, `animals/fish`, `birds/parrot`, `birds/hen` |
| `buildings` | `household/house`, `household/hut`, `school/school-building`, `household/igloo`, `household/tent` |
| `street-furniture` | `household/lamp`, `household/light-bulb`, `nature-environment/windmill`, `nature-environment/well` |

The library has no dog, and nothing like the street items old themes had, so `pets` and `street-furniture` are best-effort. Aliases are accepted on input and shown, but the new builder never offers them as choices. A unit test checks that every alias expands to at least one existing drawing.

### D4. Serve the library read-only by id
- **How:** add a `GET /api/svg-library/:category/:drawing.svg` route, registered in a new `routes/svgLibrary.ts` per the ADR. It looks the id up in the manifest and streams the file with `image/svg+xml` and long cache headers. Unknown ids return 404.
- **Why a route:** it does not expose the folder through `express.static`, so ids are the only way in. It also works the same in dev (Vite proxies `/api`) and production.
- **Location:** an `SVG_LIBRARY_DIR` environment variable overrides the folder location. The default is `<repo>/svg-library`, resolved like the existing `__dirname_esm` pattern.

### D5. Catalogue payload for the builder
- **How:** the `/api/layout-templates` catalogue response replaces `svgThemes` with `pictureCatalog: { categories: [{ id, label, sampleDrawingId, drawings: [{ id, label }] }], aliases: [{ id, label }] }`, about 276 entries and roughly 15 KB. The client builds thumbnail URLs from ids.
- **Question Template panel:** it keeps `svgThemes`, now derived as categories plus aliases, so its chips still work. Giving it the full picker is a follow-up.

### D6. Builder picker UI
- **How:** in `VariablesEditor.tsx`, the picture chips become a `PicturePicker` component. It has:
  - **category chips**, each showing "n of total" once chosen. Choosing a category adds it to `themeIds` with nothing excluded.
  - **a thumbnail grid for each chosen category**, listing every drawing with a tick box (all ticked at first), plus Select all and Clear all buttons and a filter box that narrows the visible thumbnails by label. Unticking adds the drawing's id to `excludedDrawingIds`, and re-ticking removes it.
  - **removing a category** drops it from `themeIds` and drops its exclusions too.

  Thumbnails are lazy `<img>` tags pointing at the D4 route, so a 49-drawing category (household) loads quickly.
- **Stored ids the grid doesn't offer:**
  - alias ids such as `vehicles` are shown as the grid of their alias set
  - single-drawing ids are shown as a one-drawing chip with a remove button

  Both still resolve, but the picker never creates either kind.
- **Defaults:** `starters.ts` keeps its ids, which are still valid as aliases or categories. New Picture variables default to the `fruits` category, all ticked.
- **Placement (decided during implementation):** the variables column is 220px wide, too narrow for a thumbnail grid. So the column shows compact chips ("Animals 22/23") and a "Choose pictures" button. The button opens a near-full-screen dialog with the categories as a list on the left and the grid filling the rest. The tick and untick rules live in `pictureChoice.ts`, separate from the UI, so they can be unit-tested.

### D7. Extend `parseSimpleSvg` and the drawing code, not pre-flatten the files
- **Paint:** `#1A1A1A` and other near-black greys (luma < 0.2) become `ink`. `#FFFFFF` and `white` become `paper`. `SvgShape.fill` and `SvgShape.stroke` change from boolean to `'ink' | 'paper' | null`.
- **Transforms:** `transform` is parsed into a 2D matrix and concatenated down the group stack. Each shape carries its final matrix, and the writers apply it with a graphics-state push and the transformation-matrix operator before `drawSvgPath`.
- **Clipping:** `<defs>` contents are collected rather than drawn. `<clipPath id>` shapes are stored by id. A `clip-path="url(#id)"` on a shape or group attaches the clip, and it is applied with the clip operator inside the same graphics state.
- **Dashes:** `stroke-dasharray` goes to `borderDashArray`.
- **Ignored elements:** the text of `<title>` and `<desc>` is skipped.
- **Why:** keeping the approved files as authored means the review artwork is byte-for-byte what prints. Pre-flattening with an external tool would add a dependency and a second artefact to keep in sync.
- **Scope:** the extended parser is shared, so `paperGenerator.ts` and `layoutTemplatePdf.ts` both gain support from one change. Their draw loops move into one shared `drawParsedSvg(page, parsed, box)` helper in `svgPdf.ts`.

### D8. Remove the old artwork in the same change
- **How:** delete `frontend/public/assets/svg/questions/` and rewrite `svg-asset-catalog.test.ts` around the new manifest. Tests that pinned old file names (`concept-worksheet`, `observation-sheet-with-worksheet`, `questionTemplateRenderer.test`, `layout-templates.test`) now assert on ids from the new library.
- **Rollback:** reverting the commit restores the folder. Stored data is unaffected either way.

## Risks / Trade-offs

- **[Risk] Text and picture can disagree.** Question text nouns come from `SUBJECT_NOUNS` ("mangoes") while the picture may be an apple. This is already true today, and exact drawings make it more visible. → Out of scope here (Non-Goal). Recorded as a follow-up to take the noun from the chosen drawing's label.
- **[Risk] Clip and transform support in pdf-lib may differ from browser rendering in edge cases.** → The library-wide print check renders every drawing. For the 12 clipped and 6 matrix files, a visual review page (PNG via headless Chrome, side by side with the browser render) is produced once during implementation.
- **[Risk] Larger drawings make PDFs heavier.** 512-unit paths with many shapes, repeated up to 20 times on a sheet. → Parse each file once per document (existing cache). Measure the PDF size of a 20-question sheet before and after, and record the number in the PR.
- **[Risk] Weak alias matches.** `pets` (no dog) and `street-furniture` map poorly. → Both are unused in live data. They're documented in the alias table and easy to change later without touching stored data.
- **[Trade-off] Committed manifest instead of runtime scan.** A drawing added without regenerating the manifest isn't visible. → A CI check compares the generated manifest with the committed one, and the approval workflow adds the `npm run build:svg-catalog` step.
- **[Risk] Merging `origin/svg` into a branch with uncommitted work.** → The merge only adds `svg-library/**`, which no local change touches. Commit or stash the current Template Builder edits first anyway, so the merge is a clean, separate commit.

## Migration Plan

1. Commit the in-progress Template Builder work, then merge `origin/svg` into `feat/template-builder-v2`.
2. Land catalogue, parser and route changes together with the asset deletion. No database migration is needed.
3. Verify with the live database: the 14 `fruits` question templates validate and render, and a layout template using each old id saves and previews.
4. **Rollback:** revert the change commits. Stored ids remain valid under the old catalogue for the 11 old ids. Any newly saved category or drawing ids, such as `transport` or `fruits/apple`, would then fail validation until re-applied.

## Open Questions

- Should the Question Template panel later get the same picker (D5 keeps chips for now)? This doesn't affect this change's tasks.
- Should `pets` and `street-furniture` be retired once new drawings (a dog, a streetlight) are approved? The alias table can change at any time.
