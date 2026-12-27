import { describe, expect, it, vi } from 'vitest';
import i18n from '../i18n/i18n';
import enTranslations from '../i18n/locales/en/translation.json';
import hiTranslations from '../i18n/locales/hi/translation.json';
import {
  buildParentCopyData,
  buildStandalonePrintHtml,
  createFeedbackRequestGuard,
  FEEDBACK_PRINT_DOCUMENT_CSS,
  fetchStudentFeedback,
  findRestrictedParentTerms,
  getHomeActivityForConcept,
  type FeedbackReport,
} from './feedbackView';

const sampleReport: FeedbackReport = {
  studentId: 'stu-bal-1',
  studentName: 'Aanya',
  classGroup: 'Balvatika',
  classNumber: 0,
  schoolId: 'sch-1',
  schoolName: 'GPS Model Town',
  cycle: 'Baseline',
  lastAssessedAt: '2026-07-01T10:00:00.000Z',
  ruleVersions: {
    writtenMastery: 'v1-provisional-2of3',
    combinationPolicy: 'provisional-observed-overrides-written-per-readinessBand',
  },
  competencies: [
    {
      competency: 'C-8.5: Numeral representation',
      competencyCode: 'C-8.5',
      competencyName: 'Numeral representation',
      level: 'Beginner',
      concepts: [
        {
          id: 'S3.1',
          title: 'Numeral Recognition (1-10)',
          levelNumber: 19,
          strand: 'Number Sense',
          level: 'Proficient',
          core: true,
          assessmentMode: 'written',
          evidenceSource: 'written',
          evidenceCompleteness: 'complete',
          missingEvidenceModes: [],
          evidenceConflict: false,
          writtenEvidence: { attempts: 3, correct: 3, rating: 'Proficient', ruleVersion: 'v1-provisional-2of3' },
          observedEvidence: null,
          prerequisitesSatisfied: true,
          blockedByPrerequisites: [],
        },
        {
          id: 'S3.3',
          title: 'Numeral Comparison (Object-Mediated)',
          levelNumber: 21,
          strand: 'Pre-Number Foundations',
          level: 'Beginner',
          core: true,
          assessmentMode: 'written',
          evidenceSource: 'written',
          evidenceCompleteness: 'complete',
          missingEvidenceModes: [],
          evidenceConflict: false,
          writtenEvidence: { attempts: 2, correct: 0, rating: 'Beginner', ruleVersion: 'v1-provisional-2of3' },
          observedEvidence: null,
          prerequisitesSatisfied: true,
          blockedByPrerequisites: [],
        },
      ],
    },
    {
      competency: 'Other',
      competencyCode: 'Other',
      competencyName: 'Other',
      level: 'Progressive',
      concepts: [
        {
          id: 'S2.9',
          title: 'Conceptual Subitizing (to 6)',
          levelNumber: 17,
          strand: 'Number Sense',
          level: 'Progressive',
          core: false,
          assessmentMode: 'observed',
          evidenceSource: 'observed',
          evidenceCompleteness: 'complete',
          missingEvidenceModes: [],
          evidenceConflict: false,
          writtenEvidence: null,
          observedEvidence: { rating: 'Progressive', observedAt: '2026-07-01T10:00:00.000Z' },
          prerequisitesSatisfied: true,
          blockedByPrerequisites: [],
        },
      ],
    },
  ],
  strengths: ['S3.1'],
  challenges: ['S3.3'],
  suggestions: ['S3.3', 'S2.9'],
  notYetAssessed: ['S3.2', 'S3.5'],
  conceptCatalog: {
    'S3.1': {
      id: 'S3.1',
      title: 'Numeral Recognition (1-10)',
      levelNumber: 19,
      strand: 'Number Sense',
      competency: 'C-8.5: Numeral representation',
      core: true,
      assessmentMode: 'written',
      prerequisiteIds: ['S2.5'],
    },
    'S3.3': {
      id: 'S3.3',
      title: 'Numeral Comparison (Object-Mediated)',
      levelNumber: 21,
      strand: 'Pre-Number Foundations',
      competency: 'C-8.5: Numeral representation',
      core: true,
      assessmentMode: 'written',
      prerequisiteIds: ['S2.1'],
    },
    'S2.9': {
      id: 'S2.9',
      title: 'Conceptual Subitizing (to 6)',
      levelNumber: 17,
      strand: 'Number Sense',
      competency: 'Other',
      core: false,
      assessmentMode: 'observed',
      prerequisiteIds: ['S1.7'],
    },
    'S3.2': {
      id: 'S3.2',
      title: 'Numeral-Quantity Correspondence',
      levelNumber: 20,
      strand: 'Number Sense',
      competency: 'C-8.3: Numbers and operations on numbers',
      core: true,
      assessmentMode: 'both',
      prerequisiteIds: ['S3.1'],
    },
    'S3.5': {
      id: 'S3.5',
      title: 'Flexible Classification',
      levelNumber: 23,
      strand: 'Pre-Number Foundations',
      competency: 'C-8.1: Pre-number concepts',
      core: true,
      assessmentMode: 'both',
      prerequisiteIds: ['S2.3'],
    },
  },
};

