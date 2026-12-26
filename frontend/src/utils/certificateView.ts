export type CertificateConceptLevel = 'Beginner' | 'Progressive' | 'Proficient';
export type CertificateLevelLabel = 'Beginner' | 'Progressing' | 'Proficient' | 'Not available';

export const LEVEL_LABEL: Record<CertificateConceptLevel, CertificateLevelLabel> = {
  Beginner: 'Beginner',
  Progressive: 'Progressing',
  Proficient: 'Proficient',
};

export const LEVEL_ICON: Record<CertificateConceptLevel, string> = {
  Beginner: '🌱',
  Progressive: '🌿',
  Proficient: '🌸',
};

const LEVEL_RANK: Record<CertificateConceptLevel, number> = {
  Beginner: 0,
  Progressive: 1,
  Proficient: 2,
};

/**
 * Resolve API competency codes to the locale dictionary key convention.
 * Example: C-8.10 becomes certificate.competencies.C_8_10.
 */
export function getCompetencyTranslationKey(competencyCode: string): string {
  const normalizedCode = competencyCode.trim().replace(/[.-]/g, '_');
  return `certificate.competencies.${normalizedCode}`;
}

export interface CertificateConcept {
  id: string;
  title?: string | null;
  competency?: string | null;
  competencyCode?: string | null;
  core?: boolean;
}

export interface CertificationDecisionSnapshot {
  outcome?: string;
  conceptLevels?: Record<string, CertificateConceptLevel>;
  unassessedConcepts?: string[];
  unassessedTopics?: string[];
  missingTopics?: string[];
  metTopics?: string[];
}

export interface CertificateEligibilityPreview {
  classNumber: number;
  level: number;
  decision: CertificationDecisionSnapshot;
}

export interface CertificateRecord {
  id?: string;
  certificateId?: string;
  studentId?: string;
  classNumber?: number;
  level?: number;
  status?: 'active' | 'review_needed' | 'revoked';
  issuedAt?: string;
  createdAt?: string;
  updatedAt?: string;
  decisionSnapshot?: CertificationDecisionSnapshot;
}

export interface CertificateViewRow {
  id: string;
  title: string;
  icon: string;
  level: CertificateLevelLabel;
  core: boolean;
  competencyCode?: string;
}

export interface CertificateCompetencyGroup {
  competency: string;
  competencyCode?: string;
  level: CertificateLevelLabel;
  concepts: CertificateViewRow[];
}

export interface CertificateView {
  canPrint: boolean;
  hasConceptLevels: boolean;
  certificateId: string;
  issuedAt: string;
  groups: CertificateCompetencyGroup[];
  notYetAssessed: string[];
  belowThreshold: string[];
  outcome?: string;
}

const isConceptLevel = (value: unknown): value is CertificateConceptLevel =>
  value === 'Beginner' || value === 'Progressive' || value === 'Proficient';

const lowestLevel = (levels: CertificateConceptLevel[]): CertificateLevelLabel => {
  if (levels.length === 0) return 'Not available';
  return LEVEL_LABEL[levels.reduce((lowest, current) =>
    LEVEL_RANK[current] < LEVEL_RANK[lowest] ? current : lowest
  )];
};

/**
 * Convert a stored certification into presentation-ready rows.
 * This helper is deliberately independent of React so it can be tested
 * without rendering the certificate panel.
 */
