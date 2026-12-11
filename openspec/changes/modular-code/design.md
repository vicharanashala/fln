# Design

## Context

See proposal.md for why. The API is already split into routes and services, and the web app into screens. The packages import nothing from the apps. The problems are a few links between these parts, not the structure as a whole.

## Goals / Non-Goals

**Goals:**
- Remove the five wrong links with small moves.
- Make the rule automatic, so that it does not depend on memory.

**Non-Goals:**
- Feature folders. The parity work of phase P2 uses today's paths, so moving every file now adds risk and fixes none of the five problems.
- A ban on one screen using another. `TopicSelect` and `LegacyNote` are shared pieces of screens, and board task P2-07 names the path of `LegacyNote`. A circle between screens is still caught.

## Decisions

### A script does the checking

`scripts/check-modules.ts` reads the imports and runs inside `npm run check`, like `scripts/check-levels.ts`. Decision D16 already chose a tested script over a lint rule for Tenali v2. The alternative, an ESLint plugin, adds a dependency.

The checking rules are functions that take a list of files and imports, so the tests use small made-up examples. Paths use `/` on every system, because Windows writes them with `\`.

### The check comes last

The check fails on today's code. The fixes are merged first, so `rebuild/v2` stays green. No list of allowed exceptions is needed.

### Where each piece moves

| Problem | Move | Files that use it |
|---|---|---|
| Circle through `App.tsx` | `go` to `apps/web/src/navigation.ts` | `App.tsx`, `Classes`, `ImportCard`, `Mark`, `PrintSheets` |
| Text size in `csv.ts` | `nextFontSize` to `apps/web/src/textSize.ts` | `App.tsx`, `csv.test.ts` |
| Import depends on a route | `readFields`, its type and `svgProblem` to `apps/api/src/services/questionFields.ts` | `routes/content.ts`, `importQuestions.ts` |
| Print screen reaches inside the package | public entry `@fln/domain/printedSheet` | `PrintSheets` |
| Band rule written twice | public entry `@fln/domain/bands` | `lib.ts`, which `Mark` and `lib.test.ts` use |

### Two small public entries for the browser

The main entry of `packages/domain` also loads Node-only image code, so the web app cannot use it. `package.json` gains an `exports` list with the main entry, `./bands` and `./printedSheet`. Neither of those two files imports anything. A separate package was considered, but two small files do not need one.

## Risks / Trade-offs

- [The stricter `exports` list blocks an import that works today] → A search found no import of any other path inside the package. The full check and both builds confirm it.
- [`bandFromScore` refuses a score outside 0 to 5, while the web copy accepts any number] → A sheet always has five marks, so the score stays in range. The existing test of all six scores stays unchanged.
- [Between the commits that move `nextFontSize`, one test imports the old place] → The test commits close the group, and the check runs on the finished pull request.
- [Two pull requests change the same file] → They go one after the other.

## Migration Plan

Five pull requests, in the order of tasks.md. Each can be undone alone with a revert, newest first. There is no data to migrate.
