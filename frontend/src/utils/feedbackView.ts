export type CycleName = 'Baseline' | 'Mid-year' | 'End-of-year';
export type ConceptLevel = 'Beginner' | 'Progressive' | 'Proficient';
export type FeedbackCopyMode = 'teacher' | 'parent';

export interface ConceptWrittenEvidence {
  attempts: number;
  correct: number;
  rating: ConceptLevel | 'not_yet_assessed';
  ruleVersion: string | null;
}

export interface ConceptObservedEvidence {
  rating: ConceptLevel;
  observedAt: string;
  selfCorrected?: boolean;
  strategyUsed?: string;
}

export interface ConceptFeedbackItem {
  id: string;
  title: string;
  levelNumber: number;
  strand: string;
  level: ConceptLevel;
  core: boolean;
  assessmentMode: 'written' | 'observed' | 'both' | null;
  evidenceSource: 'written' | 'observed' | 'both';
  evidenceCompleteness: 'complete' | 'partial';
  missingEvidenceModes: ('written' | 'observed')[];
  evidenceConflict: boolean;
  writtenEvidence: ConceptWrittenEvidence | null;
  observedEvidence: ConceptObservedEvidence | null;
  prerequisitesSatisfied: boolean;
  blockedByPrerequisites: string[];
}

export interface CompetencyFeedback {
  competency: string;
  competencyCode: string;
  competencyName: string;
  level: ConceptLevel;
  concepts: ConceptFeedbackItem[];
}

export interface ConceptCatalogEntry {
  id: string;
  title: string;
  levelNumber: number;
  strand: string;
  competency: string;
  core: boolean;
  assessmentMode: 'written' | 'observed' | 'both' | null;
  prerequisiteIds: string[];
}

export interface FeedbackReport {
  studentId: string;
  displayId?: string;
  studentName: string;
  classGroup: string;
  section?: string;
  classNumber: number;
  schoolId: string;
  schoolName?: string;
  cycle: CycleName;
  lastAssessedAt: string | null;
  ruleVersions: {
    writtenMastery: string;
    combinationPolicy: string;
  };
  competencies: CompetencyFeedback[];
  strengths: string[];
  challenges: string[];
  suggestions: string[];
  notYetAssessed: string[];
  conceptCatalog: Record<string, ConceptCatalogEntry>;
}

export const FEEDBACK_CYCLES: readonly CycleName[] = ['Baseline', 'Mid-year', 'End-of-year'];

export const LEVEL_ICON: Record<ConceptLevel, string> = {
  Beginner: '🌱',
  Progressive: '🌿',
  Proficient: '🌸',
};

