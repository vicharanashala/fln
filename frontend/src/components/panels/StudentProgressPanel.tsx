// Extracted from frontend/src/components/PanelViews.tsx (issue #144, PR 4).
// Issue #754: the progress list is a browse-only surface, so it requests
// bounded pages and delegates search + global level ordering to the API.
import React, { useEffect, useState } from 'react';
import { Student } from '../../types';
import { PageHeader } from './PanelShared';
import { GraduationCap, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';

const PAGE_SIZE = 200;

export const StudentProgressPanel: React.FC<{ token: string }> = ({ token }) => {
  const [students, setStudents] = useState<Student[]>([]);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-6 shadow-sm space-y-4">
      <PageHeader title="Student Progress Tracking" desc="Monitor FLN level advancement across assigned schools" icon={<GraduationCap className="h-5 w-5" />} />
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
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {loading ? 'Loading…' : total.toLocaleString() + ' students'}
        </span>
      </div>
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {loading && students.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">Loading student progress…</p>
      ) : students.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">{debouncedQuery ? 'No students match this search.' : 'No students are assigned to this account.'}</p>
      ) : (
        <div className="space-y-3">
          {students.map(student => (
            <div key={student.id} className="flex items-center gap-4 p-3 border border-slate-200 dark:border-slate-700 rounded-lg">
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm truncate">{student.name}</div>
                <div className="text-xs text-slate-400 dark:text-slate-500">{student.classGroup} · {student.section}</div>
              </div>
              <div className="w-40 shrink-0">
                <div className="flex justify-between text-[10px] text-slate-500 dark:text-slate-400 mb-1"><span>L{student.currentLevel || 0}</span><span>Target L{student.targetLevel || 0}</span></div>
                <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden"><div className="h-full bg-emerald-500 rounded-full" style={{ width: Math.min(100, Math.max(0, ((student.currentLevel || 0) / Math.max(1, student.targetLevel || 1)) * 100)) + '%' }} /></div>
              </div>
              <span className={'text-[10px] font-mono font-bold px-2 py-0.5 rounded ' + (student.levelHistory?.length > 0 ? 'text-green-700 dark:text-green-300 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800' : 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800')}>
                {student.levelHistory?.length > 0 ? 'Placed' : 'Pending'}
              </span>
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
