# Tasks

Each numbered group is one pull request. Each box is one commit, except the boxes marked "verify".

## 1. Web: break the circle through App.tsx

- [ ] 1.1 Create `apps/web/src/navigation.ts` with `go`, and confirm the type check passes
- [ ] 1.2 Import `go` from `navigation` in `screens/Classes.tsx`, and confirm the type check passes
- [ ] 1.3 Import `go` from `navigation` in `screens/ImportCard.tsx`, and confirm the type check passes
- [ ] 1.4 Import `go` from `navigation` in `screens/Mark.tsx`, and confirm the type check passes
- [ ] 1.5 Import `go` from `navigation` in `screens/PrintSheets.tsx`, and confirm the type check passes
- [ ] 1.6 Remove `go` from `App.tsx` and import it, and confirm no screen imports `App`
- [ ] 1.7 Verify: `npm run check` and the web build pass, and printing, marking, and opening and importing a class reach the same screens in Chrome

## 2. Web: give the text size its own file

- [ ] 2.1 Create `apps/web/src/textSize.ts` with `nextFontSize`, and confirm the type check passes
- [ ] 2.2 Import it from `textSize` in `App.tsx`, and confirm the type check passes
- [ ] 2.3 Remove `nextFontSize` from `csv.ts`, and confirm only `csv.test.ts` still imports it from there
- [ ] 2.4 Move the text-size test out of `csv.test.ts`, and confirm the other tests in it pass
- [ ] 2.5 Add the moved test as `textSize.test.ts`, and confirm it passes
- [ ] 2.6 Verify: `npm run check` passes, and A−, A and A+ work in Chrome

## 3. API: free the question import from the route

- [ ] 3.1 Create `services/questionFields.ts` with `readFields`, its type and `svgProblem`, and confirm the type check passes
- [ ] 3.2 Use it in `routes/content.ts` and remove the old copy, and confirm the admin tests pass
- [ ] 3.3 Use it in `importQuestions.ts`, and confirm the import tests pass
- [ ] 3.4 Verify: `npm run check` and the API build pass

## 4. Packages: one band rule, and a public way in

- [ ] 4.1 Add the `exports` list to `packages/domain/package.json`, and confirm the domain and API tests pass
- [ ] 4.2 Add `@fln/domain` to `apps/web/package.json` with the lock file, and confirm `npm ci` passes
- [ ] 4.3 Import `@fln/domain/printedSheet` in `screens/PrintSheets.tsx`, and confirm the web build passes
- [ ] 4.4 Use `bandFromScore` for `bandOf` in `lib.ts`, and confirm `lib.test.ts` passes unchanged
- [ ] 4.5 Verify: `npm run check` and both builds pass, and the printed QR code and the live band look the same in Chrome

## 5. Tooling: check modularity every time

- [ ] 5.1 Write `scripts/check-modules.ts` for every rule in the spec, and confirm it passes on the code
- [ ] 5.2 Add it and its test to `check` in the root `package.json`, and confirm the module check runs
- [ ] 5.3 Write `scripts/check-modules.test.ts` with a passing and a failing example of every rule, and confirm it passes
- [ ] 5.4 Verify: `npm run check` passes, and a deliberate bad import makes it fail with a clear message
