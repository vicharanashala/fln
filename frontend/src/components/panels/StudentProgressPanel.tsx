// Class progress for the teacher: every child with their level, the levels they still have to
// clear, how many they have cleared and when they were last assessed. A row opens the child's
// full progress by level.
// Issue #754: fetches bounded 200-row pages from GET /api/students with server-side search and
// fetches /api/students/progress-summary for the visible page rather than ?all=1.
import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../services/apiClient';
import { Student } from '../../types';
import { PageHeader } from './PanelShared';
import { LevelProgress } from './LevelProgress';
import { GraduationCap, Search, ChevronLeft, ChevronRight } from 'lucide-react';

interface Summary { pending: number[]; clearedCount: number; lastAssessedAt: string | null }

const PAGE_SIZE = 200;

export const StudentProgressPanel: React.FC<{ token: string }> = ({ token }) => {
  const [students, setStudents] = useState<Student[]>([]);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [onlyRequired, setOnlyRequired] = useState(false);
  const [summaries, setSummaries] = useState<Record<string, Summary>>({});
  const [summaryLoading, setSummaryLoading] = useState(false);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(timeout);
  }, [query]);

  useEffect(() => { setPage(1); }, [debouncedQuery]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String((page - 1) * PAGE_SIZE),
      sort: 'level',
    });
    if (debouncedQuery) params.set('q', debouncedQuery);

    apiFetch('/api/students?' + params.toString(), {
      headers: { Authorization: 'Bearer ' + token },
    }).then(async response => {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await response.json();
      if (cancelled) return;
      if (!Array.isArray(data)) throw new Error('Unexpected student list response');
      setStudents(data as Student[]);
      const count = Number(response.headers.get('X-Total-Count') || data.length);
      setTotal(Number.isFinite(count) ? count : data.length);
    }).catch(err => {
      if (cancelled) return;
      setStudents([]);
      setTotal(0);
      setError(err?.message || 'Unable to load students');
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });

    return () => { cancelled = true; };
  }, [token, page, debouncedQuery]);

  const idsKey = students.map(s => s.id).join(',');
  useEffect(() => {
    if (students.length === 0) {
      setSummaries({});
      setSummaryLoading(false);
      return;
    }
    let cancelled = false;
    setSummaryLoading(true);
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
        if (!cancelled) setSummaryLoading(false);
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

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-6 shadow-sm space-y-4">
      <PageHeader title="Class Progress" desc="Required and cleared levels for every child, from their graded papers" icon={<GraduationCap className="h-5 w-5" />} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[240px] flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Search by student name, ID, school, class or section"
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
            aria-label="Search students"
          />
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input type="checkbox" checked={onlyRequired} onChange={e => setOnlyRequired(e.target.checked)} />
            Only children with required levels
          </label>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {loading ? 'Loading…' : total.toLocaleString() + ' students'}
          </span>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-amber-600 dark:text-amber-400">{error}</p>}
      {(loading || summaryLoading) && students.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading class progress…</p>
      ) : rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
          {onlyRequired
            ? 'No child has a required level.'
            : debouncedQuery
              ? 'No students match this search.'
              : 'No students to show.'}
        </p>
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
      <div className="flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <span>
          {total === 0 ? '0 records' : 'Showing ' + ((page - 1) * PAGE_SIZE + 1).toLocaleString() + '–' + Math.min(page * PAGE_SIZE, total).toLocaleString() + ' of ' + total.toLocaleString()}
        </span>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setPage(current => Math.max(1, current - 1))} disabled={page <= 1 || loading} className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40">
            <ChevronLeft className="w-3.5 h-3.5" /> Previous
          </button>
          <span>Page {page} of {totalPages}</span>
          <button type="button" onClick={() => setPage(current => Math.min(totalPages, current + 1))} disabled={page >= totalPages || loading} className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40">
            Next <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
