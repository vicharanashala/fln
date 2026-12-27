import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en/translation.json';
import hi from '../i18n/locales/hi/translation.json';
import {
  buildCertificateView,
  getCompetencyTranslationKey,
  shouldShowEligibilityFeedback,
  LEVEL_ICON,
  LEVEL_LABEL,
  type CertificateConcept,
  type CertificateRecord,
} from './certificateView';

const concepts: CertificateConcept[] = [
  { id: 'S3.1', title: 'Numerals to 10', competency: 'Numeral representation', core: true },
  { id: 'S3.2', title: 'Counts to 10', competency: 'Numbers and operations on numbers', core: true },
  { id: 'S3.8', title: 'Number games', competency: 'Numeral representation', core: false },
];

const completeRecord: CertificateRecord = {
  id: 'record-1',
  certificateId: 'FLN-2026-001',
  issuedAt: '2026-10-20T00:00:00.000Z',
  decisionSnapshot: {
    outcome: 'complete',
    conceptLevels: {
      'S3.1': 'Proficient',
      'S3.2': 'Progressive',
      'S3.8': 'Beginner',
    },
    unassessedConcepts: [],
  },
};

describe('buildCertificateView', () => {
  it('builds one presentation row for every assessed concept with HPC labels and neutral icons', () => {
    const view = buildCertificateView(completeRecord, concepts);
    const rows = view.groups.flatMap(group => group.concepts);

    expect(view.canPrint).toBe(true);
    expect(rows).toHaveLength(3);
    const byId = new Map(rows.map(row => [row.id, row]));
    expect(byId.get('S3.1')?.level).toBe('Proficient');
    expect(byId.get('S3.2')?.level).toBe('Progressing');
    expect(byId.get('S3.8')?.level).toBe('Beginner');
    expect(byId.get('S3.1')?.icon).toBe(LEVEL_ICON.Proficient);
    expect(byId.get('S3.2')?.icon).toBe(LEVEL_ICON.Progressive);
    expect(byId.get('S3.8')?.icon).toBe(LEVEL_ICON.Beginner);
    expect(LEVEL_LABEL.Progressive).toBe('Progressing');
  });

  it('groups concepts by competency and reports the lowest level in each group', () => {
    const view = buildCertificateView(completeRecord, concepts);
    const numberCompetency = view.groups.find(group => group.competency === 'Numeral representation');

    expect(numberCompetency?.level).toBe('Beginner');
    expect(numberCompetency?.concepts.map(row => row.id)).toEqual(['S3.1', 'S3.8']);
  });

  it('places core concepts before non-core concepts within a competency', () => {
    const view = buildCertificateView(completeRecord, concepts);
    const numberCompetency = view.groups.find(group => group.competency === 'Numeral representation');

    expect(numberCompetency?.concepts.map(row => row.core)).toEqual([true, false]);
  });

  it('does not make an incomplete record printable and exposes unassessed concepts', () => {
    const record: CertificateRecord = {
      decisionSnapshot: {
        outcome: 'incomplete',
        conceptLevels: { 'S3.1': 'Proficient' },
        unassessedConcepts: ['S3.2'],
      },
    };

    const view = buildCertificateView(record, concepts);

    expect(view.canPrint).toBe(false);
    expect(view.notYetAssessed).toEqual(['S3.2']);
    expect(view.groups.flatMap(group => group.concepts).map(row => row.id)).toEqual(['S3.1']);
  });

  it('uses the concept id when a title is missing and groups unmapped concepts under Other', () => {
    const view = buildCertificateView(completeRecord, [
      { id: 'S9.9', competency: null, core: true },
    ]);

    expect(view.groups[0].competency).toBe('Other');
    expect(view.groups[0].concepts[0].title).toBe('S9.9');
  });

  it('does not allow printing when an eligible legacy record has no conceptLevels', () => {
    const legacyRecord: CertificateRecord = {
      id: 'legacy-record',
      decisionSnapshot: { outcome: 'eligible' },
    };

    const view = buildCertificateView(legacyRecord, concepts);

    expect(view.canPrint).toBe(false);
    expect(view.hasConceptLevels).toBe(false);
    expect(view.groups).toEqual([]);
    expect(view.certificateId).toBe('legacy-record');
    expect(view.issuedAt).toBe('Not available');
  });

  it.each([
    ['null', null as never],
    ['empty', {}],
  ])('does not allow a complete record with %s conceptLevels to print', (_label, conceptLevels) => {
    const record: CertificateRecord = {
      ...completeRecord,
      decisionSnapshot: {
        outcome: 'complete',
        conceptLevels,
      },
    };

    const view = buildCertificateView(record, concepts);

    expect(view.canPrint).toBe(false);
    expect(view.hasConceptLevels).toBe(false);
    expect(view.groups).toEqual([]);
    expect(view.notYetAssessed).toEqual(['S3.1', 'S3.2']);
  });

  it('does not allow printing when the class has no core concept configuration', () => {
    const view = buildCertificateView(completeRecord, []);

    expect(view.canPrint).toBe(false);
  });

  it('does not include prohibited assessment wording in the certificate view', () => {
    const view = buildCertificateView(completeRecord, concepts);
    const output = JSON.stringify(view).toLowerCase();

    for (const word of ['pass', 'fail', 'score', 'mark']) {
      expect(output).not.toContain(word);
    }
  });

  it('does not allow printing for an old eligible outcome, even when it has some levels', () => {
    const oldEngineRecord: CertificateRecord = {
      ...completeRecord,
      decisionSnapshot: {
        ...completeRecord.decisionSnapshot,
        outcome: 'eligible',
        conceptLevels: { 'S3.1': 'Proficient' },
      },
    };

    expect(buildCertificateView(oldEngineRecord, concepts).canPrint).toBe(false);
  });

  it('supports the current engine insufficient_evidence outcome and unassessedTopics field', () => {
    const record: CertificateRecord = {
      decisionSnapshot: {
        outcome: 'insufficient_evidence',
        conceptLevels: { 'S3.1': 'Proficient' },
        unassessedTopics: ['S3.2'],
      },
    };

    const view = buildCertificateView(record, concepts);

    expect(view.canPrint).toBe(false);
    expect(view.notYetAssessed).toEqual(['S3.2']);
  });

  it('exposes below-threshold topics for a not-eligible engine decision without permitting printing', () => {
    const record: CertificateRecord = {
      decisionSnapshot: {
        outcome: 'not_eligible',
        missingTopics: ['Number Sense'],
        unassessedTopics: ['Patterns'],
      },
    };

    const view = buildCertificateView(record, concepts);

    expect(view.canPrint).toBe(false);
    expect(view.outcome).toBe('not_eligible');
    expect(view.belowThreshold).toEqual(['Number Sense']);
    expect(view.notYetAssessed).toEqual(['Patterns']);
  });

  it('keeps a required core concept visible when its level is missing from a complete record', () => {
    const recordWithMissingCoreLevel: CertificateRecord = {
      ...completeRecord,
      decisionSnapshot: {
        ...completeRecord.decisionSnapshot,
        conceptLevels: {
          'S3.2': 'Progressive',
          'S3.8': 'Beginner',
        },
      },
    };

    const view = buildCertificateView(recordWithMissingCoreLevel, concepts);
    const coreRow = view.groups.flatMap(group => group.concepts).find(row => row.id === 'S3.1');

    expect(view.canPrint).toBe(false);
    expect(coreRow?.level).toBe('Not available');
    expect(coreRow?.core).toBe(true);
    expect(view.notYetAssessed).toContain('S3.1');
  });

  it('does not invent a row for an unassessed non-core concept on a complete record', () => {
    const recordWithoutNonCoreLevel: CertificateRecord = {
      ...completeRecord,
      decisionSnapshot: {
        ...completeRecord.decisionSnapshot,
        conceptLevels: {
          'S3.1': 'Proficient',
          'S3.2': 'Progressive',
        },
      },
    };

    const view = buildCertificateView(recordWithoutNonCoreLevel, concepts);
    const ids = view.groups.flatMap(group => group.concepts).map(row => row.id);

    expect(ids.sort()).toEqual(['S3.1', 'S3.2']);
  });

  it('retains long concept lists so the print layout can paginate them', () => {
    const longConceptList: CertificateConcept[] = Array.from({ length: 48 }, (_, index) => ({
      id: `S6.${index + 1}`,
      title: `Concept ${index + 1}`,
      competency: index % 2 === 0 ? 'C-8.3' : 'C-8.5',
      core: index < 9,
    }));
    const conceptLevels = Object.fromEntries(
      longConceptList.map((concept, index) => [
        concept.id,
        index % 3 === 0 ? 'Beginner' : index % 3 === 1 ? 'Progressive' : 'Proficient',
      ])
    ) as Record<string, 'Beginner' | 'Progressive' | 'Proficient'>;
    const view = buildCertificateView({
      decisionSnapshot: { outcome: 'complete', conceptLevels },
    }, longConceptList);

    expect(view.groups.reduce((count, group) => count + group.concepts.length, 0)).toBe(48);
  });

  it('places the Other competency group last', () => {
    const recordWithUnmappedLevel: CertificateRecord = {
      ...completeRecord,
      decisionSnapshot: {
        ...completeRecord.decisionSnapshot,
        conceptLevels: {
          ...completeRecord.decisionSnapshot?.conceptLevels,
          'S9.9': 'Beginner',
        },
      },
    };
    const view = buildCertificateView(recordWithUnmappedLevel, [
      { id: 'S9.9', title: 'Unmapped concept', competency: null, core: false },
      { id: 'S3.1', title: 'Numerals to 10', competency: 'Numeral representation', core: true },
      { id: 'S3.2', title: 'Counts to 10', competency: 'Numbers and operations on numbers', core: true },
    ]);

    expect(view.groups.at(-1)?.competency).toBe('Other');
  });


  it('resolves all NCF competency headings to their Hindi translation keys and labels', () => {
    const englishCompetencies = en.certificate.competencies as Record<string, string>;
    const hindiCompetencies = hi.certificate.competencies as Record<string, string>;
    const englishKeys = Object.keys(englishCompetencies).sort();
    const hindiKeys = Object.keys(hindiCompetencies).sort();

    expect(englishKeys).toHaveLength(13);
    expect(hindiKeys).toEqual(englishKeys);

    for (const key of englishKeys) {
      const match = key.match(/^C_(\d+)_(\d+)$/);
      expect(match).not.toBeNull();
      if (!match) continue;

      const code = `C-${match[1]}.${match[2]}`;
      expect(getCompetencyTranslationKey(code)).toBe(`certificate.competencies.${key}`);
      expect(hindiCompetencies[key]?.trim()).toBeTruthy();
      expect(hindiCompetencies[key]).not.toBe(englishCompetencies[key]);
    }
  });

  it('normalizes single- and double-digit competency codes consistently', () => {
    expect(getCompetencyTranslationKey('C-8.3')).toBe('certificate.competencies.C_8_3');
    expect(getCompetencyTranslationKey('C-8.10')).toBe('certificate.competencies.C_8_10');
    expect(getCompetencyTranslationKey(' C-8.13 ')).toBe('certificate.competencies.C_8_13');
  });

  it('provides skill-certificate and level labels in English and Hindi', () => {
    expect(en.certificate.skill.title).toBeTruthy();
    expect(hi.certificate.skill.title).toBeTruthy();
    for (const level of ['Beginner', 'Progressing', 'Proficient', 'Not available'] as const) {
      expect(en.certificate.level[level]).toBeTruthy();
      expect(hi.certificate.level[level]).toBeTruthy();
    }
  });

  it('returns the same certificate id and issue date for repeated rendering', () => {
    const first = buildCertificateView(completeRecord, concepts);
    const second = buildCertificateView(completeRecord, concepts);

    expect(second.certificateId).toBe(first.certificateId);
    expect(second.issuedAt).toBe(first.issuedAt);
  });

  it('keeps the stored certificate id and issue date when concept levels change before reprinting', () => {
    const updatedRecord: CertificateRecord = {
      ...completeRecord,
      decisionSnapshot: {
        ...completeRecord.decisionSnapshot,
        conceptLevels: {
          ...completeRecord.decisionSnapshot?.conceptLevels,
          'S3.1': 'Beginner',
          'S3.2': 'Proficient',
        },
      },
    };

    const originalView = buildCertificateView(completeRecord, concepts);
    const updatedView = buildCertificateView(updatedRecord, concepts);
    const updatedRows = new Map(updatedView.groups.flatMap(group => group.concepts).map(row => [row.id, row]));

    expect(updatedRows.get('S3.1')?.level).toBe('Beginner');
    expect(updatedRows.get('S3.2')?.level).toBe('Proficient');
    expect(updatedView.certificateId).toBe(originalView.certificateId);
    expect(updatedView.issuedAt).toBe(originalView.issuedAt);
  });
  it('does not let metTopics hide a complete certificate in the panel', () => {
    expect(shouldShowEligibilityFeedback({
      outcome: 'complete',
      metTopics: ['Number Sense'],
      unassessedConcepts: [],
    }, true, 'active')).toBe(false);
  });

  it('shows only non-printable records in the eligibility feedback branch', () => {
    expect(shouldShowEligibilityFeedback({ outcome: 'incomplete', unassessedConcepts: ['S6.4'] }, false, 'active')).toBe(true);
    expect(shouldShowEligibilityFeedback({ outcome: 'eligible', metTopics: ['Number Sense'] }, false, 'active')).toBe(true);
    expect(shouldShowEligibilityFeedback({ outcome: 'incomplete', unassessedConcepts: ['S6.4'] }, false, 'review_needed')).toBe(false);
  });

  it('deduplicates duplicate concept metadata rows by concept id', () => {
    const view = buildCertificateView(
      {
        ...completeRecord,
        decisionSnapshot: {
          outcome: 'complete',
          conceptLevels: { 'S3.1': 'Proficient' },
          unassessedConcepts: [],
        },
      },
      [
        concepts[0],
        { ...concepts[0] },
      ],
    );
    expect(view.groups.flatMap(g => g.concepts)).toHaveLength(1);
  });

  it('keeps unknown/malformed concept IDs out and keeps unsupported outcomes non-printable', () => {
    const view = buildCertificateView(
      {
        ...completeRecord,
        decisionSnapshot: {
          outcome: 'unexpected_status' as unknown as 'complete',
          conceptLevels: {
            'S3.1': 'Proficient',
            'UNKNOWN-99': 'Proficient',
            'BAD_KEY': 'Beginner',
          },
          unassessedConcepts: [],
        },
      },
      [concepts[0]],
    );
    expect(view.canPrint).toBe(false);
    expect(view.groups.flatMap(g => g.concepts).map(row => row.id)).toEqual(['S3.1']);
    expect(shouldShowEligibilityFeedback(view.outcome ? { outcome: view.outcome } : null, view.canPrint, 'active')).toBe(false);
  });

  it('infers C-8.x competencyCode when a caller supplies a competency code in competency', () => {
    const view = buildCertificateView(
      {
        ...completeRecord,
        decisionSnapshot: {
          outcome: 'complete',
          conceptLevels: { 'S6.12': 'Progressive' },
          unassessedConcepts: [],
        },
      },
      [
        { id: 'S6.12', title: 'Fractions', core: true, competency: 'C-8.3' },
      ],
    );
    expect(view.groups[0].competencyCode).toBe('C-8.3');
    expect(getCompetencyTranslationKey(view.groups[0].competencyCode)).toBe('certificate.competencies.C_8_3');
  });

});
