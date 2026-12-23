import React from 'react';

export type AssessmentModeValue = 'written' | 'observed' | 'both';

/**
 * The colour of each assessment mode in the "Existing questions" table:
 * grey for written, amber for observed, blue for both. A template saved before
 * the mode existed has none, and is shown as written.
 */
export const assessmentModeBadgeClass = (mode: AssessmentModeValue): string => {
  if (mode === 'observed') {
    return 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';
  }
  if (mode === 'both') {
    return 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800';
  }
  return 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700';
};

export const AssessmentModeBadge: React.FC<{ mode?: AssessmentModeValue | null }> = ({ mode }) => {
  const shown: AssessmentModeValue = mode ?? 'written';
  return (
    <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-medium ${assessmentModeBadgeClass(shown)}`}>
      {shown}
    </span>
  );
};
