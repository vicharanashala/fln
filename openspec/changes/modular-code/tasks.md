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

## 3. Packages: one band rule, and a public way in

- [ ] 3.1 Add the `exports` list to `packages/domain/package.json`, and confirm the domain and API tests pass
- [ ] 3.2 Add `@fln/domain` to `apps/web/package.json` with the lock file, and confirm `npm ci` passes
- [ ] 3.3 Import `@fln/domain/printedSheet` in `screens/PrintSheets.tsx`, and confirm the web build passes
- [ ] 3.4 Use `bandFromScore` for `bandOf` in `lib.ts`, and confirm `lib.test.ts` passes unchanged
- [ ] 3.5 Verify: `npm run check` and both builds pass, and the printed QR code and the live band look the same in Chrome

## 4. Tooling: check modularity every time

- [ ] 4.1 Write `scripts/check-modules.ts` for every rule in the spec, and confirm it passes on the code
- [ ] 4.2 Add it and its test to `check` in the root `package.json`, and confirm the module check runs
- [ ] 4.3 Write `scripts/check-modules.test.ts` with a passing and a failing example of every rule, and confirm it passes
- [ ] 4.4 Verify: `npm run check` passes, and a deliberate bad import makes it fail with a clear message
