// Class progress for the teacher: every child with their level, the levels they still have to
// clear, how many they have cleared and when they were last assessed. A row opens the child's
// full progress by level.
import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../services/apiClient';
import { Student } from '../../types';
import { PageHeader } from './PanelShared';
import { LevelProgress } from './LevelProgress';
import { GraduationCap } from 'lucide-react';

interface Summary { pending: number[]; clearedCount: number; lastAssessedAt: string | null }

export const StudentProgressPanel: React.FC<{ students: Student[]; token: string }> = ({ students, token }) => {
  const [open, setOpen] = useState<string | null>(null);
  const [onlyRequired, setOnlyRequired] = useState(false);
  const [summaries, setSummaries] = useState<Record<string, Summary>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const idsKey = students.map(s => s.id).join(',');
  useEffect(() => {
    if (students.length === 0) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    setError('');
    (async () => {
      try {
        // The server works the levels out from each child's graded papers, so children graded before levels were stored are right too.
        const res = await apiFetch('/api/students/progress-summary', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ studentIds: students.slice(0, 500).map(s => s.id) }),
        });
        const body = await res.json();
        if (cancelled) return;
        if (!res.ok) setError(body.error || 'Could not load the class progress.');
        else setSummaries(body.summaries ?? {});
      } catch {
        if (!cancelled) setError('Network error loading the class progress.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, token]);

  const rows = useMemo(() => {
    const list = students.map(s => {
      const sum = summaries[s.id];
      return { s, pending: [...(sum?.pending ?? [])].sort((a, b) => a - b), clearedCount: sum?.clearedCount ?? 0, last: sum?.lastAssessedAt ?? null };
    });
    const shown = onlyRequired ? list.filter(r => r.pending.length > 0) : list;
    // Children with the most required levels first: they are the ones who need the teacher.
    return [...shown].sort((a, b) => b.pending.length - a.pending.length || a.s.name.localeCompare(b.s.name));
  }, [students, summaries, onlyRequired]);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-6 shadow-sm space-y-4">
      <PageHeader title="Class Progress" desc="Required and cleared levels for every child, from their graded papers" icon={<GraduationCap className="h-5 w-5" />} />
      <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
        <input type="checkbox" checked={onlyRequired} onChange={e => setOnlyRequired(e.target.checked)} />
        Only children with required levels
      </label>
      {error && <p className="text-sm text-amber-600 dark:text-amber-400">{error}</p>}
      {loading ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading class progress…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{onlyRequired ? 'No child has a required level.' : 'No students to show.'}</p>
      ) : (
        <div className="space-y-2">
          {rows.map(({ s, pending, clearedCount, last }) => (
            <div key={s.id} className="border border-slate-200 dark:border-slate-700 rounded-lg">
              <button
                onClick={() => setOpen(open === s.id ? null : s.id)}
                aria-expanded={open === s.id}
                className="w-full flex flex-wrap items-center gap-x-4 gap-y-1 p-3 text-left cursor-pointer"
              >
                <div className="flex-1 min-w-[10rem]">
                  <div className="font-medium text-sm text-slate-900 dark:text-white">{s.name}</div>
                  <div className="text-xs text-slate-400 dark:text-slate-500">{s.classGroup} {s.section} · {s.currentLevel != null ? `Level ${s.currentLevel}` : 'not placed yet'}</div>
                </div>
                <div className="flex flex-wrap gap-1 min-w-[8rem]">
                  {pending.length === 0
                    ? <span className="text-xs text-slate-400 dark:text-slate-500">no required levels</span>
                    : pending.map(l => <span key={l} className="rounded bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 text-[10px] font-mono font-bold">L{l}</span>)}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 w-28">{clearedCount} cleared</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 w-28">{last ? new Date(last).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : 'not assessed'}</div>
              </button>
              {open === s.id && (
                <div className="border-t border-slate-200 dark:border-slate-700 p-4">
                  <LevelProgress studentId={s.id} token={token} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
