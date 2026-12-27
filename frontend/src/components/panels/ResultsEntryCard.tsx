// Results entry without a scanner: the teacher marks each question of a
// child's printed paper right, wrong or blank, gets the child's placement,
// then prints the personalized level worksheet. Scoring and level assignment
// happen on the server (POST /api/students/:id/diagnostic/results); this card
// only collects marks and shows what comes back.
import React, { useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { Student } from '../../types';
import { PageHeader } from './PanelShared';
import { apiFetch, withBase } from '../../services/apiClient';

type Mark = 'correct' | 'wrong' | 'blank';

interface PaperQuestion {
  questionId: string;
  number: number;
  prompt: string;
}

interface Placement {
  score: number;
  total: number;
  level: number;
  subLevel: number | null;
}

interface LevelInfo { levelNumber: number; levelName: string }
interface PendingLevel extends LevelInfo { attempts: number; fails: number; covered: boolean }
interface ClearedLevel extends LevelInfo { attempts: number; lastAt: string }
/** Where a child stands: levels they must still clear, levels cleared, and levels a teacher may add. */
interface AssessmentState { pending: PendingLevel[]; cleared: ClearedLevel[]; addableLevels: LevelInfo[] }
interface NextPaperLevel { levelNumber: number; levelName: string; count: number }
interface NextPaperShortfall { levelNumber: number; levelName: string; requested: number; added: number }
interface NextPaperBuilt {
  kind: 'diagnostic' | 'next';
  name: string;
  questionCount: number;
  levels: NextPaperLevel[];
  shortfalls: NextPaperShortfall[];
  paperUrl: string;
  keyUrl: string;
}

/** A PDF sent as base64, turned into a link the browser can open. */
function pdfUrlFrom(base64: string): string {
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
}

interface ResultsEntryCardProps {
  students: Student[];
  token: string;
  refreshStudents: () => void;
}

/** Questions on the diagnostic for a child's class, one from each of five levels spread across the class. */
const DIAGNOSTIC_QUESTIONS = 5;

const MARKS: { value: Mark; label: string }[] = [
  { value: 'correct', label: 'Correct' },
  { value: 'wrong', label: 'Wrong' },
  { value: 'blank', label: 'Blank' },
];

export const ResultsEntryCard: React.FC<ResultsEntryCardProps> = ({ students, token, refreshStudents }) => {
  const [studentId, setStudentId] = useState('');
  const [questions, setQuestions] = useState<PaperQuestion[]>([]);
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [worksheetLoading, setWorksheetLoading] = useState(false);
  const [worksheetError, setWorksheetError] = useState('');
  // The child's level (from the saved paper, then from the placement) decides whether a next paper can be built.
  const [paperLevel, setPaperLevel] = useState<number | null>(null);
  const [perLevel, setPerLevel] = useState(2);
  const [assessment, setAssessment] = useState<AssessmentState | null>(null);
  // Levels the teacher adds on top of the child's pending ones.
  const [extraLevels, setExtraLevels] = useState<number[]>([]);
  const [nextPaper, setNextPaper] = useState<NextPaperBuilt | null>(null);
  const [nextLoading, setNextLoading] = useState(false);
  const [nextError, setNextError] = useState('');

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  const loadAssessment = async (id: string) => {
    try {
      const res = await apiFetch(`/api/students/${encodeURIComponent(id)}/assessment-state`, { headers });
      setAssessment(res.ok ? await res.json() : null);
    } catch {
      setAssessment(null);
    }
  };

  const pickStudent = async (id: string, keepNextPaper = false) => {
    setStudentId(id);
    setQuestions([]);
    setMarks({});
    setPlacement(null);
    setError('');
    setWorksheetError('');
    if (!keepNextPaper) {
      setNextPaper(null);
      setNextError('');
      setPaperLevel(null);
      setExtraLevels([]);
    }
    setAssessment(null);
    if (!id) return;
    loadAssessment(id);
    setLoading(true);
    try {
      const res = await apiFetch(`/api/students/${encodeURIComponent(id)}/diagnostic/paper`, { headers });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not load the paper.');
        // No paper yet, but a child with a level can still have a next paper built.
        setPaperLevel(typeof data.currentLevel === 'number' ? data.currentLevel : null);
        return;
      }
      setQuestions(data.questions);
      setPaperLevel(typeof data.currentLevel === 'number' ? data.currentLevel : null);
      setMarks(Object.fromEntries(data.questions.map((q: PaperQuestion) => [q.questionId, 'blank'])));
    } catch {
      setError('Network error loading the paper.');
    } finally {
      setLoading(false);
    }
  };

  const markAll = (mark: Mark) => setMarks(Object.fromEntries(questions.map(q => [q.questionId, mark])));

  const submit = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/api/students/${encodeURIComponent(studentId)}/diagnostic/results`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ results: marks }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not save the results.');
        return;
      }
      const report = data.report || {};
      setPlacement({
        score: report.score,
        total: report.totalQuestions,
        level: report.recommendedLevel,
        subLevel: report.recommendedSubLevel ?? null,
      });
      setPaperLevel(typeof report.recommendedLevel === 'number' ? report.recommendedLevel : paperLevel);
      // The paper just graded is finished; its download links and summary no longer apply.
      setNextPaper(null);
      loadAssessment(studentId);
      refreshStudents();
    } catch {
      setError('Network error saving the results.');
    } finally {
      setLoading(false);
    }
  };

  const printWorksheet = async () => {
    setWorksheetLoading(true);
    setWorksheetError('');
    try {
      const res = await apiFetch('/api/worksheets/generate-level-pdf', {
        method: 'POST',
        headers,
        body: JSON.stringify({ studentId }),
      });
      const data = await res.json();
      if (res.ok && data.pdfUrl) {
        window.open(withBase(data.pdfUrl), '_blank');
      } else {
        setWorksheetError(data.error || 'Failed to generate the personalized worksheet.');
      }
    } catch {
      setWorksheetError('Network error generating the personalized worksheet.');
    } finally {
      setWorksheetLoading(false);
    }
  };

  /** The 5-question diagnostic for the child's class, or the next paper from the levels they missed. */
  const buildPaper = async (kind: 'diagnostic' | 'next') => {
    setNextLoading(true);
    setNextError('');
    try {
      const res = await apiFetch(
        `/api/students/${encodeURIComponent(studentId)}/${kind === 'diagnostic' ? 'class-diagnostic' : 'next-paper'}`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(kind === 'diagnostic' ? { questions: DIAGNOSTIC_QUESTIONS } : { questionsPerLevel: perLevel, extraLevels }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setNextError(data.error || 'The paper could not be built.');
        return;
      }
      setNextPaper({
        kind,
        name: data.name,
        questionCount: data.questionCount,
        levels: data.levels,
        shortfalls: data.shortfalls,
        paperUrl: pdfUrlFrom(data.paperPdfBase64),
        keyUrl: pdfUrlFrom(data.keyPdfBase64),
      });
      // The new paper is now the child's paper: load it so its results can be entered below.
      await pickStudent(studentId, true);
    } catch {
      setNextError('Network error building the paper.');
    } finally {
      setNextLoading(false);
    }
  };

  const canBuildNext = !!studentId && (paperLevel !== null || placement !== null || (assessment?.pending.length ?? 0) > 0);
  const toggleExtra = (level: number) => setExtraLevels(prev => (prev.includes(level) ? prev.filter(l => l !== level) : [...prev, level].sort((a, b) => a - b)));

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-6 shadow-sm space-y-4">
      <PageHeader
        title="Enter Results"
        desc="Mark each question on the child's printed paper, get the level, then print their personalized worksheet"
        icon={<ClipboardCheck className="h-5 w-5" />}
      />

      <select
        value={studentId}
        onChange={(e) => pickStudent(e.target.value)}
        className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg p-2.5 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
      >
        <option value="">Select a student whose class worksheet was printed</option>
        {students.map(s => (
          <option key={s.id} value={s.id}>{s.name} ({s.classGroup} {s.section})</option>
        ))}
      </select>

      {error && <p className="text-sm text-amber-600 dark:text-amber-400">{error}</p>}

      {questions.length > 0 && !placement && (
        <div className="space-y-3">
          <div className="flex gap-2 text-xs font-mono">
            <span className="text-slate-500 dark:text-slate-400 self-center">Mark all:</span>
            {MARKS.map(m => (
              <button
                key={m.value}
                onClick={() => markAll(m.value)}
                className="border border-slate-300 dark:border-slate-700 rounded-md px-2 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {m.label}
              </button>
            ))}
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg">
            {questions.map(q => (
              <div key={q.questionId} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="text-sm text-slate-800 dark:text-slate-100">
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-2">Q{q.number}</span>
                  {q.prompt}
                </span>
                <div className="flex gap-1 shrink-0">
                  {MARKS.map(m => (
                    <button
                      key={m.value}
                      onClick={() => setMarks(prev => ({ ...prev, [q.questionId]: m.value }))}
                      className={`text-xs font-semibold px-2.5 py-1 rounded-md border cursor-pointer ${
                        marks[q.questionId] === m.value
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <button
            onClick={submit}
            disabled={loading}
            className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm px-4 py-2.5 rounded-lg cursor-pointer"
          >
            {loading ? 'Saving…' : 'Save results and get level'}
          </button>
        </div>
      )}

      {studentId && (
        <div className="space-y-3 border border-indigo-200 dark:border-indigo-800 rounded-lg p-4">
          <p className="text-sm text-slate-800 dark:text-slate-100">
            <strong>Build a paper</strong>. First a short diagnostic ({DIAGNOSTIC_QUESTIONS} questions, each from a different level of the child's class). Every level the child gets wrong stays on their required list until they get it fully right. The next paper always includes the required levels, and you can add more.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => buildPaper('diagnostic')}
              disabled={nextLoading}
              className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm px-4 py-2.5 rounded-lg cursor-pointer"
            >
              {nextLoading ? 'Building…' : `Build ${DIAGNOSTIC_QUESTIONS}-question diagnostic`}
            </button>
            {canBuildNext && (
              <>
                <label className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  Questions per level{' '}
                  <select
                    value={perLevel}
                    onChange={(e) => setPerLevel(Number(e.target.value))}
                    className="ml-1 text-sm border border-slate-300 dark:border-slate-700 rounded-md p-1 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
                <button
                  onClick={() => buildPaper('next')}
                  disabled={nextLoading}
                  className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm px-4 py-2.5 rounded-lg cursor-pointer"
                >
                  {nextLoading ? 'Building…' : 'Build next paper'}
                </button>
              </>
            )}
          </div>
          {assessment && (assessment.pending.length > 0 || assessment.cleared.length > 0) && (
            <div className="space-y-2 text-sm text-slate-800 dark:text-slate-100">
              {assessment.pending.length > 0 && (
                <div>
                  <p className="font-semibold">Required levels <span className="font-normal text-xs text-slate-500 dark:text-slate-400">(missed and not cleared yet, always in the next paper)</span></p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {assessment.pending.map(l => (
                      <span key={l.levelNumber} className="inline-flex items-center gap-1 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-2 py-1 text-xs text-amber-800 dark:text-amber-200">
                        L{l.levelNumber} {l.levelName}
                        <span className="opacity-70">· tried {l.attempts}x{l.covered ? '' : ' · no templates yet'}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {assessment.cleared.length > 0 && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Cleared: {assessment.cleared.map(l => `L${l.levelNumber}`).join(', ')}
                </p>
              )}
            </div>
          )}
          {canBuildNext && assessment && assessment.addableLevels.length > 0 && (
            <details className="text-sm text-slate-800 dark:text-slate-100">
              <summary className="cursor-pointer font-semibold">
                Add more levels{extraLevels.length > 0 ? ` (${extraLevels.length} added: ${extraLevels.map(l => `L${l}`).join(', ')})` : ''}
              </summary>
              <div className="mt-2 grid gap-1 sm:grid-cols-2 max-h-56 overflow-y-auto pr-1">
                {assessment.addableLevels.map(l => (
                  <label key={l.levelNumber} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input type="checkbox" checked={extraLevels.includes(l.levelNumber)} onChange={() => toggleExtra(l.levelNumber)} />
                    L{l.levelNumber} {l.levelName}
                  </label>
                ))}
              </div>
            </details>
          )}
          {nextError && <p className="text-sm text-amber-600 dark:text-amber-400">{nextError}</p>}
          {nextPaper && (
            <div className="space-y-2 text-sm text-slate-800 dark:text-slate-100">
              <p>
                {nextPaper.kind === 'diagnostic' ? 'Diagnostic' : 'Next paper'}: {nextPaper.questionCount} questions from {nextPaper.levels.map(l => `L${l.levelNumber} ${l.levelName}${l.count > 1 ? ` (${l.count})` : ''}`).join(', ')}.
              </p>
              {nextPaper.shortfalls.length > 0 && (
                <p className="text-amber-600 dark:text-amber-400">
                  Not enough approved questions for {nextPaper.shortfalls.map(s => `L${s.levelNumber} ${s.levelName}`).join(', ')}. A superadmin can approve templates in the Template Builder.
                </p>
              )}
              <div className="flex gap-3">
                <a href={nextPaper.paperUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">Open the paper (PDF)</a>
                <a href={nextPaper.keyUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">Open the answer key (PDF)</a>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">This paper is now the child's paper. Mark it above once it has been written.</p>
            </div>
          )}
        </div>
      )}

      {placement && (
        <div className="space-y-3 border border-emerald-300 dark:border-emerald-700 rounded-lg p-4">
          <p className="text-sm text-slate-800 dark:text-slate-100">
            Scored <strong>{placement.score}/{placement.total}</strong>. Placed at{' '}
            <strong>Level {placement.level}{placement.subLevel != null ? `.${placement.subLevel}` : ''}</strong>.
          </p>
          <button
            onClick={printWorksheet}
            disabled={worksheetLoading}
            className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-sm px-4 py-2.5 rounded-lg cursor-pointer"
          >
            {worksheetLoading ? 'Generating…' : 'Print personalized worksheet'}
          </button>
          {worksheetError && <p className="text-sm text-amber-600 dark:text-amber-400">{worksheetError}</p>}
        </div>
      )}
    </div>
  );
};
