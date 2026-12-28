# FLN: curriculum status and level framework

[← Back to the README](../README.md)

## Current status

> **Current build scope: Mathematics only.** "FLN" names the policy problem this project is built to eventually address in full (see [SRS.md](../SRS.md)), but nothing here evaluates literacy today — every level, question, and evaluation path in this repo is numeracy. Don't read the sections below as literacy features that already exist.
>
> **Curriculum:** 109 levels, 24 skills, 183 subskills. See [where to find it](#curriculum-status-and-where-to-find-it).
>
> **Build order pivoted 2026-09-17 to stage-by-stage, not all-classes-at-once:** Balvatika (the year before Class 1) → Class 1 → Class 2 → Class 3, each stage frozen before the next starts. Class 4/5 are explicitly deferred to Tenali, not built here. Balvatika's 29 curriculum levels and their question-content (`generationIntent`) rows are already authored and seeded in the database, and the generation pipeline now consumes them — `levelGenerator` queries the level's approved `questionTemplates` and renders intent → wording, numbers and answer (`backend/src/services/questionTemplateRenderer.ts`, issue #486), falling back to the legacy generators for concepts with no approved templates. Don't assume a level existing in `curriculumMap.ts` means a student can be assessed on it end-to-end.

---

## Curriculum Status and Where to Find It

**The platform currently covers 109 levels** (Preschool 1 to Class 4), built from 24 skills and 183 subskills. The count has moved twice: 59 levels, then 93, now 109. If you are working on the platform, these are the places to look:

| I want to... | Go to |
|---|---|
| See all 109 levels, skills and subskills | [`Research/03-109-levels/`](../Research/03-109-levels/README.md): [all levels](../Research/03-109-levels/all-levels.md), [skills and subskills](../Research/03-109-levels/skills-and-subskills.md), [CSV for Excel/Sheets](../Research/03-109-levels/levels-and-subskills.csv) |
| Understand the Balvatika stage (levels 19-46), the one being built now | [`Research/03-109-levels/fln_year_before_class1.md`](../Research/03-109-levels/fln_year_before_class1.md) |
| Read about the earlier 93-level version and how the framework was derived | [`Research/02-93-levels/`](../Research/02-93-levels/README.md) |
| Read about the original 59 levels (legacy worksheet engine) | [`Research/01-original-59-levels/`](../Research/01-original-59-levels/README.md) |
| Read the policy, theory and national data behind the curriculum | [`Research/04-background-research/`](../Research/04-background-research/README.md) |
| See how levels connect (AND/OR prerequisites) | [`docs/skill-graph/`](skill-graph/README.md) |
| Learn the ID rules (level number, S-code, skill ID) | [`docs/curriculum-terminology-and-id-mapping.md`](curriculum-terminology-and-id-mapping.md) |
| Find the level data in code | `backend/src/data/skillLevelMap.json` (source of truth), `backend/src/config/curriculumMap.ts`, `frontend/src/data/skillProgressionMap.ts` |

| Stage | Levels |
|---|---|
| Preschool 1 / Preschool 2 | 1-8 / 9-18 |
| Balvatika (year before Class 1) | 19-46 |
| Class 1 / Class 2 / Class 3 | 47-60 / 61-77 / 78-91 |
| Class 4 (outside the MVP) | 92-109 |

The level list files in `Research/03-109-levels/` are generated from `skillLevelMap.json`. Change the JSON, then run `node scripts/export-levels-docs.js`; do not edit the generated files by hand. Start with the [Research index](../Research/README.md) if you are new.

---

## The Level Framework

> **Looking for the list of levels and subskills?** See [Curriculum Status and Where to Find It](#curriculum-status-and-where-to-find-it) above.

Every question, worksheet, and diagnostic is pinned to one of **109 curriculum levels** (`backend/src/config/curriculumMap.ts`), each mapped to a stage, age group, and a concept ID (`S1.1`–`S7.18`). The count has moved twice: an older 59-level numbering was replaced by 93, which grew to 109 when the year before Class 1 was finalised against NCF-FS 2022 (PR #517). The migration is still in progress, and the most recently added levels have had the least real-world testing.

**Stage 3 (levels 19–46, concept IDs mostly `S3.*` with a few relocated `S4`/`S5` nodes) is Balvatika** — "the year before Class 1," defined by school-admission-year, not by the child's actual age (NCF and Nipun Bharat both treat the 3/4/5 age split as tentative, so there's no age-specific sub-staging). It's the stage currently being built out: 29 nodes have curriculum entries, skill/subskill mappings, and authored `generationIntent` question content in Mongo (`backend/src/seedBalvatikaQuestionTemplates.ts`, seeded via PR #529), and since issue #486 the generation pipeline consumes that content — an approved template for the level's concept is rendered into the sheet, with the legacy generators as the fallback when none exists.

**Decided with the curriculum reviewer (Oct 2026): five questions per concept, scored 0 to 5.** Standard mastery norms call for about 4-5 questions per concept, and the reviewer confirmed 5 is enough for each Balvatika concept: two on the core skill, two on the same skill in a different context or format, and one on application or extension. A mark is 1 for correct and 0 for incorrect; prompts and support are recorded separately from the mark. The three result bands are **Emerging (0-1), Developing (2-3) and Secure (4-5)**, the same for every concept. Written work is read together with the teacher's observation of the child over time, and when the evidence is unclear the teacher gives that one child a follow-up activity instead of more questions for everyone.

Two consequences for the code:

- **A paper is built around concepts, not a fixed question total.** About 30 concepts x 5 questions is too long for one sitting, so the teacher chooses which concepts a round covers (baseline, mid-year, end-of-year) and each chosen concept gets its 5 questions. `PAPER_TYPE_CONFIG` still holds provisional totals of 10 and 8 (#593); treat them as placeholders.
- **The scoring code has not caught up yet.** `skillStatus.ts` still uses the provisional 2-of-3 rule with the names Proficient / Progressive / Beginner (#621), and the observation sheet uses the same names. Do not hardcode either; the Emerging / Developing / Secure bands and the 5-question score are replacing them.

Observation worksheets work the same way: the teacher records how the child did it (on their own, after a prompt, with support, and the strategy used), alongside the written result.

Two things worth knowing before you touch level numbers:

- **Levels can't be freely renumbered.** `questionBankId()` bakes the level number directly into every stored question-bank ID, so changing a level's number would orphan existing data, not just relabel it.
- **The curriculum is a build-time snapshot, not a live lookup table.** Levels, their ordering, and their prerequisite relationships are expected to change as the pedagogy is refined — see [Where This Is Headed](direction.md) below. Anything you build against the level framework should tolerate that source of truth moving.
