import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { api } from '../api';
import { ANSWER_KINDS, OUTCOMES, answerOutcome, classify, outcomeRoutes, placeOf, startSim, type AnswerKind, type AnswerZone, type Classified, type LadderModel, type OutcomeKind, type SheetDesign, type SimState, type Stroke } from '../ladder';
import type { LadderSheet } from '../types';

const CRAYONS = ['#1f3a8a', '#b42318', '#1a7f37', '#111111'];
const hue = (skill: string) => { let h = 0; for (const c of skill.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const chip = (skill: string) => <span className="chip" style={{ background: skill ? `hsl(${hue(skill)} 55% 40%)` : '#98897a' }}>{skill || 'no skill'}</span>;

interface Props { model: LadderModel; skipRule: boolean; sheets: Record<string, LadderSheet>; setSheets: (f: (s: Record<string, LadderSheet>) => Record<string, LadderSheet>) => void; fail: (e: unknown) => void }

/** Try a sheet as a child would: see the whole page, draw on it (or upload a photo of a solved copy), and the result decides the next sheet. */
export function TryAsKid({ model, skipRule, sheets, setSheets, fail }: Props) {
  const [trackId, setTrackId] = useState(model.tracks[0]?.id ?? '');
  const [at, setAt] = useState('1');
  const [sim, setSim] = useState<SimState | null>(null);
  const [log, setLog] = useState<{ text: string; sheet: string }[]>([]);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [colour, setColour] = useState(CRAYONS[0]);
  const [photo, setPhoto] = useState<string | null>(null);
  const [found, setFound] = useState<Classified | null | 'ask'>(null);
  const [designing, setDesigning] = useState(false);
  const [full, setFull] = useState<Record<string, string | null>>({});
  const photoInput = useRef<HTMLInputElement>(null);

  const current = sim ? sheets[sim.current] : undefined;
  const place = sim ? placeOf(model, sim.current) : null;

  useEffect(() => {
    if (!sim || !current?.hasFull || sim.current in full) return;
    const id = sim.current;
    api.ladderFull(id).then(r => setFull(f => ({ ...f, [id]: r.image })), e => fail(e));
  }, [sim, current?.hasFull, full, fail]);

  const reset = () => { setStrokes([]); setPhoto(null); setFound(null); };
  const start = () => {
    const t = model.tracks.find(x => x.id === trackId);
    if (!t || t.order.length === 0) return;
    const i = Math.max(1, Math.min(t.order.length, Number(at) || 1)) - 1;
    setSim(startSim(t.order[i]));
    setLog([{ text: `Start: ${t.name} #${i + 1}`, sheet: t.order[i] }]);
    reset(); setDesigning(false);
  };
  const apply = (kind: OutcomeKind) => {
    if (!sim) return;
    const r = answerOutcome(model, sim, kind, skipRule);
    const p = placeOf(model, r.state.current);
    setSim(r.state);
    setLog(l => [...l, { text: `${r.message}${p && !r.state.done ? `: ${p.track.name} #${p.index + 1}` : ''}${r.state.done ? ` ${r.state.done}` : ''}`, sheet: r.state.current }]);
    reset();
  };
  const finish = () => {
    if (!current) return;
    const result = photo ? null : classify(current.design, strokes);
    setFound(result ?? 'ask');
  };
  const routes = useMemo(() => (sim ? outcomeRoutes(model, sim.current, skipRule) : []), [model, sim, skipRule]);
  const track = model.tracks.find(t => t.id === trackId);

  return (
    <div className="card">
      <div className="bar">
        <label>Start on track<select value={trackId} onChange={e => setTrackId(e.target.value)}>{model.tracks.map(t => <option key={t.id} value={t.id}>{t.name} ({t.order.length})</option>)}</select></label>
        <label>at sheet<input type="number" min={1} value={at} onChange={e => setAt(e.target.value)} style={{ width: 80 }} /></label>
        <button type="button" className="primary" onClick={start} disabled={!track?.order.length}>Start</button>
      </div>
      {!sim || !place || !current ? <p className="muted">Pick a track and press Start. You will see the whole sheet. Draw on it the way a three-year-old would (or upload a photo of a solved copy) and the sheet that comes next is chosen from what was done.</p> : (
        <div className="kid">
          <div className="kid-stage">
            <p><strong>{place.track.name} #{place.index + 1}</strong> {chip(current.skill)} {current.design?.expected && <span className="muted">Asks: {current.design.expected}</span>}</p>
            {!current.hasFull && <p className="warn">Only the small picture is stored for this sheet. Use "add full-size pages" on the Sheets tab to preview and mark it properly.</p>}
            {photo ? <img className="kid-photo" src={photo} alt="Solved worksheet" /> : (
              <Stage image={full[sim.current] ?? current.image} strokes={strokes} setStrokes={setStrokes} colour={colour} designing={designing} design={current.design}
                onZones={zones => saveDesign(current, { kind: current.design?.kind ?? 'circle', expected: current.design?.expected ?? '', zones })} />
            )}
            {!designing && !photo && <div className="bar">
              {CRAYONS.map(c => <button key={c} type="button" className={`crayon ${c === colour ? 'on' : ''}`} style={{ background: c }} onClick={() => setColour(c)} aria-label={`Crayon ${c}`} />)}
              <button type="button" className="small" onClick={() => setStrokes(s => s.slice(0, -1))} disabled={strokes.length === 0}>Undo</button>
              <button type="button" className="small" onClick={() => setStrokes([])} disabled={strokes.length === 0}>Clear</button>
            </div>}
            <div className="bar">
              <button type="button" className="small" onClick={() => photoInput.current?.click()}>Upload a solved copy instead</button>
              <input ref={photoInput} type="file" accept="image/*" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setPhoto(await readPhoto(f)); setFound('ask'); } }} />
              {photo && <button type="button" className="small" onClick={reset}>Remove the photo</button>}
              <label className="check"><input type="checkbox" checked={designing} onChange={e => { setDesigning(e.target.checked); reset(); }} /> Mark the answer places on this sheet (author)</label>
            </div>
            {designing && <Designer sheet={current} onSave={d => saveDesign(current, d)} />}
          </div>
          <div className="kid-side">
            {!sim.done && !designing && (found === null ? (
              <p><button type="button" className="primary" onClick={finish}>The child is finished</button> <button type="button" className="small" onClick={() => { setSim(null); setLog([]); reset(); }}>Restart</button></p>
            ) : (
              <div className="found">
                {found !== 'ask' && <><p><strong>{OUTCOMES.find(o => o.kind === found.kind)?.label}.</strong> {found.reason}</p>
                  <p><button type="button" className="primary" onClick={() => apply(found.kind)}>Go to the next sheet</button> <button type="button" className="small" onClick={() => setFound('ask')}>It was something else</button></p></>}
                {found === 'ask' && <><p><strong>What did the child do?</strong> {photo ? 'Look at the photo and choose.' : 'This sheet has no answer places marked yet, so choose.'}</p>
                  <div className="outs">{OUTCOMES.map(o => <button key={o.kind} type="button" className="small" title={o.hint} onClick={() => apply(o.kind)}>{o.label}</button>)}</div>
                  <button type="button" className="small" onClick={reset}>Back to the sheet</button></>}
              </div>
            ))}
            {sim.done && <p><strong>{sim.done}</strong> <button type="button" className="small" onClick={() => { setSim(null); setLog([]); reset(); }}>Restart</button></p>}
            <strong>Where each thing a child can do leads</strong>
            <table className="routes"><tbody>{routes.map(r => (
              <tr key={r.kind}><td title={OUTCOMES.find(o => o.kind === r.kind)?.hint}>{r.label}</td><td>{r.next && sheets[r.next] ? <><img src={sheets[r.next].image} alt="" /> {(() => { const p = placeOf(model, r.next); return p ? `${p.track.name} #${p.index + 1}` : ''; })()}{r.next === sim.current ? ' (same sheet again)' : ''}</> : <em>teacher help</em>}</td></tr>))}</tbody></table>
            <strong>Path so far</strong>
            <ol>{log.map((l, i) => <li key={i}>{l.text}</li>)}</ol>
          </div>
        </div>
      )}
    </div>
  );

  async function saveDesign(sheet: LadderSheet, design: SheetDesign) {
    try { const { sheet: saved } = await api.ladderSaveDesign(sheet.id, design); setSheets(s => ({ ...s, [sheet.id]: { ...s[sheet.id], design: saved.design } })); } catch (e) { fail(e); }
  }
}

/** A photo of a solved copy, reduced so it is quick to show. It stays in the browser; nothing is saved. */
async function readPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const width = Math.min(900, bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = Math.round(bitmap.height * width / bitmap.width);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.8);
}

interface Mark { points: Stroke; colour: string }
function Stage({ image, strokes, setStrokes, colour, designing, design, onZones }: { image: string; strokes: Stroke[]; setStrokes: (f: (s: Stroke[]) => Stroke[]) => void; colour: string; designing: boolean; design?: SheetDesign; onZones: (z: AnswerZone[]) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const colours = useRef<string[]>([]);
  const live = useRef<Stroke | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [rubber, setRubber] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [role, setRole] = useState<'target' | 'distractor'>('target');

  // Each stroke keeps the colour it was drawn in.
  useEffect(() => { while (colours.current.length < strokes.length) colours.current.push(colour); colours.current.length = strokes.length; }, [strokes, colour]);
  const marks: Mark[] = strokes.map((points, i) => ({ points, colour: colours.current[i] ?? colour }));

  const paint = (extra: Mark | null) => {
    const c = canvas.current; const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, c.width / 120);
    for (const m of extra ? [...marks, extra] : marks) {
      ctx.strokeStyle = m.colour; ctx.beginPath();
      m.points.forEach(([x, y], i) => (i ? ctx.lineTo(x * c.width, y * c.height) : ctx.moveTo(x * c.width, y * c.height)));
      if (m.points.length === 1) ctx.lineTo(m.points[0][0] * c.width + 0.1, m.points[0][1] * c.height);
      ctx.stroke();
    }
  };
  useEffect(() => { paint(null); });

  const at = (e: ReactPointerEvent): [number, number] => {
    const r = (box.current as HTMLDivElement).getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  const down = (e: ReactPointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = at(e);
    if (designing) { drag.current = { x, y }; setRubber({ x, y, w: 0, h: 0 }); } else live.current = [[x, y]];
  };
  const move = (e: ReactPointerEvent) => {
    const [x, y] = at(e);
    if (designing && drag.current) { const d = drag.current; setRubber({ x: Math.min(x, d.x), y: Math.min(y, d.y), w: Math.abs(x - d.x), h: Math.abs(y - d.y) }); }
    else if (live.current) { live.current.push([x, y]); paint({ points: live.current, colour }); }
  };
  const up = () => {
    if (designing && drag.current && rubber) {
      drag.current = null;
      if (rubber.w > 0.02 && rubber.h > 0.02) onZones([...(design?.zones ?? []), { id: `z${Date.now().toString(36)}`, ...rubber, role }]);
      setRubber(null);
    } else if (live.current) { const s = live.current; live.current = null; colours.current.push(colour); setStrokes(list => [...list, s]); }
  };

  return (
    <div>
      {designing && <div className="bar"><strong>Drag a box over each picture.</strong>
        <label className="check"><input type="radio" checked={role === 'target'} onChange={() => setRole('target')} /> the right answer</label>
        <label className="check"><input type="radio" checked={role === 'distractor'} onChange={() => setRole('distractor')} /> a wrong picture</label></div>}
      <div className="stage" ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <img src={image} alt="The worksheet" draggable={false} onLoad={e => { const c = canvas.current; if (c) { c.width = e.currentTarget.naturalWidth; c.height = e.currentTarget.naturalHeight; paint(null); } }} />
        <canvas ref={canvas} />
        {designing && [...(design?.zones ?? []), ...(rubber ? [{ id: 'r', ...rubber, role }] : [])].map(z => <div key={z.id} className={`zone ${z.role}`} style={{ left: `${z.x * 100}%`, top: `${z.y * 100}%`, width: `${z.w * 100}%`, height: `${z.h * 100}%` }} />)}
      </div>
    </div>
  );
}

/** Author tools for one sheet: what it asks for, and the list of marked places. */
function Designer({ sheet, onSave }: { sheet: LadderSheet; onSave: (d: SheetDesign) => void }) {
  const d: SheetDesign = sheet.design ?? { kind: 'circle', expected: '', zones: [] };
  return (
    <div className="designer">
      <div className="bar">
        <label>The sheet asks the child to<select value={d.kind} onChange={e => onSave({ ...d, kind: e.target.value as AnswerKind })}>{ANSWER_KINDS.map(k => <option key={k.kind} value={k.kind}>{k.label}</option>)}</select></label>
        <label>In words<input key={sheet.id + d.expected} defaultValue={d.expected} maxLength={300} placeholder="e.g. Circle the ball" style={{ minWidth: 260 }} onBlur={e => { if (e.target.value.trim() !== d.expected) onSave({ ...d, expected: e.target.value }); }} /></label>
      </div>
      {d.zones.length === 0 ? <p className="muted">No answer places yet. Without them, a person chooses what the child did. With them, the page marks itself: the right picture marked is correct, a wrong picture is wrong, marks all over the page are a scribble, and nothing is blank.</p> : (
        <ul>{d.zones.map((z, i) => <li key={z.id}><span className={`swatch ${z.role}`} /> Place {i + 1}: {z.role === 'target' ? 'right answer' : 'wrong picture'}{' '}
          <button type="button" className="small" onClick={() => onSave({ ...d, zones: d.zones.map(x => (x.id === z.id ? { ...x, role: x.role === 'target' ? 'distractor' : 'target' } : x)) })}>switch</button>{' '}
          <button type="button" className="small danger" onClick={() => onSave({ ...d, zones: d.zones.filter(x => x.id !== z.id) })}>remove</button></li>)}</ul>
      )}
    </div>
  );
}
