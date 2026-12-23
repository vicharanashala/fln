# Proposal

## Why

Modular code is a hard rule for FLN v2, but nothing checks it. A review of every import found four places that break it, so a change to one part can break another without anyone noticing.

## What Changes

- Add a module check to `npm run check`. It fails when parts of the code import each other in a way that is not allowed.
- Fix the four places that break the rule today:
  1. Four screens import from `App.tsx`, which imports those screens. They depend on each other in a circle.
  2. The print screen reaches into the inside of `packages/domain`.
  3. The rule for Emerging, Developing and Secure is written twice: in `packages/domain` and in the web app.
  4. The text-size rule sits in the file that reads student lists.

Nothing changes for teachers or children.

Out of scope: reorganising the API and web app into feature folders, splitting files only because they are long, and the class names that are still written in several places.

Board task: P1-14.

## Capabilities

### New Capabilities

- `code-modularity`: which parts of the code may depend on which, and the check that enforces it.

### Modified Capabilities

None.

## Impact

- Web app: `App.tsx`, four screens, `lib.ts`, `csv.ts` and its test.
- Packages: the `package.json` of `packages/domain` and of `apps/web`.
- Tooling: a new check script and the root `package.json`.
- No new third-party dependency, no database change and no change to any API route.
