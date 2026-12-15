// Scan test: upload a filled-in diagnostic paper, have Gemma 4 read it with the
// same reader teachers use, and check both the reading and the marks. Marking
// and scores come from the backend (backend/src/services/scanMarking.ts).

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Check, Plus, ScanLine, Trash2, X } from 'lucide-react';
import {
  card, errorBox, heading, iconButton, messageOf, noticeBox, primary, request, secondary,
} from './builderUi';
import type { PaperSummary } from './paperItems';
import { pageFile, type PageFile } from './pageFile';

type Result = 'correct' | 'wrong' | 'blank' | 'check';
interface Scores {
  reading: { right: number; checked: number; unchecked: number };
  marks: Record<Result | 'total', number>;
  byKind: { kind: string; right: number; checked: number; total: number }[];
}
interface Row {
  itemId: string; number: number; levelNumber: number; levelName: string; kind: string;
  question: string; answer: string; reading: string | null; readQuestion: string;
  checked: 'right' | 'misread' | null; written: string | null; manualResult: 'correct' | 'wrong' | null;
  result: Result; autoResult: Result;
}
interface ScanTest {
  id: string; paperName: string; model: string; pageCount: number | null; processingTimeMs: number;
  warnings: string[]; createdAt: string; scores: Scores; rows: Row[];
}
type Summary = Pick<ScanTest, 'id' | 'paperName' | 'model' | 'pageCount' | 'createdAt' | 'scores'>;

const API = '/api/scan-tests';
const MAX_TOTAL_BYTES = 18 * 1024 * 1024;

