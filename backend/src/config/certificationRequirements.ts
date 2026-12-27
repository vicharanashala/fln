/**
 * Core concept lists used by certificate and feedback views.
 *
 * Source: the class-wise table in issue #836. Balvatika's six entries are
 * confirmed in that issue; Class 1–3 entries are explicitly provisional
 * there and remain subject to curriculum-lead confirmation.
 *
 * Keep this policy out of route handlers so it can be replaced by the
 * approved requirements data when #836 / #844 is completed.
 */
export const CORE_CONCEPT_IDS_BY_CLASS: Record<number, ReadonlySet<string>> = {
  0: new Set(['S3.1', 'S3.2', 'S3.3', 'S3.4', 'S3.5', 'S3.7']),
  1: new Set(['S4.3', 'S4.4', 'S4.6', 'S4.7', 'S4.8', 'S4.9', 'S4.10']),
  2: new Set(['S5.1', 'S5.4', 'S5.5', 'S5.6', 'S5.7', 'S5.8', 'S5.11', 'S5.12']),
  3: new Set(['S6.4', 'S6.5', 'S6.6', 'S6.7', 'S6.8', 'S6.9', 'S6.10', 'S6.12', 'S6.13']),
};
