import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  buildParentCopyData,
  FeedbackCopyMode,
  FeedbackReport,
  getCompetencyHeading,
  getCycleLabel,
  getTeacherLevelLabel,
  LEVEL_BADGE_CLASSES,
  LEVEL_ICON,
  type ConceptFeedbackItem,
  type ConceptLevel,
  type TranslateFn,
} from '../../utils/feedbackView';

function badgePrintClass(level: ConceptLevel): string {
  switch (level) {
    case 'Proficient':
      return 'feedback-badge--proficient';
    case 'Progressive':
      return 'feedback-badge--progressive';
    case 'Beginner':
      return 'feedback-badge--beginner';
  }
}

function formatEvidenceTag(
  concept: ConceptFeedbackItem,
  t: TranslateFn,
): string {
  const parts: string[] = [];
  if (concept.writtenEvidence) {
    parts.push(
      t('feedback.teacher.writtenTag', 'W {{correct}}/{{attempts}}', {
        correct: concept.writtenEvidence.correct,
        attempts: concept.writtenEvidence.attempts,
      }),
    );
  }
  if (concept.observedEvidence) {
    parts.push(t('feedback.teacher.observedTag', 'Obs'));
  }
  if (concept.evidenceConflict) {
    parts.push(t('feedback.teacher.conflictTag', 'conflict'));
  }
  if (concept.evidenceCompleteness === 'partial' && concept.missingEvidenceModes.length > 0) {
    parts.push(
      t('feedback.teacher.partialTag', 'partial: missing {{modes}}', {
        modes: concept.missingEvidenceModes.join(', '),
      }),
    );
  }
  return parts.join(' · ');
}

export interface FeedbackPrintReportProps {
  report: FeedbackReport;
  copyMode: FeedbackCopyMode;
  sheetRef?: React.RefObject<HTMLDivElement | null>;
}