export const LEVEL_BADGE_CLASSES: Record<ConceptLevel, string> = {
  Beginner: 'bg-amber-50 text-amber-800 border-amber-200',
  Progressive: 'bg-sky-50 text-sky-800 border-sky-200',
  Proficient: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

const RESTRICTED_PARENT_PATTERNS: ReadonlyArray<{ term: string; regex: RegExp }> = [
  { term: 'pass', regex: /\bpass(?:ed|es|ing)?\b/i },
  { term: 'fail', regex: /\bfail(?:ed|s|ing|ure)?\b/i },
  { term: 'score', regex: /\bscore(?:d|s)?\b/i },
  { term: 'band', regex: /\bband(?:s)?\b/i },
  { term: 'grade', regex: /\bgrade(?:d|s)?\b/i },
];

/**
 * Checks rendered parent-copy text for restricted assessment terminology
 * (`pass`, `fail`, `score`, `band`, `grade` and common inflections).
 */
export function findRestrictedParentTerms(text: string): string[] {
  const found: string[] = [];
  for (const { regex } of RESTRICTED_PARENT_PATTERNS) {
    const match = text.match(regex);
    if (match) found.push(match[0]);
  }
  return found;
}

const KNOWN_STRAND_KEYS = new Set([
  'Pre-Number Foundations',
  'Number Sense',
  'Number Operations',
  'Shapes & Spatial',
  'Measurement',
  'Patterns',
  'Calendar & Time',
  'Money',
  'Fractions',
  'Data Handling',
]);

const DEFAULT_HOME_ACTIVITIES: Record<string, string> = {
  'Pre-Number Foundations':
    'Compare everyday objects (spoons, buttons, or leaves) by size and group them together while practising "{{skill}}".',
  'Number Sense':
    'Count household items aloud together and spot numerals on pages, clocks, or doors to practise "{{skill}}".',
  'Number Operations':
    'Practise putting together or sharing snacks, pebbles, or coins step by step while talking about "{{skill}}".',
  'Shapes & Spatial':
    'Spot shapes around the home and describe objects using words like above, below, near, or beside for "{{skill}}".',
  Measurement:
    'Compare lengths of pencils or fullness and weight of cups during everyday kitchen play for "{{skill}}".',
  Patterns:
    'Create repeating rhythms (clap, snap) or line up alternating leaves and pebbles to practise "{{skill}}".',
  'Calendar & Time':
    'Name today\'s day and month each morning and notice daily routine times together for "{{skill}}".',
  Money:
    'Look at everyday coins and small notes together and count small household totals for "{{skill}}".',
  Fractions:
    'Fold a paper napkin or share a fruit into two or four equal parts while discussing "{{skill}}".',
  'Data Handling':
    'Sort favourite fruits or family items together and count how many are in each group for "{{skill}}".',
  default:
    'Spend 5 playful minutes with everyday household objects practising "{{skill}}" together.',
};

export type TranslateFn = (key: string, defaultValue: string, options?: Record<string, any>) => string;

export function getHomeActivityForConcept(
  strand: string | undefined,
  skillTitle: string,
  t: TranslateFn,
): string {
  const strandKey = strand && KNOWN_STRAND_KEYS.has(strand) ? strand : 'default';
  const defaultTemplate = DEFAULT_HOME_ACTIVITIES[strandKey] ?? DEFAULT_HOME_ACTIVITIES.default;
  const result = t(`feedback.homeActivity.${strandKey}`, defaultTemplate, { skill: skillTitle });
  // Ensure {{skill}} interpolation succeeds even if a stub t() returns defaultTemplate directly
  return result.includes('{{skill}}') ? result.replace(/\{\{skill\}\}/g, skillTitle) : result;
}

export function getCycleLabel(cycle: CycleName, t: TranslateFn): string {
  switch (cycle) {
    case 'Baseline':
      return t('feedback.cycles.Baseline', 'Baseline');
    case 'Mid-year':
      return t('feedback.cycles.Mid-year', 'Mid-year');
    case 'End-of-year':
      return t('feedback.cycles.End-of-year', 'End-of-year');
  }
}

export function getCompetencyHeading(
  competencyCode: string,
  competencyName: string,
  fallbackFull: string,
  t: TranslateFn,
): string {
  if (competencyCode === 'Other') {
    return t('feedback.competency.Other', 'Other');
  }
  const translatedName = t(`feedback.competency.${competencyCode}`, competencyName);
  return translatedName ? `${competencyCode}: ${translatedName}` : fallbackFull;
}

export function getTeacherLevelLabel(level: ConceptLevel, t: TranslateFn): string {
  switch (level) {
    case 'Proficient':
      return t('feedback.level.proficient', 'Proficient');
    case 'Progressive':
      return t('feedback.level.progressive', 'Progressing');
    case 'Beginner':
      return t('feedback.level.beginner', 'Beginner');
  }
}

export function getParentLevelLabel(level: ConceptLevel, t: TranslateFn): string {
  switch (level) {
    case 'Proficient':
      return t('feedback.parent.level.proficient', 'Confident');
    case 'Progressive':
      return t('feedback.parent.level.progressive', 'Growing');
    case 'Beginner':
      return t('feedback.parent.level.beginner', 'Building');
  }
}

export interface ParentPracticeArea {
  conceptId: string;
  title: string;
  strand: string;
  homeActivity: string;
}

export interface ParentCopyData {
  strengths: Array<{ id: string; title: string }>;
  practiceAreas: ParentPracticeArea[];
  exploredSkills: Array<{ id: string; title: string; level: ConceptLevel; levelLabel: string; icon: string }>;
  notYetChecked: Array<{ id: string; title: string }>;
}

/**
 * Projects a canonical FeedbackReport into constructive, family-safe Parent Copy
 * sections using only real assessed evidence and curated home-activity prompts.
 */
export function buildParentCopyData(report: FeedbackReport, t: TranslateFn): ParentCopyData {
  const catalog = report.conceptCatalog ?? {};
  const titleOf = (id: string) => catalog[id]?.title ?? id;

  const strengths = report.strengths.map(id => ({ id, title: titleOf(id) }));

  // Use only backend-approved starting points. Do not re-add every challenge:
  // that would bypass prerequisite filtering performed by the report service.
  const areaIds = report.suggestions.slice(0, 3);

  const practiceAreas: ParentPracticeArea[] = areaIds.map(id => {
    const title = titleOf(id);
    const strand = catalog[id]?.strand ?? '';
    return {
      conceptId: id,
      title,
      strand,
      homeActivity: getHomeActivityForConcept(strand, title, t),
    };
  });

  // Parent Copy must not present a partial 'both' assessment as a settled
  // learning level. Keep those concepts in the not-yet-checked section instead.
  const partialConceptIds = report.competencies
    .flatMap(group => group.concepts)
    .filter(concept => concept.evidenceCompleteness === 'partial')
    .map(concept => concept.id);

  const exploredSkills = report.competencies.flatMap(group =>
    group.concepts
      .filter(c => c.evidenceCompleteness === 'complete')
      .map(c => ({
        id: c.id,
        title: c.title,
        level: c.level,
        levelLabel: getParentLevelLabel(c.level, t),
        icon: LEVEL_ICON[c.level],
      })),
  );

  const notYetChecked = Array.from(new Set([
    ...report.notYetAssessed,
    ...partialConceptIds,
  ])).map(id => ({
    id,
    title: titleOf(id),
  }));

  return {
    strengths,
    practiceAreas,
    exploredSkills,
    notYetChecked,
  };
}

export const FEEDBACK_PRINT_DOCUMENT_CSS = `
@page {
  size: A4 portrait;
  margin: 8mm;
}
* {
  box-sizing: border-box;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}
html, body {
  margin: 0;
  padding: 0;
  background: #ffffff;
  color: #0f172a;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
}
.feedback-print-sheet {
  width: 194mm;
  max-width: 194mm;
  margin: 0 auto;
  padding: 4px 2px;
  font-size: 9.5px;
  line-height: 1.3;
  color: #0f172a;
}
.feedback-print-header {
  border-bottom: 1.5px solid #0f766e;
  padding-bottom: 6px;
  margin-bottom: 8px;
}
.feedback-print-header-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.feedback-cycle-badge {
  font-size: 8.5px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 999px;
  background: #f0fdfa;
  color: #115e59;
  border: 1px solid #99f6e4;
  white-space: nowrap;
}
.feedback-print-title {
  margin: 0 0 2px 0;
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
}
.feedback-print-subtitle {
  margin: 0 0 4px 0;
  font-size: 9.5px;
  color: #475569;
}
.feedback-print-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  font-size: 9px;
  color: #334155;
}
.feedback-summary-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 8px;
}
.feedback-summary-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 8px;
}
.feedback-box {
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 5px 7px;
  background: #ffffff;
  break-inside: avoid;
  page-break-inside: avoid;
}
.feedback-box--emerald { background: #f0fdf4; border-color: #bbf7d0; }
.feedback-box--amber { background: #fffbeb; border-color: #fde68a; }
.feedback-box--sky { background: #f0f9ff; border-color: #bae6fd; }
.feedback-box--slate { background: #f8fafc; border-color: #cbd5e1; }
.feedback-box-title {
  margin: 0 0 3px 0;
  font-size: 9.5px;
  font-weight: 700;
  color: #0f172a;
}
.feedback-list {
  margin: 0;
  padding-left: 13px;
}
.feedback-box--span-full {
  grid-column: 1 / -1;
}
.feedback-list--chips {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 2.5px 4px;
}
.feedback-list--chips li {
  margin: 0;
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid #d1fae5;
  background: #ffffff;
  font-size: 7.5px;
  line-height: 1.25;
}
.feedback-box--amber .feedback-list--chips li {
  border-color: #fde68a;
}
.feedback-list li {
  margin-bottom: 2px;
  overflow-wrap: anywhere;
}
.feedback-comp-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 8px;
}
.feedback-comp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  border-bottom: 1px solid #e2e8f0;
  padding-bottom: 3px;
  margin-bottom: 3px;
}
.feedback-comp-name {
  font-size: 9px;
  font-weight: 700;
  color: #0f172a;
  overflow-wrap: anywhere;
}
.feedback-concept-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px;
  padding: 1.5px 0;
  border-bottom: 1px dashed #f1f5f9;
}
.feedback-concept-row:last-child {
  border-bottom: none;
}
.feedback-concept-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 8.5px;
}
.feedback-badge {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 1px 5px;
  border-radius: 999px;
  border: 1px solid #cbd5e1;
  font-size: 8px;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
}
.feedback-badge--proficient { background: #ecfdf5; color: #065f46; border-color: #a7f3d0; }
.feedback-badge--progressive { background: #f0f9ff; color: #075985; border-color: #bae6fd; }
.feedback-badge--beginner { background: #fffbeb; color: #92400e; border-color: #fde68a; }
.feedback-meta-tag {
  font-size: 7.5px;
  color: #475569;
  margin-left: 3px;
}
.feedback-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
}
.feedback-pill {
  font-size: 8px;
  padding: 1px 5px;
  border-radius: 4px;
  background: #f1f5f9;
  color: #334155;
  border: 1px solid #e2e8f0;
}
.feedback-footer-note {
  margin-top: 6px;
  padding-top: 4px;
  border-top: 1px solid #e2e8f0;
  font-size: 8px;
  color: #64748b;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 12px;
}
`;

export function buildStandalonePrintHtml(sheetHtml: string, title: string, lang: string = 'en'): string {
  const safeTitle = title.replace(/[<>&"]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch]!));
  const safeLang = lang.replace(/[^a-zA-Z0-9-]/g, '') || 'en';
  return `<!doctype html>
<html lang="${safeLang}">
<head>
<meta charset="utf-8" />
<title>${safeTitle}</title>
<style>${FEEDBACK_PRINT_DOCUMENT_CSS}</style>
</head>
<body>${sheetHtml}</body>
</html>`;
}

export function createFeedbackRequestGuard() {
  let activeSeq = 0;
  return {
    next() {
      activeSeq += 1;
      return activeSeq;
    },
    isCurrent(seq: number) {
      return seq === activeSeq;
    },
    invalidate() {
      activeSeq += 1;
    },
  };
}

export async function fetchStudentFeedback(
  fetcher: (path: string, init?: RequestInit) => Promise<Response>,
  studentId: string,
  cycle: CycleName,
  signal?: AbortSignal,
): Promise<FeedbackReport> {
  const url = `/api/students/${encodeURIComponent(studentId)}/feedback?cycle=${encodeURIComponent(cycle)}`;
  const res = await fetcher(url, { signal });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof body?.error === 'string' && body.error
        ? body.error
        : 'Could not load feedback report.';
    throw new Error(message);
  }
  return body as FeedbackReport;
}

/**
 * Prints the rendered feedback report inside an isolated hidden iframe configured
 * cleanly for A4 portrait (`@page { size: A4 portrait; margin: 8mm; }`) so it
 * never conflicts with `CertificatesPanel`'s A4 landscape `@page` rules.
 */
export async function printFeedbackReport(
  element: HTMLElement | null,
  title: string,
  lang: string = 'en',
): Promise<void> {
  if (!element || typeof document === 'undefined' || typeof window === 'undefined') return;
  await document.fonts?.ready;

  // Fallback path if running in an environment without functional iframe printing
  const fallbackPrint = () => {
    const parent = element.parentNode;
    const nextSibling = element.nextSibling;
    document.body.appendChild(element);
    document.body.classList.add('printing-feedback-report');
    const cleanup = () => {
      document.body.classList.remove('printing-feedback-report');
      if (parent) {
        parent.insertBefore(element, nextSibling ?? null);
      }
    };
    window.addEventListener('afterprint', cleanup, { once: true });
    window.print();
  };

  try {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
    const frameWin = iframe.contentWindow;
    if (!frameDoc || !frameWin) {
      iframe.remove();
      fallbackPrint();
      return;
    }

    frameDoc.open();
    frameDoc.write(buildStandalonePrintHtml(element.outerHTML, title, lang));
    frameDoc.close();

    const removeIframe = () => {
      setTimeout(() => iframe.remove(), 250);
    };
    frameWin.addEventListener('afterprint', removeIframe, { once: true });
    frameWin.focus();
    frameWin.print();
    // Safety cleanup in browsers where afterprint does not fire on hidden iframes
    setTimeout(() => {
      if (iframe.parentNode) iframe.remove();
    }, 60_000);
  } catch {
    fallbackPrint();
  }
}
