import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Printer, RefreshCw, AlertCircle, BookOpenCheck, Info } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';
import {
  createFeedbackRequestGuard,
  FEEDBACK_CYCLES,
  FeedbackCopyMode,
  FeedbackReport,
  fetchStudentFeedback,
  getCycleLabel,
  printFeedbackReport,
  type CycleName,
  type TranslateFn,
} from '../../utils/feedbackView';
import { FeedbackPrintReport } from './FeedbackPrintReport';

export interface StudentFeedbackTabProps {
  studentId: string;
  studentName: string;
  studentClassGroup: string;
  initialCycle?: CycleName;
  initialCopyMode?: FeedbackCopyMode;
  initialReport?: FeedbackReport | null;
  initialLoading?: boolean;
  initialError?: string | null;
  disableAutoFetch?: boolean;
}

export const StudentFeedbackTab: React.FC<StudentFeedbackTabProps> = ({
  studentId,
  studentName,
  studentClassGroup,
  initialCycle = 'Baseline',
  initialCopyMode = 'teacher',
  initialReport = null,
  initialLoading = false,
  initialError = null,
  disableAutoFetch = false,
}) => {
  const { t, i18n } = useTranslation();
  const translate: TranslateFn = (key, defaultValue, options) =>
    String(t(key, { defaultValue, ...(options ?? {}) }));
  const activeLang = (i18n.resolvedLanguage || i18n.language || 'en').startsWith('hi') ? 'hi' : 'en';
  const [cycle, setCycle] = useState<CycleName>(initialCycle);
  const [copyMode, setCopyMode] = useState<FeedbackCopyMode>(initialCopyMode);
  const [report, setReport] = useState<FeedbackReport | null>(initialReport);
  const [loading, setLoading] = useState<boolean>(initialLoading);
  const [error, setError] = useState<string | null>(initialError);
  const [reloadTick, setReloadTick] = useState(0);

  const guardRef = useRef(createFeedbackRequestGuard());
  const printSheetRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (disableAutoFetch || !studentId) return;

    const guard = guardRef.current;
    const seq = guard.next();
    const controller = new AbortController();

    // Clear stale feedback immediately on student or cycle switch
    setReport(null);
    setError(null);
    setLoading(true);

    fetchStudentFeedback(apiFetch, studentId, cycle, controller.signal)
      .then(data => {
        if (controller.signal.aborted || !guard.isCurrent(seq)) return;
        setReport(data);
        setError(null);
      })
      .catch(err => {
        if (err?.name === 'AbortError' || controller.signal.aborted || !guard.isCurrent(seq)) {
          return;
        }
        setError(
          typeof err?.message === 'string' && err.message
            ? err.message
            : t('feedback.errors.loadFailed', 'Could not load feedback report.'),
        );
        setReport(null);
      })
      .finally(() => {
        if (!controller.signal.aborted && guard.isCurrent(seq)) {
          setLoading(false);
        }
      });

    return () => {
      guard.invalidate();
      controller.abort();
    };
  }, [studentId, cycle, reloadTick, disableAutoFetch, t]);

  const handlePrint = async () => {
    const cycleLabel = getCycleLabel(cycle, translate);
    const copyLabel =
      copyMode === 'parent'
        ? t('feedback.controls.parentCopy', 'Parent Copy')
        : t('feedback.controls.teacherCopy', 'Teacher Copy');
    const title = `${studentName} - ${cycleLabel} - ${copyLabel}`;
    await printFeedbackReport(printSheetRef.current, title, activeLang);
  };

  return (
    <div className="space-y-4" data-testid="student-feedback-tab">
      {/* Controls bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-800/60 border border-slate-700 rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="feedback-cycle-select"
              className="text-xs font-medium text-slate-300"
            >
              {t('feedback.controls.cycleLabel', 'Assessment Cycle')}
            </label>
            <select
              id="feedback-cycle-select"
              aria-label={t('feedback.controls.cycleLabel', 'Assessment Cycle')}
              value={cycle}
              onChange={e => setCycle(e.target.value as CycleName)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              {FEEDBACK_CYCLES.map(c => (
                <option key={c} value={c}>
                  {getCycleLabel(c, translate)}
                </option>
              ))}
            </select>
          </div>

          <div
            role="group"
            aria-label={t('feedback.controls.copyModeLabel', 'Report Copy')}
            className="inline-flex rounded-lg bg-slate-900 p-0.5 border border-slate-700"
          >
            <button
              type="button"
              onClick={() => setCopyMode('teacher')}
              aria-pressed={copyMode === 'teacher'}
              className={`px-3 py-1 rounded-md text-xs font-medium transition ${
                copyMode === 'teacher'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {t('feedback.controls.teacherCopy', 'Teacher Copy')}
            </button>
            <button
              type="button"
              onClick={() => setCopyMode('parent')}
              aria-pressed={copyMode === 'parent'}
              className={`px-3 py-1 rounded-md text-xs font-medium transition ${
                copyMode === 'parent'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {t('feedback.controls.parentCopy', 'Parent Copy')}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handlePrint()}
          disabled={loading || !!error || !report}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium transition"
        >
          <Printer className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{t('feedback.controls.printReport', 'Print A4 Report')}</span>
        </button>
      </div>

      {/* Loading state */}
      {loading && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-center gap-2.5 bg-slate-800/40 border border-slate-700 rounded-xl p-8 text-sm text-slate-300"
        >
          <RefreshCw className="w-4 h-4 animate-spin text-teal-400" aria-hidden="true" />
          <span>
            {t('feedback.states.loading', 'Loading feedback for {{name}} ({{cycle}})...', {
              name: studentName,
              cycle: getCycleLabel(cycle, translate),
            })}
          </span>
        </div>
      )}

      {/* Error state */}
      {!loading && error && (
        <div
          role="alert"
          className="bg-rose-950/40 border border-rose-700/60 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-rose-200">
            <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold">
                {t('feedback.states.errorHeading', 'Feedback report unavailable')}
              </p>
              <p className="text-xs text-rose-300 mt-0.5">{error}</p>
              <p className="text-[11px] text-rose-400/90 mt-1">
                {studentName} · {studentClassGroup} · {getCycleLabel(cycle, translate)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReloadTick(v => v + 1)}
            className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 text-white text-xs font-medium transition"
          >
            {t('feedback.controls.retry', 'Retry')}
          </button>
        </div>
      )}

      {/* Empty assessment banner (still shows unassessed concepts report below) */}
      {!loading && !error && report && report.competencies.length === 0 && (
        <div
          role="status"
          className="bg-amber-950/30 border border-amber-700/50 rounded-xl p-4 flex items-start gap-2.5 text-amber-200"
        >
          <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs space-y-1">
            <p className="font-semibold text-amber-100">
              {t(
                'feedback.states.emptyHeading',
                'No completed assessments or observations recorded for this cycle yet.',
              )}
            </p>
            <p className="text-amber-300/90">
              {t(
                'feedback.states.emptyBody',
                'Once written worksheets or teacher observations are submitted for {{cycle}}, per-concept strengths, challenges, and suggestions will appear automatically.',
                { cycle: getCycleLabel(cycle, translate) },
              )}
            </p>
          </div>
        </div>
      )}

      {/* Report preview / printable sheet */}
      {!loading && !error && report && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 px-1">
            <BookOpenCheck className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
            <span>
              {copyMode === 'parent'
                ? t(
                    'feedback.preview.parentHint',
                    'Parent Copy preview — constructive home guidance and everyday practice ideas.',
                  )
                : t(
                    'feedback.preview.teacherHint',
                    'Teacher Copy preview — NCF-FS competencies, evidence sources, and core-first starting points.',
                  )}
            </span>
          </div>
          <FeedbackPrintReport
            report={report}
            copyMode={copyMode}
            sheetRef={printSheetRef}
          />
        </div>
      )}
    </div>
  );
};
