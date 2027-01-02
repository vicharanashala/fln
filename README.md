<div align="center">

<img src="docs/images/logo.svg" alt="FLN logo" width="140" />

# FLN

### Find out what each child actually knows, not just who passed.

An open-source assessment platform for foundational numeracy.

[Why it matters](#why-it-matters) &nbsp;·&nbsp; [Run it](#run-it) &nbsp;·&nbsp; [Contribute](#contribute) &nbsp;·&nbsp; [Curriculum](docs/curriculum.md)

<img src="docs/images/landing.png" alt="FLN landing page" width="820" />

</div>

## Why it matters

Two children can both score 4 out of 10 for completely different reasons, and need completely different help next. A mark does not tell a teacher which. We are building the tool that does.

**Print** a paper → children **write** on it → the teacher **scans** it → the platform **evaluates** it and plans what comes next.

No screen is needed for the child. [NIPUN Bharat and NEP 2020](docs/about-fln.md) make foundational learning a national priority.

## Where we are

- **Mathematics only** today. Literacy is not built yet.
- A curriculum of **109 levels** and 24 skills, from preschool to Class 4.
- Being built one stage at a time: **Balvatika** (the year before Class 1) first, then Classes 1 to 3.
- A level listed in the curriculum may not be assessable from start to finish yet.
- Finding the exact concept a child is stuck on is still being built. [See where it is headed](docs/direction.md).

## Run it

```bash
git clone https://github.com/vicharanashala/fln.git
cd fln
npm install
```

### Run against your own MongoDB (recommended for local dev)

Each contributor should point their local backend at **their own** MongoDB — either
a free [Atlas](https://www.mongodb.com/cloud/atlas/register) cluster or a local
`mongod` — instead of hardcoding data or sharing one database. This lets you seed
your own test data and iterate on features without touching anyone else's.

1. Copy the backend env template: `cp backend/.env.example backend/.env`
   (the file at the repo root, `.env.example`, is only for the AI scripts in
   `ai-services/` — it does **not** configure the database).
2. In `backend/.env`, set `MONGODB_URI` to your own connection string, e.g.
   `mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/fln` (Atlas) or
   `mongodb://127.0.0.1:27017/fln` (local mongod).
3. Populate it with the full demo dataset (states/districts/schools/teachers/
   volunteers/students — matches the demo login buttons in the UI):
   ```bash
   npm run seed --workspace @fln/backend
   ```
   Optionally also run `npm run seed:question-bank` and `npm run seed:html`
   (workspace-scoped) to load the question bank / worksheet HTML collections.
4. Start the app:
   ```bash
   npm run dev:backend    # API on :3000, reads backend/.env
   npm run dev:frontend   # Vite dev server on :5173
   ```

After seeding, sign in at http://localhost:5173 as `superadmin@fln.org`, using the demo password set at the top of `backend/src/seed.ts`. Teacher, volunteer and admin emails follow the pattern `role.<state>_<district>_<block>_<school>@fln.org`. This setup is for local development only, and seeding drops collections, so always use your own database.

## Contribute

**A small fix here can help a teacher understand a child.** Code, curriculum, worksheets, tests and docs are all welcome.

1. **Pick an issue** from the [tracker](https://github.com/vicharanashala/fln/issues). Every PR must map to a listed one; spotted something new? Open an issue first.
2. **Ask before big areas.** Levels, scoring and certification need a maintainer's sign-off.
3. **Introduce yourself.** First time? Add your [onboarding document](docs/onboarding.md).
4. **Ship.** Follow the [contributing guide](CONTRIBUTING.md) and open a PR to `main`.

## Go deeper

| Guide | What is inside |
|---|---|
| [About FLN](docs/about-fln.md) | The problem, national initiatives, how the platform works |
| [Curriculum](docs/curriculum.md) | All levels, skills and where the data lives |
| [Direction](docs/direction.md) | Design decisions. **Read before proposing a design** |
| [Contributing](CONTRIBUTING.md) | Branches, checks, review |

<details>
<summary><b>Tech stack</b></summary>

This is an **npm-workspaces monorepo** with three separate backend-side pieces, not one:

- **`frontend/`** (`@fln/frontend`) — React 19 + Vite + Tailwind. Talks only to `backend/`.
- **`backend/`** (`@fln/backend`) — Node.js + Express + TypeScript. This is "the" API server — the one described in [Getting Started](#run-it) below. It uses the **native `mongodb` driver, not Mongoose**, and falls back to a local JSON file (`backend/data/db.json`) if `MONGODB_URI` is unset — useful for a zero-setup demo, but not concurrency-safe, so don't rely on it for anything beyond a solo local run.
- **`backend/fln-backend`** (`fln-worksheet-backend`) — a second, separate plain-JS backend workspace for worksheet-specific functionality.
- **`ai-services/`** — a Python evaluation/OCR pipeline, invoked by `backend/` as a subprocess (not a service you run yourself in normal dev).

So "MERN" is shorthand for the general shape (Mongo + Express + React + Node), not a literal description of one Express app talking to one Mongoose-modeled database — there are two JS backends and a Python service, and the primary one doesn't use Mongoose.

</details>

<details>
<summary><b>Repository blueprint (EGM)</b></summary>

High-altitude map of the code-bearing directories and the contracts each one carries. Each linked `README.md` lists that directory's Interface, Invariants and Side Effects. `docs/`, `Ideas/` and `Database/` hold documentation only and carry no contract. Four other directories hold no source but are read by code, so changing them can break scripts and seeds: `FLN SVG HTML files(22-59)/` (seed and question-extraction input for `backend/src/seedLevelHtml.ts`, `extractQuestions.ts` and `seedCurriculumLevels.ts`), `Research/` (crosswalk JSON read by `scripts/check-level-notation-drift.ts` and `seedCurriculumLevels.ts`, plus files written by `scripts/export-levels-docs.js` and `scripts/propose-59-to-93-crosswalk.ts`), `data/` (tracked `db.json` and `questionBank.json`; `scripts/sanitize-question-bank-svgs.ts` rewrites the question bank) and `backend/data/` (git-ignored local seed files). `mvp/` is git-ignored output.

### Local Interface & Invariants
- `test_ocr_api.py`: manual check of the ICR API (`python test_ocr_api.py <image_path>`). It is for local or seeded environments only. Known gap: it POSTs to `/api/icr/evaluate-pdf`, which the backend does not register (the registered route is `/api/icr/evaluate-cloud`, `backend/src/routes/evaluation.ts:557`), so the script cannot succeed as written.
- `package.json`: npm workspaces root with three workspaces (`frontend`, `backend`, `backend/fln-backend`) exposing `dev`, `dev:frontend`, `dev:backend`, `build`, `start`, `lint`, `lint:eslint`, `seed:question-bank` and the `check:*` PR gates.
- `eslint.config.mjs` and `eslint-suppressions.json`: shared lint configuration and baselined suppressions.
- `masterTemplate.html`: standalone worksheet template.

### Subdirectories & System Boundaries
- Backend: [./backend/README.md](./backend/README.md) - the API server (`src/`), the Puppeteer batch worksheet renderer (`fln-backend/`) and operator scripts.
  - [./backend/src/README.md](./backend/src/README.md) - Express + MongoDB server: auth, paper generation, evaluation, certification.
  - [./backend/fln-backend/README.md](./backend/fln-backend/README.md) - standalone Puppeteer batch worksheet generator.
- Frontend: [./frontend/README.md](./frontend/README.md) - React 19 + Vite SPA; backend traffic goes through `src/services/apiClient.ts`, with one direct `fetch` of a PDF URL in `src/components/panels/DiagnosticTestPanel.tsx:130`. Standalone worksheet generators live in [./frontend/public/worksheets/README.md](./frontend/public/worksheets/README.md).
- AI services: [./ai-services/README.md](./ai-services/README.md) - Python evaluation pipeline and personalized next-phrase exam generator. These are run by hand from the command line. The backend calls only `ai-services/scripts/pdf_rasterize.py` (`backend/src/routes/evaluation.ts:150,659`); nothing in `backend/` or `frontend/` references `run_pipeline.py`, `personalized_evaluation_pipeline.py` or the numbered stage scripts.
- Scripts: [./scripts/README.md](./scripts/README.md) - repo tooling, Mongo migrations, derived-artifact generators. PR gates are in [./scripts/ci/README.md](./scripts/ci/README.md).

### Global Invariants
- Backend and frontend share data by generated snapshot, never by import; the curriculum registry in `backend/src/config` and `frontend/src/data` must stay in step.
- Scope and authorization are enforced by the backend; the frontend only hides UI.
- Generated files (skill-level map, curriculum summary, levels docs) are regenerated from source, not hand-edited.
- The PR gate (`scripts/ci/pr-checks.sh`) runs only the sections you select and continues after a failure. ESLint, level, route and smoke checks use baselines, so only new problems fail and fixed entries are removed from the baseline. Type checks (`tsc --noEmit` per workspace, `pr-checks.sh:82-83`) have no baseline: any type error fails.

### Global Side Effects
- MongoDB (`MONGODB_URI`): the server, seed and migration scripts read and write it; `seed.ts` and `reseed.ts` drop collections.
- External calls: Gemini and Groq LLM APIs, plus an optional admin email.
- Headless Chromium (Puppeteer) is spawned by the worksheet renderers and some checks.
- The PR gate spawns a local backend and temporarily moves `backend/data/db.json` aside.

### System Verification
- Run: `npm install`, then `npm run lint` and `npm run check:pr`. Workspace tests: `npm test --workspace @fln/backend` and `npm test --workspace @fln/frontend`.

</details>

## License

[MIT](LICENSE)
