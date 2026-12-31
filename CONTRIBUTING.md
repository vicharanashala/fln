# Contributing to FLN v2

How to go from a fresh copy of the code to a merged pull request. FLN v2 lives on the branch `rebuild/v2`; `main` is the old app and is not changed here.

On Windows, run every command in Git Bash, which comes with Git.

## The rules in short

These are the 17 rules on the board's Rules tab. Each is explained further down.

1. **Tasks live on the board.** We do not use GitHub issues. Only Jinal mam edits the board.
2. **No screenshots.** The board and the project document say what is going on.
3. **New work goes into version 2:** FLN v2 here, Tenali v2 in its own repository.
4. **One file, one commit.** A pull request has at most 10 commits.
5. **Tests on every commit, and again after every merge.** At least 80% of lines are covered.
6. **Code anyone can understand.** One file, one purpose; names that say what they hold.
7. **Code is modular.** This is a hard rule: changing one feature never breaks another.
8. **Only Jinal mam merges and runs server commands.** Contributors never deploy.
9. **Never write a level number in code.** Use `packages/curriculum`.
10. **No lint suppressions.** Fix the error instead.
11. **Never show made-up data as real.**
12. **Never commit a secret.**
13. **Use a scratch database on your computer.**
14. **Do not touch the live paths.**
15. **English only for now**, written so that it can be translated later.
16. **Follow the content rules for FLN.**
17. **Privacy:** anonymous ids only in anything that measures use.

## Before you start

