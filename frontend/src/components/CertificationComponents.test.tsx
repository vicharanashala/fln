import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import {
  CertificationConceptList,
  formatDecisionSnapshotSummary,
  type CertificationDecisionSnapshot,
} from './CertificationHistoryCard';

describe('Certification concept display (#844)', () => {
  it('renders concept IDs, levels, and unassessed concepts cleanly', () => {
    const snapshot: CertificationDecisionSnapshot = {
      outcome: 'incomplete',
      evaluatedAt: '2026-12-10T12:00:00.000Z',
      conceptLevels: {
        'S6.4': 'Proficient',
        'S6.5': 'Beginner',
        'S6.6': 'Progressive',
      },
      unassessedConcepts: ['S6.12'],
    };

    const html = renderToString(<CertificationConceptList decisionSnapshot={snapshot} />);
    expect(html).toContain('S6.4');
    expect(html).toContain('Proficient');
    expect(html).toContain('S6.5');
    expect(html).toContain('Beginner');
    expect(html).toContain('S6.6');
    expect(html).toContain('Progressive');
    expect(html).toContain('Not yet assessed');
    expect(html).toContain('S6.12');
    expect(formatDecisionSnapshotSummary(snapshot)).toBe(
      'S6.4:Proficient; S6.5:Beginner; S6.6:Progressive; unassessed:S6.12'
    );
  });

  it('does not crash on legacy metTopics records missing conceptLevels or unassessedConcepts', () => {
    const legacySnapshot = {
      evaluatedAt: '2026-08-01T00:00:00.000Z',
      metTopics: ['Number Sense'],
      missingTopics: [],
      unassessedTopics: [],
    } as unknown as CertificationDecisionSnapshot;

    const fullHtml = renderToString(<CertificationConceptList decisionSnapshot={legacySnapshot} />);
    const compactHtml = renderToString(<CertificationConceptList decisionSnapshot={legacySnapshot} compact />);
    expect(fullHtml).toBe('');
    expect(compactHtml).toContain('—');
    expect(formatDecisionSnapshotSummary(legacySnapshot)).toBe('');
  });
});
