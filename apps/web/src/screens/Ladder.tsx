import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { ApiError, api } from '../api';
import { alternateFor, answer, byFileName, exportMap, placeOf, ruleFor, singleTrackSkills, startSim, type LadderModel, type SimState } from '../ladder';
import { isPdf, pdfPages } from '../pdfPages';
import { GraphTab } from './LadderGraph';
import { planOrder } from '../trackOrder';
import { downloadPdf, skillsInUse, type Selection } from '../ladderPdf';
import type { LadderSheet, LadderTrack } from '../types';

const hue = (skill: string) => { let h = 0; for (const c of skill.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
function SkillChip({ skill }: { skill: string }) {
  return <span className="chip" style={{ background: skill ? `hsl(${hue(skill)} 55% 40%)` : '#98897a' }}>{skill || 'no skill'}</span>;
}

/** A small JPEG of a worksheet picture. The full file stays with its owner and is matched later by file name. */
async function thumbnail(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const width = Math.min(260, bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.max(1, Math.round(bitmap.height * width / bitmap.width));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot prepare the picture.');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.65);
}

type Tab = 'sheets' | 'map' | 'graph' | 'try' | 'pdf';

/** Worksheet ladder builder: add worksheet pictures to tracks, put them in order, tag the skill, and the adaptive map builds itself. */
export function Ladder({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [tab, setTab] = useState<Tab>('sheets');
  const [tracks, setTracks] = useState<LadderTrack[]>([]);
  const [sheets, setSheets] = useState<Record<string, LadderSheet>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [skipRule, setSkipRule] = useState(true);
  const [byPosition, setByPosition] = useState(true);

  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) { onUnauthorized(); return; }
    setMessage(e instanceof Error ? e.message : 'Something went wrong.');
  }, [onUnauthorized]);

  const loadAll = useCallback(async () => {
    try {
      const { tracks: list } = await api.ladderTracks();
      const all = await Promise.all(list.map(t => api.ladderSheets(t.id)));
      const byId: Record<string, LadderSheet> = {};
      for (const group of all) for (const s of group.sheets) byId[s.id] = s;
      setTracks(list);
      setSheets(byId);
      setSelected(cur => (cur && list.some(t => t.id === cur) ? cur : list[0]?.id ?? null));
    } catch (e) { fail(e); } finally { setLoading(false); }
  }, [fail]);
  useEffect(() => { void loadAll(); }, [loadAll]);

  const model: LadderModel = useMemo(() => ({
    tracks: tracks.map(t => ({ id: t.id, name: t.name, order: t.order.filter(id => sheets[id]) })),
    sheets,
    byPosition,
  }), [tracks, sheets, byPosition]);

  if (loading) return <p className="muted">Loading…</p>;
  const total = Object.keys(sheets).length;
  const tagged = Object.values(sheets).filter(s => s.skill).length;
  return (
    <div className="ladder">
      <h1>Worksheet ladder</h1>
      <p className="muted">{tracks.length} tracks · {total} sheets · {tagged} tagged with a skill. Each track is one set of worksheets in its own order. Put the sheets in order, tag the skill of each, and the adaptive map builds itself.</p>
      {message && <p className="error" role="alert">{message}</p>}
      <div className="tabs" role="tablist">
        <button type="button" className={tab === 'sheets' ? 'on' : ''} onClick={() => setTab('sheets')}>1 · Sheets and order</button>
        <button type="button" className={tab === 'map' ? 'on' : ''} onClick={() => setTab('map')}>2 · Adaptive map</button>
        <button type="button" className={tab === 'graph' ? 'on' : ''} onClick={() => setTab('graph')}>3 · Graph</button>
        <button type="button" className={tab === 'try' ? 'on' : ''} onClick={() => setTab('try')}>4 · Try it as a child</button>
        <button type="button" className={tab === 'pdf' ? 'on' : ''} onClick={() => setTab('pdf')}>5 · PDF downloads</button>
      </div>
      {tab === 'sheets' && <SheetsTab tracks={tracks} sheets={sheets} selected={selected} setSelected={setSelected} setTracks={setTracks} setSheets={setSheets} setMessage={setMessage} fail={fail} reload={loadAll} />}
      {tab === 'map' && <MapTab model={model} skipRule={skipRule} setSkipRule={setSkipRule} byPosition={byPosition} setByPosition={setByPosition} images={sheets} />}
      {tab === 'graph' && <GraphTab model={model} skipRule={skipRule} images={sheets} />}
      {tab === 'pdf' && <PdfTab model={model} images={sheets} />}
      {tab === 'try' && <TryTab model={model} skipRule={skipRule} images={sheets} />}
    </div>
  );
}

interface SheetsProps {
  tracks: LadderTrack[]; sheets: Record<string, LadderSheet>; selected: string | null;
  setSelected: (id: string | null) => void; setTracks: (f: (t: LadderTrack[]) => LadderTrack[]) => void; setSheets: (f: (s: Record<string, LadderSheet>) => Record<string, LadderSheet>) => void;
  setMessage: (m: string | null) => void; fail: (e: unknown) => void; reload: () => Promise<void>;
}

function SheetsTab({ tracks, sheets, selected, setSelected, setTracks, setSheets, setMessage, fail, reload }: SheetsProps) {
  const track = tracks.find(t => t.id === selected) ?? null;
  const [newName, setNewName] = useState('');
  const [progress, setProgress] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const [range, setRange] = useState({ from: '', to: '', skill: '' });
  const [orderText, setOrderText] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const order = track ? track.order.filter(id => sheets[id]) : [];

  const addTrack = async () => {
    const name = newName.trim();
    if (!name) return;
    try { const { track: t } = await api.ladderAddTrack(name); setTracks(list => [...list, t]); setSelected(t.id); setNewName(''); setMessage(null); } catch (e) { fail(e); }
  };
  const renameTrack = async (name: string) => {
    if (!track || !name.trim() || name.trim() === track.name) return;
    try { const { track: t } = await api.ladderUpdateTrack(track.id, { name: name.trim() }); setTracks(list => list.map(x => (x.id === t.id ? t : x))); } catch (e) { fail(e); }
  };
  const deleteTrack = async () => {
    if (!track) return;
    if (order.length > 0 && !armed) { setArmed(true); setMessage('This track has sheets. Press "Delete track" again to confirm.'); return; }
    setArmed(false);
    try { await api.ladderRemoveTrack(track.id); setMessage(null); setSelected(null); await reload(); } catch (e) { fail(e); }
  };
  const upload = async (files: FileList | File[]) => {
    if (!track) { setMessage('Add a track first.'); return; }
    const chosen = [...files].filter(f => f.type.startsWith('image/') || isPdf(f)).sort((a, b) => byFileName(a.name, b.name));
    if (chosen.length === 0) { setMessage('No pictures or PDFs found in that choice. Use JPG, PNG, WebP or PDF files.'); return; }
    setMessage(null);
    const trackId = track.id;
    let done = 0;
    const save = async (name: string, image: string) => {
      const { sheet } = await api.ladderAddSheet(trackId, name, image);
      setSheets(s => ({ ...s, [sheet.id]: sheet }));
      setTracks(list => list.map(t => (t.id === trackId ? { ...t, order: [...t.order, sheet.id] } : t)));
      done++;
    };
    try {
      for (const file of chosen) {
        if (isPdf(file)) {
          // Each page of the PDF becomes one sheet, in page order: "Name.pdf, page 3 of 12".
          setProgress(`${file.name}: loading the PDF reader (the first time this can take a minute)…`);
          for await (const p of pdfPages(file)) {
            setProgress(`${file.name}: page ${p.page} of ${p.total}…`);
            await save(`${file.name} p${p.page}`, p.image);
          }
        } else {
          setProgress(`Adding ${file.name}…`);
          await save(file.name, await thumbnail(file));
        }
      }
    } catch (e) { fail(e); }
    setProgress(`Added ${done} sheets.`);
  };
  const applyOrder = async () => {
    const plan = planOrder(tracks, orderText);
    if (plan.unmatched.length > 0) { setMessage(`Nothing changed. No track is named: ${plan.unmatched.join('; ')}.`); return; }
    try {
      for (const [rank, id] of plan.ids.entries()) await api.ladderUpdateTrack(id, { rank });
      setMessage(plan.unlisted.length > 0 ? `Order saved. Not in your list, so placed last: ${plan.unlisted.join('; ')}.` : 'Order saved.');
      await reload();
    } catch (e) { fail(e); }
  };
  const reorder = async (id: string, to: number) => {
    if (!track) return;
    const next = order.filter(x => x !== id);
    next.splice(Math.max(0, Math.min(next.length, to)), 0, id);
    setTracks(list => list.map(t => (t.id === track.id ? { ...t, order: next } : t)));
    try { await api.ladderUpdateTrack(track.id, { order: next }); } catch (e) { fail(e); await reload(); }
  };
  const tag = async (id: string, skill: string) => {
    if (sheets[id].skill === skill.trim()) return;
    try { const { sheet } = await api.ladderTagSheet(id, skill.trim()); setSheets(s => ({ ...s, [id]: sheet })); } catch (e) { fail(e); }
  };
  const remove = async (id: string) => {
    try { await api.ladderRemoveSheet(id); setSheets(s => Object.fromEntries(Object.entries(s).filter(([key]) => key !== id))); setTracks(list => list.map(t => ({ ...t, order: t.order.filter(x => x !== id) }))); } catch (e) { fail(e); }
  };
  const tagRange = async () => {
    const from = Math.max(1, Number(range.from) || 1);
    const to = Math.min(order.length, Number(range.to) || from);
    for (const id of order.slice(from - 1, to)) await tag(id, range.skill);
  };
  const onDrop = (e: DragEvent, targetId: string) => {
    e.preventDefault();
    setOverId(null);
    if (dragId && dragId !== targetId) void reorder(dragId, order.indexOf(targetId));
  };

  return (
    <div className="lay">
      <div className="side card">
        <strong>Tracks</strong>
        <p className="muted" style={{ fontSize: '.85rem' }}>One track = one set of worksheets with its own order.</p>
        {tracks.map(t => <button key={t.id} type="button" className={`trk ${t.id === selected ? 'on' : ''}`} onClick={() => { setSelected(t.id); setArmed(false); }}><span>{t.name}</span><span className="muted">{t.order.length}</span></button>)}
        {tracks.length === 0 && <p className="muted">No tracks yet.</p>}
        <label style={{ marginTop: 10, display: 'block' }}>New track<input value={newName} onChange={e => setNewName(e.target.value)} placeholder="e.g. Tracing first" onKeyDown={e => { if (e.key === 'Enter') void addTrack(); }} /></label>
        <button type="button" className="primary" style={{ marginTop: 8 }} onClick={addTrack} disabled={!newName.trim()}>Add track</button>
        <details style={{ marginTop: 12 }}>
          <summary>Set the order of the tracks</summary>
          <p className="muted" style={{ fontSize: '.85rem' }}>Paste the tracks in the order a child should go through them, one per line or numbered. Names are matched loosely. This is the order of the PDF and the graph.</p>
          <textarea rows={8} value={orderText} onChange={e => setOrderText(e.target.value)} placeholder={'1. Scribble and connect\n2. Shapes building and association'} />
          <button type="button" className="small" disabled={!orderText.trim()} onClick={() => void applyOrder()}>Apply order</button>
        </details>
      </div>
      <div className="main">
        {!track ? <p className="note">Add a track on the left to begin.</p> : (
          <div className="card">
            <div className="bar">
              <label>Track name<input key={track.id} defaultValue={track.name} onBlur={e => void renameTrack(e.target.value)} /></label>
              <button type="button" className="small danger" onClick={deleteTrack}>{armed ? 'Confirm delete' : 'Delete track'}</button>
            </div>
            <div className={`dropzone ${over ? 'over' : ''}`} onDragOver={e => { if (!dragId) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); void upload(e.dataTransfer.files); }}>
              Drop worksheet pictures or PDFs here, or <button type="button" className="small" onClick={() => fileInput.current?.click()}>choose files</button>
              <input ref={fileInput} type="file" accept="image/*,application/pdf,.pdf" multiple hidden onChange={e => { if (e.target.files) void upload(e.target.files); e.target.value = ''; }} />
              <div className="muted">New sheets go to the end, in file-name order (w2 before w10). Each page of a PDF becomes one sheet.{progress && <> {progress}</>}</div>
            </div>
            <div className="bar">
              <strong>Tag a range:</strong>
              <label>from sheet<input type="number" min={1} value={range.from} onChange={e => setRange({ ...range, from: e.target.value })} style={{ width: 80 }} /></label>
              <label>to<input type="number" min={1} value={range.to} onChange={e => setRange({ ...range, to: e.target.value })} style={{ width: 80 }} /></label>
              <label>skill<input value={range.skill} onChange={e => setRange({ ...range, skill: e.target.value })} placeholder="SK 1.1" maxLength={40} style={{ width: 120 }} /></label>
              <button type="button" className="small" onClick={tagRange} disabled={!range.from}>Apply</button>
            </div>
            <p className="muted" style={{ fontSize: '.85rem' }}>Drag a card to reorder, or type a new position under it.</p>
            <div className="grid">
              {order.map((id, i) => (
                <div key={id} className={`sh ${dragId === id ? 'drag' : ''} ${overId === id ? 'over' : ''}`} draggable
                  onDragStart={e => { setDragId(id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); }}
                  onDragEnd={() => { setDragId(null); setOverId(null); }}
                  onDragOver={e => { if (dragId) { e.preventDefault(); setOverId(id); } }} onDragLeave={() => setOverId(null)} onDrop={e => onDrop(e, id)}>
                  <span className="pos">{i + 1}</span>
                  <img src={sheets[id].image} alt={sheets[id].name} loading="lazy" onClick={() => setZoom(sheets[id].image)} />
                  <div className="nm" title={sheets[id].name}>{sheets[id].name}</div>
                  <input key={`${id}-${sheets[id].skill}`} defaultValue={sheets[id].skill} placeholder="skill e.g. SK 1.1" maxLength={40} aria-label={`Skill of sheet ${i + 1}`} onBlur={e => void tag(id, e.target.value)} />
                  <div className="mv">move to <input type="number" min={1} max={order.length} defaultValue={i + 1} key={`${id}-${i}`} aria-label={`Position of sheet ${i + 1}`} onBlur={e => { const to = Math.max(1, Math.min(order.length, Number(e.target.value) || i + 1)) - 1; if (to !== i) void reorder(id, to); }} />
                    <button type="button" className="small danger" onClick={() => void remove(id)} aria-label={`Remove sheet ${i + 1}`}>Remove</button></div>
                </div>
              ))}
            </div>
            {order.length === 0 && <p className="muted">This track is empty. Add pictures above.</p>}
          </div>
        )}
      </div>
      {zoom && <div className="zoom" onClick={() => setZoom(null)} role="presentation"><img src={zoom} alt="Worksheet, larger" /></div>}
    </div>
  );
}

