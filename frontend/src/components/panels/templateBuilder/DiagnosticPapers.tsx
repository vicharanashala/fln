// Diagnostic papers: questions from several levels arranged into one printable
// paper with an answer key. The preview is the real PDF from the server, so
// what is checked here is exactly what prints.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Download, GripVertical, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { card, errorBox, heading, iconButton, messageOf, noticeBox, primary, request as send, secondary } from './builderUi';
import type { Catalog } from './types';
import {
  MAX_PAPER_QUESTIONS, levelRanges, moveItem, questionText, removeItem, replaceItem, shortfallMessages,
  type PaperDraft, type PaperItem, type PaperSummary, type Shortfall,
} from './paperItems';

const API = '/api/diagnostic-papers';
const DT_ITEM = 'application/x-fln-paper-item';

const request = (path: string, method?: string, body?: unknown) => send(`${API}${path}`, method, body);

interface Props {
  levels: Catalog['levels'];
  /** Tells the parent when a paper is open, so it can hide the tabs. */
  onEditing: (editing: boolean) => void;
}

export const DiagnosticPapers: React.FC<Props> = ({ levels, onEditing }) => {
  const [papers, setPapers] = useState<PaperSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<PaperDraft | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setPapers(await (await request('')).json());
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const show = (paper: PaperDraft | null) => {
    setOpen(paper);
    onEditing(paper !== null);
  };
  const openSaved = async (id: string) => {
    setError(null);
    try {
      show(await (await request(`/${encodeURIComponent(id)}`)).json());
    } catch (err) {
      setError(messageOf(err));
    }
  };
  const remove = async (id: string) => {
    setError(null);
    try {
      await request(`/${encodeURIComponent(id)}`, 'DELETE');
      setPapers(list => list?.filter(p => p.id !== id) ?? null);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setConfirmDelete(null);
    }
  };

  if (open) return <PaperEditor paper={open} levels={levels} onClose={() => { show(null); load(); }} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          One common paper for a whole class, with blank name lines. These papers do not place students. Use Scan test to check how well a filled-in paper is read.
        </p>
        <button type="button" onClick={() => show({ name: '', items: [] })} className={`${primary} ml-auto`}><Plus className="h-3.5 w-3.5" /> New paper</button>
      </div>
      {error && <div role="alert" className={errorBox}>{error}</div>}
      {!papers && !error && <div className="text-sm text-slate-500 dark:text-slate-400">Loading…</div>}
      {papers?.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-600 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
          No diagnostic papers yet. Choose New paper to build one.
        </div>
      )}
      {papers && papers.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 text-left text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3">Name</th><th className="pr-3">Questions</th><th className="pr-3">Levels</th><th className="pr-3">Last edit</th><th><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {papers.map(p => (
                <tr key={p.id} className="border-b border-slate-100 dark:border-slate-800">
                  <td className="py-2 pr-3 font-semibold"><button type="button" className="text-left hover:underline" onClick={() => openSaved(p.id)}>{p.name}</button></td>
                  <td className="pr-3 tabular-nums">{p.questionCount}</td>
                  <td className="pr-3 tabular-nums">{levelRanges(p.levelNumbers)}</td>
                  <td className="pr-3 text-slate-500 dark:text-slate-400">{new Date(p.updatedAt).toLocaleDateString()}</td>
                  <td className="text-right">
                    {confirmDelete === p.id ? (
                      <span className="inline-flex items-center gap-2">
                        Delete this paper?
                        <button type="button" onClick={() => remove(p.id)} className="rounded bg-red-600 px-2 py-1 font-bold text-white">Delete</button>
                        <button type="button" onClick={() => setConfirmDelete(null)} className="rounded border border-slate-300 dark:border-slate-600 px-2 py-1">Cancel</button>
                      </span>
                    ) : (
                      <button type="button" aria-label={`Delete ${p.name}`} onClick={() => setConfirmDelete(p.id)} className={iconButton}><Trash2 className="h-4 w-4" /></button>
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

const PaperEditor: React.FC<{ paper: PaperDraft; levels: Catalog['levels']; onClose: () => void }> = ({ paper, levels, onClose }) => {
  const [id, setId] = useState(paper.id);
  const [name, setName] = useState(paper.name);
  const [items, setItems] = useState<PaperItem[]>(paper.items);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [dirty, setDirty] = useState(false);
  /** What is running: one change at a time, so a late reply cannot undo a newer one. */
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const wanted = Object.entries(counts).map(([level, count]) => ({ levelNumber: Number(level), count })).filter(w => w.count > 0);
  const wantedTotal = wanted.reduce((n, w) => n + w.count, 0);
  const room = MAX_PAPER_QUESTIONS - items.length;

  const change = (next: PaperItem[]) => {
    if (next === items) return;
    setItems(next);
    setDirty(true);
  };

  const run = async (what: string, action: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    setNotices([]);
    try {
      await action();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(null);
    }
  };
  const draw = async (wantedLevels: { levelNumber: number; count: number }[]): Promise<{ items: PaperItem[]; shortfalls: Shortfall[] }> =>
    (await request('/draw', 'POST', { levels: wantedLevels, excludeKeys: items.map(i => i.questionKey) })).json();

  const addQuestions = () => run('add', async () => {
    const drawn = await draw(wanted);
    if (drawn.items.length) change([...items, ...drawn.items]);
    setNotices(shortfallMessages(drawn.shortfalls));
    setCounts({});
  });
  const swap = (item: PaperItem) => run(item.id, async () => {
    const drawn = await draw([{ levelNumber: item.levelNumber, count: 1 }]);
    if (drawn.items[0]) change(replaceItem(items, item.id, drawn.items[0]));
    else setNotices([`Level ${item.levelNumber} has no other different question, so this one stays.`]);
  });
  const save = () => run('save', async () => {
    const saved = await (await request(id ? `/${encodeURIComponent(id)}` : '', id ? 'PATCH' : 'POST', { name, items })).json();
    setId(saved.id);
    setName(saved.name);
    setDirty(false);
    setNotices(['Saved.']);
  });
  const download = (kind: 'paper' | 'key') => run(`download-${kind}`, async () => {
    const url = URL.createObjectURL(await (await request(`/${encodeURIComponent(id!)}/pdf?kind=${kind}`)).blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'diagnostic-paper'}${kind === 'key' ? ' - answer key' : ''}.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  });

  /** Moving reorders the page, which can drop keyboard focus, so it is put back on the button that was pressed. */
  const moveBy = (index: number, step: -1 | 1) => {
    change(moveItem(items, index, index + step));
    const button = `paper-${step < 0 ? 'up' : 'down'}-${items[index].id}`;
    requestAnimationFrame(() => document.getElementById(button)?.focus());
  };
  const drop = (e: React.DragEvent, to: number) => {
    e.preventDefault();
    setDragOver(null);
    const dragged = e.dataTransfer.getData(DT_ITEM);
    if (dragged && !busy) change(moveItem(items, items.findIndex(i => i.id === dragged), to));
  };

  const canDownload = Boolean(id) && !dirty && !busy;

  return (
    <div className="space-y-3">
      <div className={`${card} flex flex-wrap items-end gap-2`}>
        <button type="button" onClick={() => (dirty ? setConfirmLeave(true) : onClose())} className="flex items-center gap-1 self-center rounded px-2 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800">
          <ArrowLeft className="h-3.5 w-3.5" /> All papers
        </button>
        <label className="flex min-w-[16rem] flex-1 flex-col gap-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">Paper name (printed at the top)
          <input
            className="rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
            placeholder="e.g. Balvatika baseline" maxLength={120} value={name}
            onChange={e => { setName(e.target.value); setDirty(true); }}
          />
        </label>
        <button type="button" disabled={busy !== null || !dirty} onClick={save} className={primary}><Save className="h-3.5 w-3.5" /> {busy === 'save' ? 'Saving…' : 'Save'}</button>
        <button type="button" disabled={!canDownload} title={canDownload ? undefined : 'Save the paper first'} onClick={() => download('paper')} className={secondary}><Download className="h-3.5 w-3.5" /> Question paper</button>
        <button type="button" disabled={!canDownload} title={canDownload ? undefined : 'Save the paper first'} onClick={() => download('key')} className={secondary}><Download className="h-3.5 w-3.5" /> Answer key</button>
      </div>

      {confirmLeave && (
        <div role="alert" className={`${noticeBox} flex flex-wrap items-center gap-2`}>
          This paper has changes that are not saved.
          <button type="button" onClick={onClose} className="rounded bg-red-600 px-2 py-1 font-bold text-white">Leave without saving</button>
          <button type="button" onClick={() => setConfirmLeave(false)} className="rounded border border-amber-400 px-2 py-1">Keep editing</button>
        </div>
      )}
      {error && <div role="alert" className={errorBox}>{error}</div>}
      <div role="status">{notices.length > 0 && <ul className={noticeBox}>{notices.map(n => <li key={n}>{n}</li>)}</ul>}</div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-[260px_minmax(0,1fr)_minmax(0,1.1fr)]">
        <section className={`${card} space-y-2`}>
          <h3 className={heading}>Add from levels</h3>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            1 from each:
            {([[1, 'Ages 3–4'], [2, 'Ages 4–5'], [3, 'Balvatika'], [4, 'Class 1'], [5, 'Class 2'], [6, 'Class 3'], [7, 'Class 4']] as const).map(([stage, label]) => (
              <button
                key={stage} type="button"
                onClick={() => setCounts(Object.fromEntries(levels.filter(l => l.stage === stage).map(l => [l.levelNumber, 1])))}
                className="rounded border border-indigo-300 dark:border-indigo-700 px-2 py-0.5 font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950"
              >
                {label}
              </button>
            ))}
          </div>
          <ul className="max-h-[60vh] space-y-1 overflow-y-auto pr-1">
            {levels.map(l => (
              <li key={l.levelNumber}>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="number" min={0} max={MAX_PAPER_QUESTIONS} value={counts[l.levelNumber] ?? 0}
                    onChange={e => {
                      const count = Math.max(0, Math.min(MAX_PAPER_QUESTIONS, Math.floor(Number(e.target.value)) || 0));
                      setCounts(c => ({ ...c, [l.levelNumber]: count }));
                    }}
                    className="w-12 shrink-0 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-1 py-0.5 text-right tabular-nums"
                  />
                  <span><span className="font-semibold">L{l.levelNumber}</span> {l.levelName}</span>
                </label>
              </li>
            ))}
          </ul>
          {wantedTotal > room && <p role="alert" className="text-xs text-red-700 dark:text-red-300">A paper holds {MAX_PAPER_QUESTIONS} questions, so there is room for {room} more.</p>}
          <button type="button" disabled={busy !== null || wantedTotal === 0 || wantedTotal > room} onClick={addQuestions} className={`${primary} w-full`}>
            <Plus className="h-3.5 w-3.5" /> {busy === 'add' ? 'Adding…' : `Add ${wantedTotal || ''} question${wantedTotal === 1 ? '' : 's'}`}
          </button>
        </section>

        <section className={`${card} min-w-0 space-y-2`}>
          <h3 className={heading}>Questions ({items.length} of {MAX_PAPER_QUESTIONS})</h3>
          {items.length === 0 && <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">Set how many questions you want from each level, then add them.</p>}
          <ol className="space-y-1.5">
            {items.map((item, i) => (
              <li
                key={item.id}
                draggable={!busy}
                onDragStart={e => { e.dataTransfer.setData(DT_ITEM, item.id); e.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={e => { if (e.dataTransfer.types.includes(DT_ITEM)) { e.preventDefault(); setDragOver(i); } }}
                onDragLeave={() => setDragOver(null)}
                onDrop={e => drop(e, i)}
                className={`flex items-start gap-2 rounded-lg border p-2 text-xs ${dragOver === i ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950' : 'border-slate-200 dark:border-slate-700'}`}
              >
                <GripVertical aria-hidden className="mt-0.5 h-4 w-4 shrink-0 cursor-grab text-slate-400" />
                <div className="min-w-0 flex-1">
                  <div className="font-bold">Q{i + 1} <span className="font-normal text-slate-500 dark:text-slate-400">· L{item.levelNumber} {item.levelName}{item.source === 'layout' ? ' · your template' : ''}</span></div>
                  <div className="break-words">{questionText(item)}</div>
                </div>
                <div className="flex shrink-0 items-center">
                  <button type="button" id={`paper-up-${item.id}`} aria-label={`Move question ${i + 1} up`} title="Move up" disabled={busy !== null} onClick={() => moveBy(i, -1)} className={iconButton}><ArrowUp className="h-3.5 w-3.5" /></button>
                  <button type="button" id={`paper-down-${item.id}`} aria-label={`Move question ${i + 1} down`} title="Move down" disabled={busy !== null} onClick={() => moveBy(i, 1)} className={iconButton}><ArrowDown className="h-3.5 w-3.5" /></button>
                  <button type="button" aria-label={`Swap question ${i + 1} for another from level ${item.levelNumber}`} title="Swap for another question" disabled={busy !== null} onClick={() => swap(item)} className={iconButton}><RefreshCw className={`h-3.5 w-3.5 ${busy === item.id ? 'animate-spin' : ''}`} /></button>
                  <button type="button" aria-label={`Remove question ${i + 1}`} title="Remove" disabled={busy !== null} onClick={() => change(removeItem(items, item.id))} className={iconButton}><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <PaperPreview name={name} items={items} />
      </div>
    </div>
  );
};

const PaperPreview: React.FC<{ name: string; items: PaperItem[] }> = ({ name, items }) => {
  const [kind, setKind] = useState<'paper' | 'key'>('paper');
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const latest = useRef(0);

  useEffect(() => {
    const ticket = ++latest.current;
    if (items.length === 0) { setUrl(null); setError(null); setLoading(false); return; }
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const blob = await (await request('/preview', 'POST', { name, items, kind })).blob();
        if (ticket !== latest.current) return;
        setUrl(URL.createObjectURL(blob));
        setError(null);
      } catch (err) {
        if (ticket !== latest.current) return;
        setUrl(null);
        setError(messageOf(err));
      }
      setLoading(false);
    }, 500);
    return () => clearTimeout(timer);
  }, [name, items, kind]);
  // Free each PDF once it is replaced or the editor closes, and ignore replies after that.
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => () => { latest.current = -1; }, []);

  return (
    <section className={`${card} min-w-0 space-y-2 lg:col-span-2 xl:col-span-1`}>
      <div className="flex items-center gap-2">
        <h3 className={heading}>Preview</h3>
        {loading && <span className="text-[11px] text-slate-500 dark:text-slate-400">Updating…</span>}
        <div className="ml-auto flex overflow-hidden rounded-lg border border-slate-300 dark:border-slate-600">
          {(['paper', 'key'] as const).map(k => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`px-3 py-1 text-xs font-semibold ${kind === k ? 'bg-indigo-600 text-white' : ''}`}>
              {k === 'paper' ? 'Question paper' : 'Answer key'}
            </button>
          ))}
        </div>
      </div>
      {error && <div role="alert" className={errorBox}>{error}</div>}
      {url
        ? <iframe title={kind === 'paper' ? 'Question paper preview' : 'Answer key preview'} src={`${url}#view=FitH&navpanes=0`} className="h-[75vh] w-full rounded border border-slate-200 dark:border-slate-700 bg-white" />
        : !error && <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{items.length ? 'Preparing the preview…' : 'The printed pages appear here.'}</p>}
    </section>
  );
};