You need:
- Git
- Node 26, the long-term support version the team uses (`node -v`)
- the GitHub command line tool, logged in (`gh auth login`)
- a task on the [version 2 board](https://claude.ai/artifact/Fp9wiJKrPtgK4T4hhMk6pK). Each has an id such as `P2-06` and says when it is done

## Set up, once

```bash
git clone https://github.com/vicharanashala/fln.git
cd fln
git checkout rebuild/v2
npm install
npm run check
```

`npm run check` runs the type check, lint, all tests, the level-number check and the deploy test. It needs no database of your own: the tests download and start a temporary MongoDB. If that download fails and MongoDB is installed, use `MONGOMS_SYSTEM_BINARY=$(which mongod) npm run check`.

If you may not push to `vicharanashala/fln`, make a fork and add it:

```bash
gh repo fork --remote --remote-name fork
```

## Run the app

You need a MongoDB for this: one on your computer, or your own free cloud one. Use a scratch database, never the real `fln_v2`. **Always set `MONGODB_DB`**, because the app uses `fln_v2` when it is missing.

In the first terminal, start the API:

```bash
export JWT_SECRET=$(openssl rand -hex 32)
export MONGODB_URI=mongodb://127.0.0.1:27017
export MONGODB_DB=fln_v2_local
npm run dev -w apps/api
```

It is ready when it prints `Levels in the database: 109` and `listening on 127.0.0.1:3100`.

In a second terminal, create your login, once. Use at least 8 characters with a capital letter, a digit and a special character. The password is typed hidden, so it does not land in your shell history:

```bash
export MONGODB_URI=mongodb://127.0.0.1:27017
export MONGODB_DB=fln_v2_local
printf "Password: "; read -rs NEW_SUPERADMIN_PASSWORD; echo; export NEW_SUPERADMIN_PASSWORD
npx tsx apps/api/scripts/create-superadmin.ts you@example.org "Your Name"
unset NEW_SUPERADMIN_PASSWORD
```

Then start the web app and open http://localhost:5173 (use `localhost`, not `127.0.0.1`):

```bash
npm run dev -w apps/web
```

## Make a change

Start each task on a new branch. Its name begins with `feat`, `fix`, `docs`, `test` or `chore`:

```bash
git checkout rebuild/v2
git pull
git checkout -b feat/short-description
```

If a task needs more than half a day, ask Jinal mam to split it first.

### Plan bigger changes with OpenSpec

A new feature, or any change to shared code, starts as an OpenSpec plan in `openspec/changes/<name>/`: a proposal, a design, the specs and a task list. The rules for those plans are in `openspec/config.yaml`. The proposal names the board task and says what is out of scope. Each task in the list changes one file, so it becomes one commit, and each pull request is its own group of at most 10 files. Small fixes, such as a typo, need no plan.

The plan says how the work is done. The board still says who does it and whether it is done. Content and curriculum decisions belong to Jinal mam and Amrita ma'am, so a plan never settles them.

### One file, one commit

Every file you change gets its own commit. The only exception is `package.json` with `package-lock.json`. For example, a change to a route, a screen and a test is three commits in one pull request:

| Commit | File | Message |
|---|---|---|
| 1 | `apps/api/src/routes/worksheets.ts` | `api: send the band with each result` |
| 2 | `apps/web/src/screens/Mark.tsx` | `web: show the band colour on the Mark screen` |
| 3 | `apps/api/tests/teacher.test.ts` | `test: check the band in each result` |

Add each file by its name. Do not use `git add .`, which adds every changed file at once:

```bash
git add apps/web/src/screens/Mark.tsx
git commit -m "web: show the band colour on the Mark screen"
```

- Commit in the order the code depends on: shared packages, then the API, then the web app. The app should still start after each commit.
- Put the test commit first or last, not between the others.
- If you need more than 10 commits, split the work into two pull requests, one after the other.
- Never commit on `rebuild/v2` directly, and never force-push.

### Commit messages

The first line reads `area: what changed`, in at most 72 characters. The area is the part of the code, such as `web`, `api`, `domain`, `curriculum`, `docs` or `deploy`.

| Good | Not accepted | Why |
|---|---|---|
| `api: reject unknown school ids` | `fixed stuff` | no area, and it does not say what changed |
| `web: show the band colour` | `WIP` | unfinished work is not committed |
| `docs: explain the bands` | `Merge branch 'rebuild/v2'` | no merge commits |

The commit checker (`scripts/ci/check-commits.mjs`, task P1-05) will fail a pull request that breaks any of these rules: more than one file in a commit, more than 10 commits, a first line that is not `area: what changed` or is longer than 72 characters, `WIP`, or a merge commit.

### Your own name on your commits

Commit under your own git name and email (`git config user.name` and `git config user.email`). Do not commit as someone else. Do not add `Co-Authored-By` lines for AI tools, or notes such as "Generated with ...", to commit messages, pull requests or files. You are the author of what you push, whatever tools helped you write it.

### Update your branch

If `rebuild/v2` moved on before your first push, rebase instead of merging:

```bash
git fetch origin
git rebase origin/rebuild/v2
```

After you have pushed, a rebase would need a force-push, so ask Jinal mam before updating the branch.

## Keep the code modular

This is a hard rule: a change to one feature must not break another. Each part of the code has one job and imports only what this table allows:

| Part | Its job | May import |
|---|---|---|
| `packages/curriculum` | levels, concepts and skills | nothing else in the project |
| `packages/domain` | rules such as bands and answer matching | nothing else in the project |
| `apps/api/src/routes` | receive a request and send the answer | services, shared API files, packages |
| `apps/api/src/services` | do the work behind a route | shared API files, packages |
| `apps/web/src/screens` | one screen each | shared web files, packages |

- **A new feature gets its own folder**, `src/features/<name>/` in its app, with one public entry file, `index.ts` or `index.tsx`. Other code imports that file only, never a file deeper in the folder.
- **Write each rule and fixed list once** and use it everywhere. Do not add a second copy. Reviewers check this. A module check is coming later (task P1-14), and it will not be able to see copies.
- **Moving code must not change what the app does.** Keep the existing tests unchanged unless they import a name that moved.
- **Features never import from each other.** If two need the same code, move it to `packages/` or a shared folder.
- **The web app and the API never import from each other.** They talk only through `/api`.
- **Before you change shared code**, find everything that uses it, for example with `git grep -n bandFromScore`. Keep its name, inputs and result the same, or update every user in the same pull request.
- **Test for independence.** If removing a feature's folder and the line that loads it breaks another feature, it is not modular yet.

Some older code does not follow this yet. Do not copy it, and do not reorganise it inside another task: ask Jinal mam for a task of its own.

## File size and naming

Keep the code neat and clean. About 200 lines a file and 40 lines a function are guidelines, not limits.

- One file has one purpose. Split it when it does more than one job, not only because it is long.
- The file name says what is inside: `classes.ts`, not `helpers.ts`, `utils.ts` or `misc.ts`. No abbreviations.
- Folders are short lowercase words or camelCase. React screens are named like `ClassPage.tsx`.
- A function does one thing, and its name says what: `recordResults`, not `handle`.
- Every file starts with one or two lines saying what it is for. Other comments explain why, not what.

## Code rules

- Give numbers and texts a name instead of writing them inside the logic.
- Never write a level number in code. Import it from `packages/curriculum`. `npm run check:levels` catches a level number written in the code.
- Fix lint errors. Never add a lint suppression, in a comment or in a file.
- Never show made-up data as real. If a call fails or is empty, show a real loading, error or empty state.
- Never commit a password, key, connection string or child's personal data, in any file. `JWT_SECRET` is a random value of at least 32 characters. Passwords go in environment variables, never on the command line.
- Write new text in English only, in a way that can be translated later. Do not translate anything yet.
- Use MongoDB, Express, React and Node only (the MERN stack), in TypeScript. Ask Jinal mam before adding another technology.

### Content rules for FLN

- Five questions per concept.
- Bands: 0 to 1 right is Emerging, 2 to 3 is Developing, 4 to 5 is Secure.
- One copy of the sheet per child, with a QR code.
- The product stops at Class 3, which is level 91. Levels 92 to 109 (Class 4) move to Tenali later. Until then, leave them as they are.
- Literacy is a separate module.
- Amrita ma'am signs off Balvatika content before it is approved in the app.

### Privacy

Anything that measures use holds anonymous ids only, never personal data. A pilot in a school needs the ethics and consent decision first.

## Test your change

Test every case: normal, empty, wrong input and hostile input (such as a user of another school asking for this school's class). At least 80% of lines must be covered. A coverage gate in `npm run check` will fail below that (task P1-13).

| Code in | Put the test in | Run one test file |
|---|---|---|
| `apps/api` | `apps/api/tests/name.test.ts` | `npx tsx --test apps/api/tests/config.test.ts` |
| `apps/web` | `apps/web/src/name.test.ts` | `npx tsx --test apps/web/src/csv.test.ts` |
| `packages` | next to the code | `npx tsx packages/domain/src/bands.test.ts` |

A new test in `packages` must also be added to the `test` line of that package's `package.json`, or it never runs.

Before every push, run everything:

```bash
npm run check
```

## Open a pull request

```bash
git push -u origin feat/short-description
gh pr create --base rebuild/v2 --title "web: show bands on the Mark screen" --body "Task: P2-06"
```

With a fork, use your GitHub name in place of `your-name`:

```bash
git push -u fork feat/short-description
gh pr create --repo vicharanashala/fln --base rebuild/v2 --head your-name:feat/short-description --title "web: show bands on the Mark screen" --body "Task: P2-06"
```

The description names the board task as `Task: P2-06`, with your task's id. Say what changed and how you tested it. Do not write `Closes #N`, and do not add screenshots.

## After you open it

1. Wait for the green `check` on the pull request. If it is red, fix it with a new commit and push again.
2. Ask Jinal mam for a review. Only Jinal mam merges, and only Jinal mam deploys. Contributors never run commands on a server.
3. After every merge `npm run check` runs again. Building, starting on a fresh database and calling the main routes will be added later (task P1-08). If anything turns red, fix that before starting new work.

A task is done when its "done when" sentence is true and its pull request is merged. Only Jinal mam edits the board. Do not tick a task yourself: say it is done in your daily update, and she ticks it.

### The daily update

Every working day, send Jinal mam four lines:

```text
Done: P1-01, PR 950
Doing: P1-03, half written
Blocked: nothing
Next: P1-04
```

## Do not touch

- the real databases `fln_v2`, `tenali_v2` and `tenali`. On your computer, use a scratch one such as `fln_v2_local`.
- the servers and deploy commands
- the live paths: `tenali.fun` (the old version), `/summership` (interns), `/demo` (Coder's High) and `/matrixmystics`. They are older versions with their own rules. Version 2 has its own port, database and key, and never changes them.

Changes to the old versions go through reviewed pull requests that Jinal mam merges. Their open pull requests are reviewed, then merged, closed or completed. New work goes into version 2 only: FLN v2 on `rebuild/v2` here, and Tenali v2 on `rebuild/v2` of `vicharanashala/tenali`.