function MapTab({ model, skipRule, setSkipRule, byPosition, setByPosition, images }: { model: LadderModel; skipRule: boolean; setSkipRule: (v: boolean) => void; byPosition: boolean; setByPosition: (v: boolean) => void; images: Record<string, LadderSheet> }) {
  const [json, setJson] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const all = Object.values(model.sheets);
  const untagged = all.filter(s => !s.skill).length;
  const single = singleTrackSkills(model);
  const where = (id: string | null) => { const p = id ? placeOf(model, id) : null; return id && p ? <><img src={images[id]?.image} alt="" /> {p.track.name} #{p.index + 1}</> : null; };
  return (
    <>
      <div className="card">
        <h2>How the adaptive map is built</h2>
        <ol>
          <li><strong>Right</strong>: the next sheet on the same track. With the skip rule on, two right answers in a row skip one sheet.</li>
          <li><strong>Wrong</strong>: the nearest sheet on <em>another track</em> that teaches the same skill. After it, the child retries the sheet they missed.</li>
          <li><strong>No such sheet</strong>: step back one sheet on the same track. On the first sheet: teacher help.</li>
        </ol>
        <label className="check"><input type="checkbox" checked={skipRule} onChange={e => setSkipRule(e.target.checked)} /> Skip rule (two right in a row skip one sheet)</label>
        <label className="check"><input type="checkbox" checked={byPosition} onChange={e => setByPosition(e.target.checked)} /> Match sheets with no skill tag by position (a guess: the untagged sheet at the same place on another track)</label>
        <p><button type="button" className="primary" onClick={() => { setJson(JSON.stringify(exportMap(model, skipRule), null, 1)); setCopied(null); }}>Show map as JSON</button></p>
        {json !== null && (
          <>
            <textarea readOnly rows={12} value={json} style={{ fontFamily: 'monospace', fontSize: '.8rem' }} onFocus={e => e.currentTarget.select()} />
            <button type="button" className="small" onClick={async () => { try { await navigator.clipboard.writeText(json); setCopied('Copied.'); } catch { setCopied('Select all and copy with Ctrl or Cmd + C.'); } }}>Copy</button> <span className="muted">{copied}</span>
          </>
        )}
      </div>
      {untagged > 0 && <p className="warn">{untagged} sheet(s) have no skill tag. {byPosition ? 'They are matched by position on another track, which is only a guess: tag them with a skill to make the match exact.' : 'They still move forward on their track, but a wrong answer there can only step back, because no alternate can be found without a skill.'}</p>}
      {model.tracks.length < 2 && all.length > 0 && <p className="warn">With one track there are no alternates, so a wrong answer always steps back. Add a second track covering the same skills to get real branching.</p>}
      {model.tracks.length > 1 && single.length > 0 && <p className="warn">Skills on one track only (no alternate to send a child to): {single.join(', ')}.</p>}
      <div className="card">
        <h2>Tracks at a glance <span className="muted">(same colour = same skill)</span></h2>
        {model.tracks.map(t => (
          <div key={t.id}><strong>{t.name}</strong>
            <div className="strip">{t.order.map((id, i) => (
              <div key={id} style={{ display: 'contents' }}>
                <div className="st"><img src={images[id]?.image} alt="" style={{ borderColor: model.sheets[id].skill ? `hsl(${hue(model.sheets[id].skill)} 55% 40%)` : undefined }} /><div>{i + 1} {model.sheets[id].skill}</div></div>
                {i < t.order.length - 1 && <span aria-hidden="true">→</span>}
              </div>))}
              {t.order.length === 0 && <span className="muted">empty</span>}
            </div>
          </div>))}
        {model.tracks.length === 0 && <p className="muted">Nothing yet.</p>}
      </div>
      <div className="card" style={{ overflowX: 'auto' }}>
        <h2>Rule for every sheet</h2>
        <table>
          <thead><tr><th>Sheet</th><th>Skill</th><th>If right, next</th><th>If wrong, go to</th><th>Kind</th></tr></thead>
          <tbody>
            {model.tracks.flatMap(t => t.order.map((id, i) => { const r = ruleFor(model, id); return (
              <tr key={id}><td><img src={images[id]?.image} alt="" /> {t.name} #{i + 1}</td><td><SkillChip skill={model.sheets[id].skill} /></td><td>{where(r.pass) ?? <strong>Track complete</strong>}</td><td>{where(r.fail) ?? <strong>Teacher help</strong>}</td><td>{r.failKind}</td></tr>); }))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function TryTab({ model, skipRule, images }: { model: LadderModel; skipRule: boolean; images: Record<string, LadderSheet> }) {
  const [trackId, setTrackId] = useState(model.tracks[0]?.id ?? '');
  const [at, setAt] = useState('1');
  const [sim, setSim] = useState<SimState | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const start = () => {
    const t = model.tracks.find(x => x.id === trackId);
    if (!t || t.order.length === 0) return;
    const i = Math.max(1, Math.min(t.order.length, Number(at) || 1)) - 1;
    setSim(startSim(t.order[i]));
    setLog([`Start: ${t.name} #${i + 1}`]);
  };
  const respond = (right: boolean) => {
    if (!sim) return;
    const r = answer(model, sim, right, skipRule);
    const p = placeOf(model, r.state.current);
    setSim(r.state);
    setLog(l => [...l, r.state.done && !p ? r.message : `${r.message}${p ? `: ${p.track.name} #${p.index + 1}` : ''}`]);
  };
  const place = sim ? placeOf(model, sim.current) : null;
  return (
    <div className="card">
      <div className="bar">
        <label>Start on track<select value={trackId} onChange={e => setTrackId(e.target.value)}>{model.tracks.map(t => <option key={t.id} value={t.id}>{t.name} ({t.order.length})</option>)}</select></label>
        <label>at sheet<input type="number" min={1} value={at} onChange={e => setAt(e.target.value)} style={{ width: 80 }} /></label>
        <button type="button" className="primary" onClick={start} disabled={!model.tracks.find(t => t.id === trackId)?.order.length}>Start</button>
      </div>
      {!sim || !place ? <p className="muted">Pick a track and press Start. Then say whether the child got each sheet right or wrong and watch which sheet comes next.</p> : (
        <div className="big">
          <div>
            <p><strong>{place.track.name} #{place.index + 1}</strong> <SkillChip skill={model.sheets[sim.current].skill} /></p>
            <img src={images[sim.current]?.image} alt={model.sheets[sim.current].name} />
            <p>{sim.done ? <strong>{sim.done}</strong> : <>
              <button type="button" className="primary" onClick={() => respond(true)}>Child got it right</button>{' '}
              <button type="button" className="small danger" onClick={() => respond(false)}>Child got it wrong</button></>}{' '}
              <button type="button" className="small" onClick={() => { setSim(null); setLog([]); }}>Restart</button></p>
            {!sim.done && alternateFor(model, sim.current, new Set(sim.tried)) === null && <p className="muted">No other sheet is left for this skill, so a wrong answer steps back.</p>}
          </div>
          <div style={{ flex: 1, minWidth: 240 }}><strong>Path so far</strong><ol>{log.map((l, i) => <li key={i}>{l}</li>)}</ol></div>
        </div>
      )}
    </div>
  );
}

/** PDF downloads: one track, one skill, or every track in one file. */
function PdfTab({ model, images }: { model: LadderModel; images: Record<string, LadderSheet> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const skills = skillsInUse(model);
  const untagged = Object.values(model.sheets).filter(s => !s.skill).length;
  const go = async (key: string, sel: Selection) => {
    setBusy(key);
    setNote(null);
    try {
      const r = await downloadPdf(model, images, sel);
      setNote(`Downloaded ${r.file} (${r.sheets} sheets).`);
    } catch (e) { setNote(e instanceof Error ? e.message : 'The PDF could not be made.'); } finally { setBusy(null); }
  };
  const count = (skill: string) => Object.values(model.sheets).filter(s => s.skill === skill).length;
  return (
    <div className="card">
      <h2>PDF downloads</h2>
      <p className="muted">Each sheet gets its own page, labelled with track, position and skill, in the order of the ladder. The ladder stores a small picture of each sheet, so a full page looks soft: these PDFs are for reviewing and sharing the sets, not for printing.</p>
      {note && <p role="status">{note}</p>}
      <p><button type="button" className="primary" disabled={busy !== null || Object.keys(model.sheets).length === 0} onClick={() => void go('all', { kind: 'all' })}>{busy === 'all' ? 'Making PDF…' : `All tracks combined (${model.tracks.length} tracks, ${Object.keys(model.sheets).length} sheets)`}</button></p>
      <h3>By track</h3>
      <div className="bar">{model.tracks.map(t => (
        <button key={t.id} type="button" className="small" disabled={busy !== null || t.order.length === 0} onClick={() => void go(t.id, { kind: 'track', trackId: t.id })}>{busy === t.id ? 'Making PDF…' : `${t.name} (${t.order.length})`}</button>))}
        {model.tracks.length === 0 && <span className="muted">No tracks yet.</span>}
      </div>
      <h3>By skill <span className="muted">(sheets from every track that teach the skill)</span></h3>
      <div className="bar">{skills.map(k => (
        <button key={k} type="button" className="small" disabled={busy !== null} onClick={() => void go(`s:${k}`, { kind: 'skill', skill: k })}>{busy === `s:${k}` ? 'Making PDF…' : `${k} (${count(k)})`}</button>))}
        {untagged > 0 && <button type="button" className="small" disabled={busy !== null} onClick={() => void go('s:', { kind: 'skill', skill: '' })}>{busy === 's:' ? 'Making PDF…' : `No skill tag (${untagged})`}</button>}
        {skills.length === 0 && untagged === 0 && <span className="muted">No sheets yet.</span>}
      </div>
    </div>
  );
}
