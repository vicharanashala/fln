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

interface ResultsEntryCardProps {
  students: Student[];
  token: string;
  refreshStudents: () => void;
}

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

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  const pickStudent = async (id: string) => {
    setStudentId(id);
    setQuestions([]);
    setMarks({});
    setPlacement(null);
    setError('');
    setWorksheetError('');
    if (!id) return;
    setLoading(true);
    try {
      const res = await apiFetch(`/api/students/${encodeURIComponent(id)}/diagnostic/paper`, { headers });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not load the paper.');
        return;
      }
      setQuestions(data.questions);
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