export function buildCertificateView(
  cert: CertificateRecord,
  concepts: CertificateConcept[],
): CertificateView {
  const snapshot = cert.decisionSnapshot;
  const conceptLevels = snapshot?.conceptLevels;
  const hasConceptLevels = !!conceptLevels
    && Object.values(conceptLevels).some(isConceptLevel);
  const isComplete = snapshot?.outcome === 'complete';
  const coreConcepts = concepts.filter(concept => concept.core === true);
  const allCoreConceptsHaveLevels = coreConcepts.length > 0
    && coreConcepts.every(concept => isConceptLevel(conceptLevels?.[concept.id]));
  const missingCoreConceptIds = isComplete
    ? coreConcepts
      .filter(concept => !isConceptLevel(conceptLevels?.[concept.id]))
      .map(concept => concept.id)
    : [];
  const rowsByCompetency = new Map<string, Array<{
    row: CertificateViewRow;
    rawLevel?: CertificateConceptLevel;
  }>>();

  const seenConceptIds = new Set<string>();
  for (const concept of concepts) {
    if (!concept.id || seenConceptIds.has(concept.id)) continue;
    seenConceptIds.add(concept.id);

    const rawLevel = conceptLevels?.[concept.id];
    // A legacy/empty record must not be rendered as a certificate of skills
    // whose levels are unavailable.
    if (!hasConceptLevels) continue;
    // Keep missing core rows visible on a complete record, but never print it
    // until every core concept has a real level.
    if (!isConceptLevel(rawLevel) && !(isComplete && concept.core === true)) {
      continue;
    }

    const competency = concept.competency?.trim() || 'Other';
    const resolvedCompetencyCode =
      concept.competencyCode?.trim() ||
      (/^C-\d+\.\d+$/.test(competency) ? competency : undefined);
    const row: CertificateViewRow = {
      id: concept.id,
      title: concept.title?.trim() || concept.id,
      icon: isConceptLevel(rawLevel) ? LEVEL_ICON[rawLevel] : '○',
      level: isConceptLevel(rawLevel) ? LEVEL_LABEL[rawLevel] : 'Not available',
      core: concept.core === true,
      competencyCode: resolvedCompetencyCode,
    };

    const group = rowsByCompetency.get(competency) ?? [];
    group.push({ row, rawLevel: isConceptLevel(rawLevel) ? rawLevel : undefined });
    rowsByCompetency.set(competency, group);
  }

  const groups = Array.from(rowsByCompetency, ([competency, entries]) => {
    // Core concepts are shown first within each competency.
    entries.sort((a, b) => Number(b.row.core) - Number(a.row.core));
    const assessedLevels = entries
      .map(entry => entry.rawLevel)
      .filter((level): level is CertificateConceptLevel => level !== undefined);

    return {
      competency,
      competencyCode: entries.find(entry => entry.row.competencyCode)?.row.competencyCode,
      level: lowestLevel(assessedLevels),
      concepts: entries.map(entry => entry.row),
    };
  });

  groups.sort((a, b) => {
    if (a.competency === 'Other') return b.competency === 'Other' ? 0 : 1;
    if (b.competency === 'Other') return -1;
    return a.competency.localeCompare(b.competency);
  });

  return {
    canPrint: isComplete && hasConceptLevels && allCoreConceptsHaveLevels,
    hasConceptLevels,
    certificateId: cert.certificateId || cert.id || 'Not available',
    issuedAt: cert.issuedAt || 'Not available',
    groups,
    notYetAssessed: [...new Set([
      ...(snapshot?.unassessedConcepts ?? []),
      ...(snapshot?.unassessedTopics ?? []),
      ...missingCoreConceptIds,
    ])],
    belowThreshold: [...new Set(snapshot?.missingTopics ?? [])],
    outcome: snapshot?.outcome,
  };
}


/**
 * Do not let legacy topic feedback mask an actual printable certificate.
 * The same selector is used by CertificatesPanel and its regression tests.
 */
export function shouldShowEligibilityFeedback(
  snapshot: CertificationDecisionSnapshot | null | undefined,
  certificateCanPrint: boolean,
  certificationStatus?: CertificateRecord['status'] | null,
): boolean {
  if (!snapshot || certificateCanPrint || snapshot.outcome === 'complete') return false;
  if (certificationStatus && certificationStatus !== 'active') return false;
  return ['eligible', 'incomplete', 'insufficient_evidence', 'not_eligible']
    .includes(snapshot.outcome ?? '')
    || (snapshot.metTopics?.length ?? 0) > 0
    || (snapshot.missingTopics?.length ?? 0) > 0
    || (snapshot.unassessedConcepts?.length ?? 0) > 0
    || (snapshot.unassessedTopics?.length ?? 0) > 0;
}