describe('feedbackView utilities', () => {
  it('detects restricted assessment words including inflections', () => {
    expect(findRestrictedParentTerms('The child passed the test with score 80')).toEqual(['passed', 'score']);
    expect(findRestrictedParentTerms('Grade B in Readiness Band after failing quiz')).toEqual(['failing', 'Band', 'Grade']);
    expect(findRestrictedParentTerms('Your child is growing steadily through playful practice.')).toEqual([]);
  });

  it('keeps all Parent Copy EN and HI translation strings free of restricted terminology', () => {
    for (const [key, value] of [
      ...Object.entries(enTranslations),
      ...Object.entries(hiTranslations),
    ]) {
      if (
        typeof value === 'string'
        && (key.startsWith('feedback.parent.') || key.startsWith('feedback.homeActivity.'))
      ) {
        expect(findRestrictedParentTerms(value)).toEqual([]);
      }
    }
  });

  it('builds constructive Parent Copy areas with one home activity per area in EN and HI', async () => {
    await i18n.changeLanguage('en');
    const enParent = buildParentCopyData(sampleReport, (k, d, o) => String(i18n.t(k, { defaultValue: d, ...o })));
    expect(enParent.strengths.map(s => s.title)).toEqual(['Numeral Recognition (1-10)']);
    expect(enParent.practiceAreas).toHaveLength(2);
    expect(enParent.practiceAreas[0].homeActivity).toContain('Numeral Comparison (Object-Mediated)');
    expect(enParent.notYetChecked.map(n => n.id)).toEqual(['S3.2', 'S3.5']);

    await i18n.changeLanguage('hi');
    const hiActivity = getHomeActivityForConcept('Money', 'Currency Recognition', (k, d, o) =>
      String(i18n.t(k, { defaultValue: d, ...o })),
    );
    expect(hiActivity).toContain('Currency Recognition');
    expect(findRestrictedParentTerms(hiActivity)).toEqual([]);
    await i18n.changeLanguage('en');
  });

  it('keeps partial both-mode concepts out of settled Parent Copy levels and does not bypass prerequisite-approved suggestions', async () => {
    const partialReport: FeedbackReport = {
      ...sampleReport,
      suggestions: [],
      challenges: ['S3.3'],
      competencies: sampleReport.competencies.map(group => ({
        ...group,
        concepts: group.concepts.map(concept =>
          concept.id === 'S3.3'
            ? {
                ...concept,
                evidenceCompleteness: 'partial' as const,
                missingEvidenceModes: ['observed' as const],
              }
            : concept,
        ),
      })),
    };

    const parent = buildParentCopyData(partialReport, (k, d, o) =>
      String(i18n.t(k, { defaultValue: d, ...o })),
    );

    expect(parent.practiceAreas).toEqual([]);
    expect(parent.exploredSkills.some(skill => skill.id === 'S3.3')).toBe(false);
    expect(parent.notYetChecked.some(skill => skill.id === 'S3.3')).toBe(true);
  });

  it('fetches exact encoded student & cycle URL and surfaces API errors cleanly', async () => {
    const fetcher = vi.fn(async (path: string) => {
      expect(path).toBe('/api/students/stu%201/feedback?cycle=Mid-year');
      return new Response(JSON.stringify(sampleReport), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const controller = new AbortController();
    const res = await fetchStudentFeedback(fetcher, 'stu 1', 'Mid-year', controller.signal);
    expect(res.studentId).toBe('stu-bal-1');

    const failFetcher = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'Forbidden.' }), { status: 403 }),
    );
    await expect(fetchStudentFeedback(failFetcher, 'stu-1', 'Baseline')).rejects.toThrow('Forbidden.');
  });

  it('prevents stale responses on rapid student or cycle switches', () => {
    const guard = createFeedbackRequestGuard();
    const firstSeq = guard.next();
    expect(guard.isCurrent(firstSeq)).toBe(true);

    // Switching student/cycle invalidates first request and advances sequence
    guard.invalidate();
    expect(guard.isCurrent(firstSeq)).toBe(false);

    const secondSeq = guard.next();
    expect(guard.isCurrent(firstSeq)).toBe(false);
    expect(guard.isCurrent(secondSeq)).toBe(true);
  });

  it('generates standalone A4 portrait print HTML without A4 landscape rules', () => {
    const html = buildStandalonePrintHtml('<div>Report Body</div>', 'Aanya <Baseline>', 'hi');
    expect(FEEDBACK_PRINT_DOCUMENT_CSS).toContain('size: A4 portrait');
    expect(html).toContain('<html lang="hi">');
    expect(html).toContain('<title>Aanya &lt;Baseline&gt;</title>');
    expect(html).toContain('<div>Report Body</div>');
  });
});