const RESULT: Record<Result, { label: string; style: string }> = {
  correct: { label: 'Correct', style: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200' },
  wrong: { label: 'Wrong', style: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200' },
  blank: { label: 'Blank', style: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200' },
  check: { label: 'Check by hand', style: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200' },
};
const KIND: Record<string, string> = {
  number: 'One number', boxes: 'Several boxes', choice: 'Multiple choice', 'true-false': 'True / False', matching: 'Matching', word: 'A word', open: 'Drawings and patterns',
};

const readingScore = (s: Scores) => (s.reading.checked ? `${s.reading.right} of ${s.reading.checked}` : 'Not checked yet');

interface Props { onEditing: (editing: boolean) => void }

export const ScanTests: React.FC<Props> = ({ onEditing }) => {
  const [tests, setTests] = useState<Summary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'new' } | { kind: 'test'; test: ScanTest; pages: PageFile[] }>({ kind: 'list' });
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setTests(await (await request(API)).json());
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const show = (next: typeof view) => {
    if (view.kind === 'test') view.pages.forEach(p => URL.revokeObjectURL(p.url));
    setView(next);
    onEditing(next.kind !== 'list');
    if (next.kind === 'list') load();
  };
  const act = async (action: () => Promise<void>) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(messageOf(err));
    }
  };

  if (view.kind === 'new') return <NewTest onClose={() => show({ kind: 'list' })} onDone={(test, pages) => show({ kind: 'test', test, pages })} />;
  if (view.kind === 'test') return <TestResult key={view.test.id} initial={view.test} pages={view.pages} onClose={() => show({ kind: 'list' })} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Fill in a printed diagnostic paper, upload it, and see how well Gemma 4 reads it. This never changes any student’s results.
        </p>
        <button type="button" onClick={() => show({ kind: 'new' })} className={`${primary} ml-auto`}><Plus className="h-3.5 w-3.5" /> New scan test</button>
      </div>
      {error && <div role="alert" className={errorBox}>{error}</div>}
      {!tests && !error && <div className="text-sm text-slate-500 dark:text-slate-400">Loading…</div>}
      {tests?.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-600 p-6 text-center text-sm text-slate-500 dark:text-slate-400">No scan tests yet.</div>
      )}
      {tests && tests.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 text-left text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3">Paper</th><th className="pr-3">Read correctly</th><th className="pr-3">Marks</th><th className="pr-3">Model</th><th className="pr-3">Tested</th><th><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {tests.map(t => (
                <tr key={t.id} className="border-b border-slate-100 dark:border-slate-800">
                  <td className="py-2 pr-3 font-semibold">
                    <button type="button" className="text-left hover:underline" onClick={() => act(async () => show({ kind: 'test', test: await (await request(`${API}/${t.id}`)).json(), pages: [] }))}>{t.paperName}</button>
                  </td>
                  <td className="pr-3 tabular-nums">{readingScore(t.scores)}</td>
                  <td className="pr-3 tabular-nums">{t.scores.marks.correct} of {t.scores.marks.total}</td>
                  <td className="pr-3">{t.model}</td>
                  <td className="pr-3 text-slate-500 dark:text-slate-400">{new Date(t.createdAt).toLocaleString()}</td>
                  <td className="text-right">
                    {confirmDelete === t.id ? (
                      <span className="inline-flex items-center gap-2">
                        Delete this test?
                        <button type="button" onClick={() => act(async () => { setConfirmDelete(null); await request(`${API}/${t.id}`, 'DELETE'); setTests(l => l?.filter(x => x.id !== t.id) ?? null); })} className="rounded bg-red-600 px-2 py-1 font-bold text-white">Delete</button>
                        <button type="button" onClick={() => setConfirmDelete(null)} className="rounded border border-slate-300 dark:border-slate-600 px-2 py-1">Cancel</button>
                      </span>
                    ) : (
                      <button type="button" aria-label={`Delete the test of ${t.paperName}`} onClick={() => setConfirmDelete(t.id)} className={iconButton}><Trash2 className="h-4 w-4" /></button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const Back: React.FC<{ onClick: () => void; disabled?: boolean }> = ({ onClick, disabled }) => (
  <button type="button" disabled={disabled} onClick={onClick} className="flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50">
    <ArrowLeft className="h-3.5 w-3.5" /> All scan tests
  </button>
);

// ---------------------------------------------------------------- new test

const NewTest: React.FC<{ onClose: () => void; onDone: (test: ScanTest, pages: PageFile[]) => void }> = ({ onClose, onDone }) => {
  const [papers, setPapers] = useState<PaperSummary[] | null>(null);
  const [paperId, setPaperId] = useState('');
  const [readers, setReaders] = useState<{ id: string; label: string; ready: boolean }[]>([]);
  const [reader, setReader] = useState('');
  const [pages, setPages] = useState<PageFile[]>([]);
  const [busy, setBusy] = useState<'adding' | 'reading' | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const closed = useRef(false);
  useEffect(() => { closed.current = false; return () => { closed.current = true; }; }, []);

  useEffect(() => {
    request('/api/diagnostic-papers').then(r => r.json()).then((list: PaperSummary[]) => {
      setPapers(list);
      if (list.length === 1) setPaperId(list[0].id);
    }).catch(err => setError(messageOf(err)));
    request(`${API}/readers`).then(r => r.json()).then((list: typeof readers) => {
      setReaders(list);
      // Google is there only while it is being used in place of Ollama, so a Google key means: use Google.
      setReader((list.find(r => r.ready && r.id.startsWith('google')) ?? list.find(r => r.ready))?.id ?? '');
    }).catch(err => setError(messageOf(err)));
  }, []);
  useEffect(() => {
    if (busy !== 'reading') return;
    setSeconds(0);
    const timer = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(timer);
  }, [busy]);

  const total = pages.reduce((n, p) => n + p.bytes, 0);
  const tooBig = total > MAX_TOTAL_BYTES;

  const add = async (files: File[]) => {
    if (files.length === 0) return;
    setBusy('adding');
    setError(null);
    try {
      const added: PageFile[] = [];
      // By name, so photo-1, photo-2, photo-10 arrive in page order.
      for (const f of [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) added.push(await pageFile(f));
      const next = [...pages, ...added];
      if (next.some(p => p.isPdf) && next.length > 1) throw new Error('Use either one PDF or photos, not both.');
      setPages(next);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(null);
    }
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= pages.length) return;
    const next = [...pages];
    next.splice(to, 0, ...next.splice(from, 1));
    setPages(next);
  };
  const start = async () => {
    setBusy('reading');
    setError(null);
    try {
      const test: ScanTest = await (await request(API, 'POST', { paperId, reader, files: pages.map(p => p.dataUrl) })).json();
      if (!closed.current) onDone(test, pages);
    } catch (err) {
      setError(messageOf(err));
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <Back onClick={onClose} disabled={busy === 'reading'} />
      {error && <div role="alert" className={errorBox}>{error}</div>}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[360px_minmax(0,1fr)]">
        <section className={`${card} space-y-4 self-start`}>
          <label className="flex flex-col gap-1 text-xs font-semibold">1. Which paper was filled in?
            <select value={paperId} disabled={busy !== null} onChange={e => setPaperId(e.target.value)} className="rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs font-normal">
              <option value="">Choose a paper…</option>
              {papers?.map(p => <option key={p.id} value={p.id}>{p.name} ({p.questionCount} questions)</option>)}
            </select>
          </label>
          {papers?.length === 0 && <p className={noticeBox}>There is no saved paper yet. Make one under Diagnostic papers first.</p>}
          <label className="flex flex-col gap-1 text-xs font-semibold">2. Add the filled-in pages
            <input
              type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy !== null}
              onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ''; add(files); }}
              className="text-xs font-normal file:mr-2 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-bold dark:file:border-slate-600 dark:file:bg-slate-800 dark:file:text-slate-100"
            />
            <span className="font-normal text-slate-500 dark:text-slate-400">Photos of each page (JPEG, PNG or WebP), or one PDF. Up to 25 pages.</span>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">3. Who reads it?
            <select value={reader} disabled={busy !== null} onChange={e => setReader(e.target.value)} className="rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs font-normal">
              {!reader && <option value="">No reader has a key yet</option>}
              {readers.map(r => <option key={r.id} value={r.id} disabled={!r.ready}>Gemma 4 on {r.label}{r.ready ? '' : ' – no key set'}</option>)}
            </select>
          </label>
          <p className={noticeBox}>
            {reader.startsWith('google')
              ? 'Pages are sent to Google. On the free tier Google may use them to improve its products, so use only test sheets you filled in yourself, never a child’s paper.'
              : 'Pages are sent to Ollama’s cloud service to be read. Do not write a real child’s name on a test paper.'}
          </p>
          {tooBig && <p role="alert" className={errorBox}>These files are {(total / 1024 / 1024).toFixed(1)} MB. Use at most 18 MB in total.</p>}
          <button type="button" disabled={busy !== null || !paperId || !reader || pages.length === 0 || tooBig} onClick={start} className={`${primary} w-full`}>
            <ScanLine className="h-4 w-4" /> {busy === 'reading' ? `Reading… ${seconds} s` : busy === 'adding' ? 'Adding pages…' : '4. Read with Gemma 4'}
          </button>
          <p role="status" className="text-xs text-slate-500 dark:text-slate-400">{busy === 'reading' ? 'This can take a few minutes for a long paper. Keep this page open.' : ''}</p>
        </section>

        <section className={`${card} min-w-0 space-y-2`}>
          <h3 className={heading}>Pages ({pages.length})</h3>
          {pages.length === 0 && <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">The pages appear here in the order they will be read.</p>}
          <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {pages.map((p, i) => (
              <li key={p.url} className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-xs">
                {p.isPdf ? <div className="flex h-40 items-center justify-center bg-slate-100 dark:bg-slate-800 font-bold">PDF</div> : <img src={p.url} alt={`Page ${i + 1}`} className="h-40 w-full bg-white object-contain" />}
                <div className="mt-1 flex items-center">
                  <span className="min-w-0 flex-1 truncate" title={p.name}><b>{i + 1}.</b> {p.name}</span>
                  <button type="button" aria-label={`Move page ${i + 1} earlier`} disabled={busy !== null} onClick={() => move(i, i - 1)} className={iconButton}><ArrowUp className="h-3.5 w-3.5" /></button>
                  <button type="button" aria-label={`Move page ${i + 1} later`} disabled={busy !== null} onClick={() => move(i, i + 1)} className={iconButton}><ArrowDown className="h-3.5 w-3.5" /></button>
                  <button type="button" aria-label={`Remove page ${i + 1}`} disabled={busy !== null} onClick={() => { URL.revokeObjectURL(p.url); setPages(pages.filter(x => x !== p)); }} className={iconButton}><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- result

const TestResult: React.FC<{ initial: ScanTest; pages: PageFile[]; onClose: () => void }> = ({ initial, pages, onClose }) => {
  const [test, setTest] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(0);
  const { scores } = test;
  const kinds = useMemo(() => scores.byKind.filter(k => k.checked > 0), [scores]);

  const save = async (changes: Pick<Row, 'itemId' | 'checked' | 'written' | 'manualResult'>[]) => {
    setSaving(true);
    setError(null);
    try {
      setTest(await (await request(`${API}/${test.id}`, 'PATCH', { rows: changes })).json());
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSaving(false);
    }
  };
  const unchecked = test.rows.filter(r => !r.checked);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Back onClick={onClose} />
        <h3 className="text-sm font-bold">{test.paperName}</h3>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {test.model} · {Math.round(test.processingTimeMs / 1000)} s{test.pageCount ? ` · ${test.pageCount} pages` : ''} · {new Date(test.createdAt).toLocaleString()}
        </span>
      </div>
      {error && <div role="alert" className={errorBox}>{error}</div>}
      {test.warnings.length > 0 && <ul className={noticeBox}>{test.warnings.map(w => <li key={w}>{w}</li>)}</ul>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className={card}>
          <h4 className={heading}>Did Gemma read it correctly?</h4>
          <p className="text-2xl font-bold tabular-nums">{readingScore(scores)}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {scores.reading.unchecked > 0 ? `${scores.reading.unchecked} still to check. Compare each reading with the paper below.` : 'Every reading has been checked.'}
            {kinds.length > 0 && ` ${kinds.map(k => `${KIND[k.kind] ?? k.kind}: ${k.right} of ${k.checked}`).join(' · ')}`}
          </p>
        </div>
        <div className={card}>
          <h4 className={heading}>Marks on the paper</h4>
          <p className="text-2xl font-bold tabular-nums">{scores.marks.correct} of {scores.marks.total}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{scores.marks.wrong} wrong · {scores.marks.blank} blank · {scores.marks.check} to check by hand</p>
        </div>
      </div>

      <div className={`grid grid-cols-1 gap-3 ${pages.length ? 'xl:grid-cols-[minmax(0,1fr)_420px]' : ''}`}>
        <section className={`${card} min-w-0 overflow-x-auto`}>
          <div className="mb-2 flex items-center">
            <h4 className={heading}>Questions</h4>
            {unchecked.length > 0 && (
              <button type="button" disabled={saving} onClick={() => save(unchecked.map(r => ({ itemId: r.itemId, checked: 'right', written: null, manualResult: r.manualResult })))} className={`${secondary} ml-auto`}>
                Mark the other {unchecked.length} as read correctly
              </button>
            )}
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 text-left text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3">Question</th><th className="pr-3">Gemma read</th><th className="pr-3">Read correctly?</th><th className="pr-3">Right answer</th><th>Result</th>
              </tr>
            </thead>
            <tbody>{test.rows.map(r => <ResultRow key={r.itemId} row={r} disabled={saving} onSave={change => save([change])} />)}</tbody>
          </table>
        </section>
        {pages.length > 0 && (
          <section className={`${card} space-y-2 self-start xl:sticky xl:top-20`}>
            <div className="flex items-center gap-2">
              <h4 className={heading}>Your page {page + 1} of {pages.length}</h4>
              <button type="button" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)} className={`${iconButton} ml-auto`}><ArrowUp className="h-4 w-4 -rotate-90" /></button>
              <button type="button" aria-label="Next page" disabled={page === pages.length - 1} onClick={() => setPage(page + 1)} className={iconButton}><ArrowUp className="h-4 w-4 rotate-90" /></button>
            </div>
            {pages[page].isPdf
              ? <iframe title="Uploaded PDF" src={pages[page].url} className="h-[70vh] w-full rounded border border-slate-200 dark:border-slate-700" />
              : <a href={pages[page].url} target="_blank" rel="noreferrer" title="Open full size"><img src={pages[page].url} alt={`Uploaded page ${page + 1}`} className="max-h-[70vh] w-full bg-white object-contain" /></a>}
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Pages are shown only now. They are not saved with the test.</p>
          </section>
        )}
      </div>
    </div>
  );
};

const ResultRow: React.FC<{ row: Row; disabled: boolean; onSave: (change: Pick<Row, 'itemId' | 'checked' | 'written' | 'manualResult'>) => void }> = ({ row, disabled, onSave }) => {
  const [fixing, setFixing] = useState(false);
  const [written, setWritten] = useState('');
  const base = { itemId: row.itemId, manualResult: row.manualResult };
  const choice = (on: boolean, tone: string) => `rounded border px-2 py-1 font-semibold disabled:opacity-50 ${on ? tone : 'border-slate-300 dark:border-slate-600'}`;
  return (
    <tr className="border-b border-slate-100 dark:border-slate-800 align-top">
      <td className="max-w-md py-2 pr-3">
        <div className="font-bold">Q{row.number} <span className="font-normal text-slate-500 dark:text-slate-400">· L{row.levelNumber}</span></div>
        <div className="break-words">{row.question}</div>
      </td>
      <td className="py-2 pr-3">
        <div className="font-mono text-sm font-bold">{row.reading === null ? '(no row)' : row.reading || '(blank)'}</div>
        {row.checked === 'misread' && <div className="text-slate-600 dark:text-slate-300">Really written: <b>{row.written || '(blank)'}</b></div>}
      </td>
      <td className="py-2 pr-3">
        {fixing ? (
          <form className="flex items-center gap-1" onSubmit={e => { e.preventDefault(); setFixing(false); onSave({ ...base, checked: 'misread', written }); }}>
            <input autoFocus aria-label={`What is really written for question ${row.number}`} placeholder="What is written?" value={written} onChange={e => setWritten(e.target.value)} className="w-28 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-1" />
            <button type="submit" className={choice(false, '')}>Save</button>
            <button type="button" aria-label="Cancel" onClick={() => setFixing(false)} className={iconButton}><X className="h-3.5 w-3.5" /></button>
          </form>
        ) : (
          <div className="flex gap-1">
            <button type="button" aria-pressed={row.checked === 'right'} aria-label={`Question ${row.number} was read correctly`} disabled={disabled} onClick={() => onSave({ ...base, checked: 'right', written: null })} className={choice(row.checked === 'right', 'border-emerald-600 bg-emerald-600 text-white')}><Check className="inline h-3.5 w-3.5" /> Yes</button>
            <button type="button" aria-pressed={row.checked === 'misread'} aria-label={`Question ${row.number} was misread`} disabled={disabled} onClick={() => { setWritten(row.written ?? ''); setFixing(true); }} className={choice(row.checked === 'misread', 'border-red-600 bg-red-600 text-white')}><X className="inline h-3.5 w-3.5" /> No</button>
          </div>
        )}
      </td>
      <td className="max-w-[12rem] break-words py-2 pr-3">{row.answer}</td>
      <td className="py-2">
        <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${RESULT[row.result].style}`}>{RESULT[row.result].label}</span>
        {row.autoResult === 'check' && (
          <div className="mt-1 flex gap-1">
            {(['correct', 'wrong'] as const).map(m => (
              <button key={m} type="button" aria-pressed={row.manualResult === m} disabled={disabled} onClick={() => onSave({ itemId: row.itemId, checked: row.checked, written: row.written, manualResult: row.manualResult === m ? null : m })} className={choice(row.manualResult === m, 'border-indigo-600 bg-indigo-600 text-white')}>{RESULT[m].label}</button>
            ))}
          </div>
        )}
      </td>
    </tr>
  );
};
