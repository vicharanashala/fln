import type { NcfCompetencyCode } from './ncfCompetencies';

/** Display names for the NCF-FS Annexure 1 competency headings. */
export const NCF_COMPETENCY_NAME_BY_CODE: Record<NcfCompetencyCode, string> = {
  'C-8.1': 'Pre-number concepts',
  'C-8.2': 'Patterns',
  'C-8.3': 'Numbers and operations on numbers',
  'C-8.4': 'Seriation, classification and sorting',
  'C-8.5': 'Numeral representation',
  'C-8.6': 'Addition and subtraction',
  'C-8.7': 'Multiplication and division',
  'C-8.8': 'Shapes and spatial understanding',
  'C-8.9': 'Measurement: length, weight and capacity',
  'C-8.10': 'Time and calendar',
  'C-8.11': 'Money',
  'C-8.12': 'Mathematical communication and vocabulary',
  'C-8.13': 'Mathematical reasoning and problem solving',
};

export function getCompetencyName(conceptId: string): string | null {
  const code = Object.prototype.hasOwnProperty.call(
    NCF_COMPETENCY_NAME_BY_CODE,
    conceptId
  ) ? conceptId as NcfCompetencyCode : null;
  if (code) return NCF_COMPETENCY_NAME_BY_CODE[code];
  return null;
}
