import React, { useEffect, useMemo, useState } from 'react';
import { Check, Images, Search, X } from 'lucide-react';
import { drawingUrl, type PictureCatalog } from './types';
import {
  entryDrawings, entryKind, entryLabel, emptyEntries, isTicked, setAllTicked, setDrawingTicked, tickedCount, toggleEntry,
  type PictureVariable,
} from './pictureChoice';

/**
 * The pictures of one Picture variable. In the narrow variables column it shows what is chosen
 * ("Animals 22/23"); "Choose pictures" opens a full-screen picker where every drawing of a
 * category is shown, ticked, and the author unticks the ones this template should not use.
 */
export function PictureVariableField({
  variable, catalog, onChange,
}: {
  variable: PictureVariable;
  catalog: PictureCatalog | null;
  onChange: (v: PictureVariable) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!catalog) return <p className="text-[11px] text-slate-500">Loading pictures…</p>;
  const empty = new Set(emptyEntries(variable, catalog));

  return (
    <div className="space-y-1.5">
      {variable.themeIds.length === 0 && (
        <p className="text-[11px] text-amber-700 dark:text-amber-400">No pictures chosen yet.</p>
      )}
      <div className="flex flex-wrap gap-1">
        {variable.themeIds.map(id => {
          const { ticked, total } = tickedCount(variable, id, catalog);
          return (
            <span
              key={id}
              title={empty.has(id) ? 'Every picture is unticked: tick at least one, or remove it' : undefined}
              className={`rounded-full border px-2 py-0.5 text-[11px] ${empty.has(id)
                ? 'border-red-400 bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300'
                : 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'}`}
            >
              {entryLabel(id, catalog)} <span className="opacity-70">{ticked}/{total}</span>
            </span>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-center gap-1 rounded border border-indigo-300 dark:border-indigo-700 px-2 py-1 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950"
      >
        <Images className="h-3.5 w-3.5" /> Choose pictures
      </button>
      {open && <PicturePickerDialog variable={variable} catalog={catalog} onChange={onChange} onClose={() => setOpen(false)} />}
    </div>
  );
}

function PicturePickerDialog({
  variable, catalog, onChange, onClose,
}: {
  variable: PictureVariable;
  catalog: PictureCatalog;
  onChange: (v: PictureVariable) => void;
  onClose: () => void;
}) {
  // Entries stored by older templates (an old theme id or one drawing) are listed too, so they can be reviewed or removed.
  const olderEntries = variable.themeIds.filter(id => entryKind(id, catalog) !== 'category');
  const [viewing, setViewing] = useState<string>(variable.themeIds[0] ?? catalog.categories[0]?.id ?? '');
  const [filter, setFilter] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const chosen = variable.themeIds.includes(viewing);
  const drawings = useMemo(() => {
    const all = entryDrawings(viewing, catalog);
    const q = filter.trim().toLowerCase();
    return q ? all.filter(d => d.label.toLowerCase().includes(q) || d.id.includes(q)) : all;
  }, [viewing, filter, catalog]);
  const { ticked, total } = tickedCount(variable, viewing, catalog);

  const sideItem = (id: string) => {
    const on = variable.themeIds.includes(id);
    const count = tickedCount(variable, id, catalog);
    const empty = on && count.ticked === 0;
    return (
      <li key={id}>
        <div className={`flex items-center gap-2 rounded-md px-2 py-1.5 ${viewing === id ? 'bg-indigo-100 dark:bg-indigo-900/60' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
          <input
            type="checkbox"
            aria-label={`Use ${entryLabel(id, catalog)}`}
            checked={on}
            onChange={() => { onChange(toggleEntry(variable, id, catalog)); setViewing(id); }}
            className="h-4 w-4 accent-indigo-600"
          />
          <button type="button" onClick={() => setViewing(id)} className="flex flex-1 items-center justify-between gap-2 text-left text-sm">
            <span className={on ? 'font-medium' : 'text-slate-600 dark:text-slate-300'}>{entryLabel(id, catalog)}</span>
            <span className={`text-xs tabular-nums ${empty ? 'text-red-600 font-semibold' : 'text-slate-500 dark:text-slate-400'}`}>
              {on ? `${count.ticked}/${count.total}` : count.total}
            </span>
          </button>
        </div>
      </li>
    );
  };

  return (
    <div className="fixed inset-0 z-[9999] flex bg-black/50 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Choose pictures">
      <div className="flex h-full w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-700">
          <div className="flex-1">
            <h2 className="text-base font-semibold">Pictures for <code className="font-mono">{`{{${variable.name}}}`}</code></h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tick a category to use all its pictures. Untick any picture this template should not show. Unticking here changes this template only.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-md bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700">Done</button>
          <button type="button" aria-label="Close" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"><X className="h-5 w-5" /></button>
        </header>

        <div className="flex min-h-0 flex-1">
          <nav className="w-64 shrink-0 overflow-y-auto border-r border-slate-200 p-2 dark:border-slate-700" aria-label="Picture categories">
            <ul className="space-y-0.5">{catalog.categories.map(c => sideItem(c.id))}</ul>
            {olderEntries.length > 0 && (
              <>
                <p className="mt-4 px-2 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">From an older version of this template</p>
                <ul className="mt-1 space-y-0.5">{olderEntries.map(id => sideItem(id))}</ul>
              </>
            )}
          </nav>

          <section className="flex min-w-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-2 dark:border-slate-700">
              <h3 className="text-sm font-semibold">{entryLabel(viewing, catalog)}</h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {chosen ? `${ticked} of ${total} pictures will be used` : `${total} pictures, not used yet`}
              </span>
              <div className="flex-1" />
              {chosen ? (
                <>
                  <button type="button" onClick={() => onChange(setAllTicked(variable, viewing, true, catalog))} className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-indigo-500 dark:border-slate-600">Select all</button>
                  <button type="button" onClick={() => onChange(setAllTicked(variable, viewing, false, catalog))} className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-indigo-500 dark:border-slate-600">Clear all</button>
                </>
              ) : (
                <button type="button" onClick={() => onChange(toggleEntry(variable, viewing, catalog))} className="rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700">Use this category</button>
              )}
              <label className="flex items-center gap-1 rounded border border-slate-300 px-2 py-1 dark:border-slate-600">
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filter pictures" aria-label="Filter pictures" className="w-36 bg-transparent text-xs outline-none" />
              </label>
            </div>
            {chosen && ticked === 0 && (
              <p className="mx-4 mt-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">
                Every picture in {entryLabel(viewing, catalog)} is unticked, so the template can't be saved. Tick at least one, or untick the category on the left.
              </p>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">
                {drawings.map(d => {
                  const on = chosen && isTicked(variable, d.id);
                  return (
                    <li key={d.id}>
                      <button
                        type="button"
                        disabled={!chosen}
                        aria-pressed={on}
                        aria-label={`${on ? 'Untick' : 'Tick'} ${d.label}`}
                        onClick={() => onChange(setDrawingTicked(variable, d.id, !on, catalog))}
                        className={`relative flex w-full flex-col items-center rounded-lg border-2 bg-white p-2 transition ${on
                          ? 'border-indigo-500'
                          : chosen ? 'border-slate-200 opacity-40 hover:opacity-70' : 'border-slate-200 opacity-60 cursor-default'}`}
                      >
                        {chosen && (
                          <span className={`absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded border ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-400 bg-white'}`}>
                            {on && <Check className="h-3.5 w-3.5" />}
                          </span>
                        )}
                        <img src={drawingUrl(d.id)} alt="" loading="lazy" className="h-24 w-24 object-contain" />
                        <span className="mt-1 w-full truncate text-center text-xs text-slate-700">{d.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {drawings.length === 0 && <p className="text-sm text-slate-500">No pictures match “{filter}”.</p>}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
