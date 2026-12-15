// Template checks: every question template and layout template, checked for the faults a child or
// teacher would meet (stars where pictures belong, an instruction that does not match the answer,
// wording that does not match the level). Superadmin only; the data comes from GET /api/template-checks.
import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, RefreshCw } from 'lucide-react';
import { PageHeader } from './PanelShared';
import { apiFetch } from '../../services/apiClient';

interface Finding { code: string; severity: 'error' | 'review'; message: string; samples: number }
interface TemplateReport {
  kind: 'question' | 'layout';
  id: string;
  name: string;
  levelNumber: number;
  levelName: string;
  status: string;
  sampled: number;
  findings: Finding[];
}
interface Audit {
  generatedAt: string;
  summary: { checked: number; withErrors: number; needReview: number; clean: number };
  templates: TemplateReport[];
}

type Filter = 'problems' | 'errors' | 'review' | 'all';

export const TemplateChecksPanel: React.FC<{ token: string }> = ({ token }) => {
  const [audit, setAudit] = useState<Audit | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('problems');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/template-checks', { headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json();
      if (!res.ok) setError(body.error || 'Could not run the checks.');
      else setAudit(body);
    } catch {
      setError('Network error running the checks.');
    } finally {
      setLoading(false);
    }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const has = (t: TemplateReport, s: Finding['severity']) => t.findings.some(f => f.severity === s);
  const shown = (audit?.templates ?? []).filter(t => {
    if (filter === 'all') return true;
    if (filter === 'errors') return has(t, 'error');
    if (filter === 'review') return has(t, 'review');
    return t.findings.length > 0;
  });

  const tile = (label: string, value: number | string, tone = 'text-slate-900 dark:text-white') => (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
      <div className="text-[10px] font-mono uppercase text-slate-400 dark:text-slate-500">{label}</div>
      <div className={`text-2xl font-bold ${tone}`}>{value}</div>
    </div>
  );
  const chip = (id: Filter, label: string) => (
    <button
      key={id}
      type="button"
      aria-pressed={filter === id}
      onClick={() => setFilter(id)}
      className={`text-xs font-semibold px-3 py-1.5 rounded-full border cursor-pointer ${filter === id ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'}`}
    >
      {label}
    </button>
  );

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-6 shadow-sm space-y-4">
      <PageHeader title="Template Checks" desc="Faults a child or teacher would meet, found before the question is printed" icon={<ShieldCheck className="h-5 w-5" />} />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-xs px-3 py-2 rounded-lg cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> {loading ? 'Checking…' : 'Run the checks again'}
        </button>
        {audit && <span className="text-xs text-slate-500 dark:text-slate-400">Checked {new Date(audit.generatedAt).toLocaleTimeString()}. Each template is drawn six times and every draw is checked.</span>}
      </div>

      {error && <p className="text-sm text-amber-600 dark:text-amber-400">{error}</p>}

      {audit && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {tile('Templates checked', audit.summary.checked)}
            {tile('With errors', audit.summary.withErrors, audit.summary.withErrors > 0 ? 'text-red-600 dark:text-red-400' : undefined)}
            {tile('To review', audit.summary.needReview, audit.summary.needReview > 0 ? 'text-amber-600 dark:text-amber-400' : undefined)}
            {tile('Clean', audit.summary.clean, 'text-emerald-600 dark:text-emerald-400')}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <strong>Error</strong>: the question is broken and should not be printed. <strong>Review</strong>: a rule found something a person should look at; the rules are keyword checks, so a review is a question for you, not a verdict.
          </p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
            {chip('problems', `Needs attention (${audit.summary.withErrors + audit.summary.needReview})`)}
            {chip('errors', `Errors (${audit.summary.withErrors})`)}
            {chip('review', 'Review')}
            {chip('all', `All (${audit.summary.checked})`)}
          </div>

          {shown.length === 0 ? (
            <p className="text-sm text-emerald-700 dark:text-emerald-400">{filter === 'all' ? 'No templates yet.' : 'Nothing here. Every template passed these checks.'}</p>
          ) : (
            <div className="space-y-2">
              {shown.map(t => (
                <div key={`${t.kind}-${t.id}`} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300">
                      {t.kind === 'layout' ? 'LAYOUT' : 'QUESTION'}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">L{t.levelNumber} {t.levelName}</span>
                    <span className="text-slate-500 dark:text-slate-400">· {t.name}</span>
                    <span className="ml-auto text-[10px] font-mono text-slate-400 dark:text-slate-500">{t.status}</span>
                  </div>
                  {t.findings.length === 0 ? (
                    <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">No problems found.</p>
                  ) : (
                    <ul className="mt-2 space-y-1.5">
                      {t.findings.map((f, i) => (
                        <li key={i} className="flex gap-2 text-xs text-slate-800 dark:text-slate-100">
                          <span className={`shrink-0 rounded px-1.5 py-0.5 font-mono font-bold ${f.severity === 'error' ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300' : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'}`}>
                            {f.severity === 'error' ? 'ERROR' : 'REVIEW'}
                          </span>
                          <span>{f.message} <span className="opacity-60">({f.samples} of {t.sampled} samples)</span></span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {loading && !audit && <p className="text-sm text-slate-500 dark:text-slate-400">Checking every template…</p>}
    </div>
  );
};
