// One child's progress by level: the levels they must still clear, the levels they have
// cleared (with attempts), and each graded paper. Read-only; the data comes from
// GET /api/students/:id/progress.
import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../services/apiClient';

interface ProgressLevel {
  levelNumber: number;
  levelName: string;
  status: 'pending' | 'cleared';
  attempts: number;
  passes: number;
  fails: number;
  lastResult: 'passed' | 'failed';
  lastAt: string;
}
interface ProgressPaper {
  reportId: string;
  number: number;
  date: string;
  score: number;
  total: number;
  levels: { levelNumber: number; levelName: string; result: 'passed' | 'failed' }[];
}
interface Progress {
  currentLevel: number | null;
  summary: { pendingCount: number; clearedCount: number; papersGraded: number; lastAssessedAt: string | null };
  levels: ProgressLevel[];
  papers: ProgressPaper[];
}

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

const heading = 'text-xs font-mono font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2';

export const LevelProgress: React.FC<{ studentId: string; token: string }> = ({ studentId, token }) => {
  const [data, setData] = useState<Progress | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    setData(null);
    (async () => {
      try {
        const res = await apiFetch(`/api/students/${encodeURIComponent(studentId)}/progress`, { headers: { Authorization: `Bearer ${token}` } });
        const body = await res.json();
        if (cancelled) return;
        if (!res.ok) setError(body.error || 'Could not load the progress.');
        else setData(body);
      } catch {
        if (!cancelled) setError('Network error loading the progress.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [studentId, token]);

  if (loading) return <p className="text-sm text-slate-500 dark:text-slate-400">Loading progress…</p>;
  if (error) return <p className="text-sm text-amber-600 dark:text-amber-400">{error}</p>;
  if (!data) return null;
  if (data.summary.papersGraded === 0 && data.levels.length === 0) {
    return <p className="text-sm text-slate-500 dark:text-slate-400">No graded paper yet. Build a diagnostic under Assessment, then enter the results; the child's progress by level shows here.</p>;
  }

  const required = data.levels.filter(l => l.status === 'pending');
  const cleared = data.levels.filter(l => l.status === 'cleared');
  const tile = (label: string, value: string | number, tone = 'text-slate-900 dark:text-white') => (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
      <div className="text-[10px] font-mono uppercase text-slate-400 dark:text-slate-500">{label}</div>
      <div className={`text-xl font-bold ${tone}`}>{value}</div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {tile('Required levels', data.summary.pendingCount, data.summary.pendingCount > 0 ? 'text-amber-600 dark:text-amber-400' : undefined)}
        {tile('Cleared levels', data.summary.clearedCount, 'text-emerald-600 dark:text-emerald-400')}
        {tile('Papers graded', data.summary.papersGraded)}
        {tile('Last assessed', day(data.summary.lastAssessedAt))}
      </div>

      <div>
        <h4 className={heading}>Required levels <span className="normal-case font-normal">(missed and not cleared yet, always in the next paper)</span></h4>
        {required.length === 0 ? (
          <p className="text-sm text-emerald-700 dark:text-emerald-400">Nothing outstanding. Every level asked so far has been cleared.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {required.map(l => (
              <span key={l.levelNumber} className="rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-2 py-1 text-xs text-amber-800 dark:text-amber-200">
                L{l.levelNumber} {l.levelName} <span className="opacity-70">· tried {l.attempts}x, missed {l.fails}x</span>
              </span>
            ))}
          </div>
        )}
      </div>

      <div>
        <h4 className={heading}>Every level asked about</h4>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 dark:text-slate-500">
                <th className="py-1 pr-3">Level</th><th className="py-1 pr-3">Status</th><th className="py-1 pr-3">Tried</th><th className="py-1 pr-3">Right</th><th className="py-1 pr-3">Missed</th><th className="py-1">Last asked</th>
              </tr>
            </thead>
            <tbody>
              {[...required, ...cleared].map(l => (
                <tr key={l.levelNumber} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-1.5 pr-3 text-slate-800 dark:text-slate-100">L{l.levelNumber} {l.levelName}</td>
                  <td className="py-1.5 pr-3">
                    <span className={`rounded px-1.5 py-0.5 font-mono font-bold ${l.status === 'pending' ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300' : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'}`}>
                      {l.status === 'pending' ? 'Required' : 'Cleared'}
                    </span>
                  </td>
                  <td className="py-1.5 pr-3">{l.attempts}</td>
                  <td className="py-1.5 pr-3">{l.passes}</td>
                  <td className="py-1.5 pr-3">{l.fails}</td>
                  <td className="py-1.5">{day(l.lastAt || null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h4 className={heading}>Graded papers (newest first)</h4>
        <div className="space-y-2">
          {data.papers.map(p => (
            <div key={p.reportId} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-slate-800 dark:text-slate-100">Paper {p.number} · {day(p.date)}</span>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{p.score}/{p.total} right</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {p.levels.map(l => (
                  <span key={l.levelNumber} title={l.levelName} className={`rounded px-1.5 py-0.5 text-[10px] font-mono font-bold ${l.result === 'failed' ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300' : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'}`}>
                    L{l.levelNumber} {l.result === 'failed' ? 'missed' : 'right'}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