export const FeedbackPrintReport: React.FC<FeedbackPrintReportProps> = ({
  report,
  copyMode,
  sheetRef,
}) => {
  const { t, i18n } = useTranslation();
  const translate: TranslateFn = (key, defaultValue, options) =>
    String(t(key, { defaultValue, ...(options ?? {}) }));
  const catalog = report.conceptCatalog ?? {};
  const titleOf = (id: string) => catalog[id]?.title ?? id;
  const cycleLabel = getCycleLabel(report.cycle, translate);
  const dateLocale = (i18n.resolvedLanguage || i18n.language || 'en').startsWith('hi') ? 'hi-IN' : 'en-IN';
  const studentDisplayId = report.displayId || report.studentId;
  const classDisplay = report.section ? `${report.classGroup} · ${report.section}` : report.classGroup;

  const formattedDate = report.lastAssessedAt
    ? new Date(report.lastAssessedAt).toLocaleDateString(dateLocale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : null;

  if (copyMode === 'parent') {
    const parent = buildParentCopyData(report, translate);
    const parentTitle = t(
      'feedback.parent.title',
      'Learning Progress Update — Parent Copy',
    );

    return (
      <article
        ref={sheetRef}
        data-feedback-print-report="parent"
        className="feedback-print-sheet bg-white text-slate-900 border border-slate-200 rounded-xl p-5 shadow-sm"
      >
        <header className="feedback-print-header border-b-2 border-teal-700 pb-3 mb-4">
          <div className="feedback-print-header-top flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="feedback-print-title text-lg font-bold text-slate-900">
                {parentTitle}
              </h3>
              <p className="feedback-print-subtitle text-xs text-slate-600">
                {t(
                  'feedback.parent.subtitle',
                  'Constructive classroom snapshot for home support',
                )}
              </p>
            </div>
            <span className="feedback-cycle-badge text-xs font-semibold px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
              {cycleLabel}
            </span>
          </div>

          <div className="feedback-print-meta flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-700 mt-2">
            <span>
              <strong>{t('feedback.meta.student', 'Student')}:</strong> {report.studentName}
            </span>
            <span>
              <strong>{t('feedback.meta.class', 'Class')}:</strong> {classDisplay}
            </span>
            {report.schoolName && (
              <span>
                <strong>{t('feedback.meta.school', 'School')}:</strong> {report.schoolName}
              </span>
            )}
            <span>
              <strong>{t('feedback.meta.cycle', 'Cycle')}:</strong> {cycleLabel}
            </span>
          </div>
        </header>

        <div className="feedback-summary-grid-2 grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
          <section
            className={`feedback-box feedback-box--emerald rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 ${
              parent.strengths.length > 8 ? 'feedback-box--span-full md:col-span-2' : ''
            }`}
          >
            <h4 className="feedback-box-title text-xs font-bold uppercase tracking-wide text-emerald-900 mb-1.5">
              {LEVEL_ICON.Proficient} {t('feedback.parent.strengthsTitle', 'What Your Child Does Well')}
            </h4>
            {parent.strengths.length > 0 ? (
              <ul
                className={
                  parent.strengths.length > 8
                    ? 'feedback-list--chips flex flex-wrap gap-1.5 text-xs text-slate-800'
                    : 'feedback-list list-disc pl-4 space-y-1 text-xs text-slate-800'
                }
              >
                {parent.strengths.map(item => (
                  <li
                    key={item.id}
                    className={
                      parent.strengths.length > 8
                        ? 'px-2 py-0.5 rounded bg-white border border-emerald-200 text-[11px]'
                        : undefined
                    }
                  >
                    {item.title}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-700">
                {parent.exploredSkills.length === 0
                  ? t(
                      'feedback.parent.strengthsEmpty',
                      'Classroom activities for this cycle are still being gathered.',
                    )
                  : t(
                      'feedback.parent.strengthsEmerging',
                      'Your child is steadily building early foundations through classroom practice.',
                    )}
              </p>
            )}
          </section>

          <section
            className={`feedback-box feedback-box--sky rounded-lg border border-sky-200 bg-sky-50/60 p-3 ${
              parent.strengths.length > 8 ? 'feedback-box--span-full md:col-span-2' : ''
            }`}
          >
            <h4 className="feedback-box-title text-xs font-bold uppercase tracking-wide text-sky-900 mb-1.5">
              {LEVEL_ICON.Progressive} {t('feedback.parent.areasTitle', 'Areas to Practise Together & Home Activities')}
            </h4>
            {parent.practiceAreas.length > 0 ? (
              <ul className="feedback-list list-disc pl-4 space-y-1.5 text-xs text-slate-800">
                {parent.practiceAreas.map(area => (
                  <li key={area.conceptId}>
                    <span className="font-semibold text-slate-900">{area.title}:</span>{' '}
                    <span>{area.homeActivity}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-700">
                {parent.exploredSkills.length > 0
                  ? t(
                      'feedback.parent.areasEmptyStrong',
                      'Great progress across the checked topics! Keep playing everyday counting and pattern games together.',
                    )
                  : t(
                      'feedback.parent.areasEmptyNone',
                      'Specific home practice ideas will appear once classroom activities are recorded for this cycle.',
                    )}
              </p>
            )}
          </section>
        </div>

        {parent.exploredSkills.length > 0 && (
          <section className="mb-3">
            <h4 className="feedback-box-title text-xs font-bold uppercase tracking-wide text-slate-700 mb-2">
              {t('feedback.parent.skillsTitle', 'Skills Practised in This Cycle')}
            </h4>
            <div className="feedback-comp-grid grid grid-cols-1 md:grid-cols-2 gap-2">
              {parent.exploredSkills.map(skill => (
                <div
                  key={skill.id}
                  className="feedback-concept-row feedback-box flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs"
                >
                  <span className="feedback-concept-name text-slate-800">{skill.title}</span>
                  <span
                    className={`feedback-badge ${badgePrintClass(skill.level)} inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${LEVEL_BADGE_CLASSES[skill.level]}`}
                  >
                    <span aria-hidden="true">{skill.icon}</span>
                    <span>{skill.levelLabel}</span>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {parent.notYetChecked.length > 0 && (
          <section className="feedback-box feedback-box--slate rounded-lg border border-slate-200 bg-slate-50 p-3">
            <h4 className="feedback-box-title text-xs font-bold text-slate-700 mb-1">
              {t('feedback.parent.unassessedTitle', 'Skills Not Yet Checked in This Cycle')} ({parent.notYetChecked.length})
            </h4>
            <p className="text-[11px] text-slate-600 mb-1.5">
              {t(
                'feedback.parent.unassessedBody',
                'The teacher will introduce and check these topics in upcoming classroom sessions.',
              )}
            </p>
            <div className="feedback-pills flex flex-wrap gap-1.5">
              {parent.notYetChecked.map(item => (
                <span
                  key={item.id}
                  className="feedback-pill text-[11px] px-2 py-0.5 rounded bg-white text-slate-700 border border-slate-200"
                >
                  {item.title}
                </span>
              ))}
            </div>
          </section>
        )}

        <footer className="feedback-footer-note mt-3 pt-2 border-t border-slate-200 text-[11px] text-slate-500 flex flex-wrap justify-between gap-2">
          <span>
            {t('feedback.parent.footerNote', 'Prepared with the classroom teacher to support joyful practice at home.')}
          </span>
        </footer>
      </article>
    );
  }

  // Teacher Copy (full canonical evidence, NCF-FS competencies, S-codes & prerequisites)
  const teacherTitle = t(
    'feedback.teacher.title',
    'FLN Per-Concept Feedback Report — Teacher Copy',
  );

  return (
    <article
      ref={sheetRef}
      data-feedback-print-report="teacher"
      className="feedback-print-sheet bg-white text-slate-900 border border-slate-200 rounded-xl p-5 shadow-sm"
    >
      <header className="feedback-print-header border-b-2 border-teal-700 pb-3 mb-4">
        <div className="feedback-print-header-top flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="feedback-print-title text-lg font-bold text-slate-900">
              {teacherTitle}
            </h3>
            <p className="feedback-print-subtitle text-xs text-slate-600">
              {t(
                'feedback.teacher.subtitle',
                'Evidence-based competency summary (NCF-FS aligned)',
              )}
            </p>
          </div>
          <span className="feedback-cycle-badge text-xs font-semibold px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
            {cycleLabel}
          </span>
        </div>

        <div className="feedback-print-meta flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700 mt-2">
          <span>
            <strong>{t('feedback.meta.student', 'Student')}:</strong> {report.studentName} ({studentDisplayId})
          </span>
          <span>
            <strong>{t('feedback.meta.class', 'Class')}:</strong> {classDisplay}
          </span>
          {report.schoolName && (
            <span>
              <strong>{t('feedback.meta.school', 'School')}:</strong> {report.schoolName}
            </span>
          )}
          {formattedDate && (
            <span>
              <strong>{t('feedback.meta.lastEvidence', 'Latest Evidence')}:</strong> {formattedDate}
            </span>
          )}
        </div>
      </header>

      <div className="feedback-summary-grid-3 grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
        <section
          className={`feedback-box feedback-box--emerald rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 ${
            report.strengths.length > 8 ? 'feedback-box--span-full md:col-span-3' : ''
          }`}
        >
          <h4 className="feedback-box-title text-xs font-bold uppercase tracking-wide text-emerald-900 mb-1.5">
            {LEVEL_ICON.Proficient} {t('feedback.teacher.strengthsTitle', 'Strengths')} ({report.strengths.length})
          </h4>
          {report.strengths.length > 0 ? (
            <ul
              className={
                report.strengths.length > 8
                  ? 'feedback-list--chips flex flex-wrap gap-1.5 text-xs text-slate-800'
                  : 'feedback-list list-disc pl-4 space-y-1 text-xs text-slate-800'
              }
            >
              {report.strengths.map(id => (
                <li
                  key={id}
                  className={
                    report.strengths.length > 8
                      ? 'px-2 py-0.5 rounded bg-white border border-emerald-200 text-[11px]'
                      : undefined
                  }
                >
                  <span className="font-mono text-[11px] font-semibold">{id}</span> {titleOf(id)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-600">
              {t('feedback.teacher.noStrengths', 'No concepts rated Proficient in this cycle yet.')}
            </p>
          )}
        </section>

        <section
          className={`feedback-box feedback-box--amber rounded-lg border border-amber-200 bg-amber-50/70 p-3 ${
            report.strengths.length > 8 && report.challenges.length > 8 ? 'md:col-span-2' : ''
          }`}
        >
          <h4 className="feedback-box-title text-xs font-bold uppercase tracking-wide text-amber-900 mb-1.5">
            {LEVEL_ICON.Beginner} {t('feedback.teacher.challengesTitle', 'Challenges')} ({report.challenges.length})
          </h4>
          {report.challenges.length > 0 ? (
            <ul
              className={
                report.challenges.length > 8
                  ? 'feedback-list--chips flex flex-wrap gap-1.5 text-xs text-slate-800'
                  : 'feedback-list list-disc pl-4 space-y-1 text-xs text-slate-800'
              }
            >
              {report.challenges.map(id => (
                <li
                  key={id}
                  className={
                    report.challenges.length > 8
                      ? 'px-2 py-0.5 rounded bg-white border border-amber-200 text-[11px]'
                      : undefined
                  }
                >
                  <span className="font-mono text-[11px] font-semibold">{id}</span> {titleOf(id)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-600">
              {t('feedback.teacher.noChallenges', 'No concepts rated Beginner in this cycle.')}
            </p>
          )}
        </section>

        <section className="feedback-box feedback-box--sky rounded-lg border border-sky-200 bg-sky-50/70 p-3">
          <h4 className="feedback-box-title text-xs font-bold uppercase tracking-wide text-sky-900 mb-1.5">
            {t('feedback.teacher.suggestionsTitle', 'Suggested Starting Points')} ({report.suggestions.length}/3)
          </h4>
          {report.suggestions.length > 0 ? (
            <ol className="feedback-list list-decimal pl-4 space-y-1 text-xs text-slate-800">
              {report.suggestions.map(id => (
                <li key={id}>
                  <span className="font-mono text-[11px] font-semibold">{id}</span> {titleOf(id)}
                  {catalog[id]?.core && (
                    <span className="feedback-meta-tag ml-1 text-[10px] font-semibold text-sky-800">
                      ({t('feedback.teacher.core', 'Core')})
                    </span>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-xs text-slate-600">
              {t('feedback.teacher.noSuggestions', 'No remediation starting points needed from current evidence.')}
            </p>
          )}
        </section>
      </div>

      {report.competencies.length > 0 && (
        <section className="mb-3">
          <h4 className="feedback-box-title text-xs font-bold uppercase tracking-wide text-slate-700 mb-2">
            {t('feedback.teacher.competenciesTitle', 'Per-Competency & Concept Breakdown')}
          </h4>
          <div className="feedback-comp-grid grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {report.competencies.map(group => (
              <div
                key={group.competencyCode}
                className="feedback-box rounded-lg border border-slate-200 bg-white p-2.5"
              >
                <div className="feedback-comp-head flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5 mb-1.5">
                  <span className="feedback-comp-name text-xs font-bold text-slate-900">
                    {getCompetencyHeading(group.competencyCode, group.competencyName, group.competency, translate)}
                  </span>
                  <span
                    className={`feedback-badge ${badgePrintClass(group.level)} inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${LEVEL_BADGE_CLASSES[group.level]}`}
                  >
                    <span aria-hidden="true">{LEVEL_ICON[group.level]}</span>
                    <span>{getTeacherLevelLabel(group.level, translate)}</span>
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {group.concepts.map(concept => {
                    const evTag = formatEvidenceTag(concept, translate);
                    return (
                      <div
                        key={concept.id}
                        className="feedback-concept-row flex items-center justify-between gap-2 py-1 text-xs"
                      >
                        <div className="feedback-concept-name text-slate-800">
                          <span className="font-mono text-[11px] font-semibold text-slate-700">
                            {concept.id}
                          </span>{' '}
                          <span>{concept.title}</span>
                          {concept.core && (
                            <span className="feedback-meta-tag ml-1 text-[10px] font-semibold text-indigo-700">
                              [{t('feedback.teacher.core', 'Core')}]
                            </span>
                          )}
                          {evTag && (
                            <span className="feedback-meta-tag ml-1 text-[10px] text-slate-500">
                              · {evTag}
                            </span>
                          )}
                        </div>
                        <span
                          className={`feedback-badge ${badgePrintClass(concept.level)} inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${LEVEL_BADGE_CLASSES[concept.level]}`}
                        >
                          <span aria-hidden="true">{LEVEL_ICON[concept.level]}</span>
                          <span>{getTeacherLevelLabel(concept.level, translate)}</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {report.notYetAssessed.length > 0 && (
        <section className="feedback-box feedback-box--slate rounded-lg border border-slate-200 bg-slate-50 p-3">
          <h4 className="feedback-box-title text-xs font-bold uppercase tracking-wide text-slate-700 mb-1.5">
            {t('feedback.teacher.notYetAssessedTitle', 'Not Yet Assessed')} ({report.notYetAssessed.length})
          </h4>
          <div className="feedback-pills flex flex-wrap gap-1.5">
            {report.notYetAssessed.map(id => (
              <span
                key={id}
                className="feedback-pill text-[11px] px-2 py-0.5 rounded bg-white text-slate-700 border border-slate-200"
              >
                <span className="font-mono font-semibold">{id}</span> {titleOf(id)}
              </span>
            ))}
          </div>
        </section>
      )}

      <footer className="feedback-footer-note mt-3 pt-2 border-t border-slate-200 text-[10px] text-slate-500 flex flex-wrap justify-between gap-2">
        <span>
          {t('feedback.teacher.footerRule', 'Competency level = lowest assessed concept · Suggestions prioritize core skills with satisfied prerequisites.')}
        </span>
        <span>
          {t('feedback.teacher.provisionalNote', 'Written 2-of-3 provisional rule')} ({report.ruleVersions.writtenMastery})
        </span>
      </footer>
    </article>
  );
};
