import { useMemo, useState } from 'react';
import { failWords, placeOf, ruleFor, skillRuns, type LadderModel } from '../ladder';
import type { LadderSheet } from '../types';

/** Spread the skills evenly round the colour wheel so neighbours differ; every other one is darker. */
const palette = (skills: string[]) => {
  const named = skills.filter(Boolean);
  return (skill: string) => {
    const i = named.indexOf(skill);
    return i < 0 ? '#98897a' : `hsl(${Math.round((i * 360) / named.length + (i % 2) * 12)} 70% ${i % 2 ? 34 : 48}%)`;
  };
};

const LABEL = 250;
const DX = 26;
const ROW = 54;
const TOP = 34;

/**
 * The adaptive map as a picture. A row is one set (track) of worksheets in the order a child meets them, left to right.
 * Each dot is one worksheet; a coloured band names the skill a run of sheets teaches. Click a dot to see where the child goes next.
 */
export function GraphTab({ model, skipRule, images }: { model: LadderModel; skipRule: boolean; images: Record<string, LadderSheet> }) {
  const rows = model.tracks.filter(t => t.order.length > 0);
  // Start with an example already open, so the arrows explain themselves: the first sheet that has a different sheet to try.
  const example = useMemo(() => rows.flatMap(t => t.order).find(id => ruleFor(model, id).failKind === 'alternate') ?? rows[0]?.order[0] ?? null, [model, rows]);
  const [pickedId, setPicked] = useState<string | null>(null);
  const picked = pickedId && model.sheets[pickedId] ? pickedId : example;
  const [skill, setSkill] = useState<string | null>(null);

  const skills = useMemo(() => [...new Set(Object.values(model.sheets).map(s => s.skill))].sort(), [model]);
  const counts = useMemo(() => { const c: Record<string, number> = {}; for (const s of Object.values(model.sheets)) c[s.skill] = (c[s.skill] ?? 0) + 1; return c; }, [model]);
  const colour = useMemo(() => palette(skills), [skills]);
  const longest = Math.max(1, ...rows.map(t => t.order.length));
  const width = LABEL + longest * DX + 30;
  const height = TOP + rows.length * ROW + 10;
  const cy = (r: number) => TOP + r * ROW + 34;

  const pos = useMemo(() => {
    const m: Record<string, { x: number; y: number }> = {};
    rows.forEach((t, r) => t.order.forEach((id, i) => { m[id] = { x: LABEL + i * DX, y: cy(r) }; }));
    return m;
  }, [rows]);

  const rule = picked ? ruleFor(model, picked) : null;
  const here = picked ? placeOf(model, picked) : null;
  const skip = picked && here && skipRule ? here.track.order[here.index + 2] ?? null : null;
  const where = (id: string | null) => { const p = id ? placeOf(model, id) : null; return id && p ? `${p.track.name}, sheet ${p.index + 1}` : null; };

  const curve = (from: string, to: string) => {
    const a = pos[from], b = pos[to];
    if (!a || !b) return '';
    const lift = a.y === b.y ? -26 : 0;
    return `M${a.x},${a.y} Q${(a.x + b.x) / 2},${(a.y + b.y) / 2 + lift} ${b.x},${b.y}`;
  };
  const ticks = Array.from({ length: Math.floor(longest / 5) + 1 }, (_, i) => Math.max(1, i * 5)).filter((n, i, a) => n <= longest && a.indexOf(n) === i);

  const card = (title: string, tone: 'now' | 'ok' | 'hard', id: string | null, note: string) => (
    <div className={`gcard ${tone}`}>
      <strong>{title}</strong>
      {id && images[id] ? <img src={images[id].image} alt="" onClick={() => setPicked(id)} title="Click to move to this sheet" /> : <div className="gnone">—</div>}
      <div>{where(id) ?? 'None'}</div>
      <div className="muted">{note}</div>
    </div>
  );

  return (
    <div className="graph">
      <div className="ghow">
        <strong>How to read this map</strong>
        <ul>
          <li><b>One dot is one worksheet.</b> A row is one set of sheets, in the order a child meets them: start at the left, move right. Sheet numbers are along the top.</li>
          <li><b>The coloured band</b> behind a run of dots names the skill those sheets teach. Same colour = same skill, even on different rows.</li>
          <li><b>Click any dot</b> to see where that child goes next. A <span className="gok">green arrow</span> is where they go if the sheet goes well; a <span className="gbad">red arrow</span> is where they go if it is hard (usually a different sheet for the same skill). A dashed green arrow skips one sheet after two good ones in a row.</li>
        </ul>
        <p className="muted">{rows.length} sets · {Object.keys(model.sheets).length} worksheets · {skills.filter(Boolean).length} skills. Choose a skill below to see just where it is taught.</p>
      </div>
      <div className="legend">
        <button type="button" className={skill === null ? 'on' : ''} onClick={() => setSkill(null)}>All skills</button>
        {skills.map(s => (
          <button key={s || 'none'} type="button" className={skill === s ? 'on' : ''} onClick={() => setSkill(skill === s ? null : s)}>
            <span className="dot" style={{ background: colour(s) }} /> {s || 'no skill yet'} <span className="muted">({counts[s]})</span>
          </button>
        ))}
      </div>
      <div className="graph-wrap">
        <svg width={width} height={height} role="img" aria-label="Map of every set of worksheets and where a child goes next">
          <defs>
            <marker id="arrow-ok" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto"><path d="M0,0 L9,4.5 L0,9 z" fill="#1d7a3f" /></marker>
            <marker id="arrow-bad" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto"><path d="M0,0 L9,4.5 L0,9 z" fill="#c0392b" /></marker>
          </defs>
          <text x={LABEL - 12} y={14} textAnchor="end" className="graph-axis">sheet number →</text>
          {ticks.map(n => <g key={n}><line x1={LABEL + (n - 1) * DX} x2={LABEL + (n - 1) * DX} y1={18} y2={TOP + rows.length * ROW} stroke="#eadfca" strokeDasharray="2 4" /><text x={LABEL + (n - 1) * DX} y={14} textAnchor="middle" className="graph-axis">{n}</text></g>)}
          {rows.map((t, r) => (
            <g key={t.id} opacity={skill !== null && !t.order.some(id => model.sheets[id].skill === skill) ? 0.35 : 1}>
              <text x={LABEL - 14} y={cy(r) + 5} textAnchor="end" className="graph-label">{t.name.length > 32 ? `${t.name.slice(0, 31)}…` : t.name}</text>
              {skillRuns(t.order, model.sheets).map(run => {
                const w = (run.to - run.from + 1) * DX;
                const on = skill === null || run.skill === skill;
                return (
                  <g key={run.from} opacity={on ? 1 : 0.25}>
                    <rect x={LABEL + run.from * DX - 13} y={cy(r) - 15} width={w} height={30} rx={15} fill={colour(run.skill)} fillOpacity={0.16} stroke={colour(run.skill)} strokeOpacity={0.6} />
                    {w >= 78 && <text x={LABEL + run.from * DX - 6} y={cy(r) - 19} className="graph-skill" fill={colour(run.skill)}>{run.skill.length > Math.floor(w / 6.3) ? `${run.skill.slice(0, Math.floor(w / 6.3) - 1)}…` : run.skill}</text>}
                  </g>
                );
              })}
            </g>
          ))}
          {picked && rule?.fail && <path d={curve(picked, rule.fail)} fill="none" stroke="#c0392b" strokeWidth="2.5" markerEnd="url(#arrow-bad)" />}
          {picked && rule?.pass && <path d={curve(picked, rule.pass)} fill="none" stroke="#1d7a3f" strokeWidth="2.5" markerEnd="url(#arrow-ok)" />}
          {picked && skip && <path d={curve(picked, skip)} fill="none" stroke="#1d7a3f" strokeWidth="2" strokeDasharray="5 4" />}
          {rows.map(t => t.order.map(id => {
            const s = model.sheets[id];
            const p = pos[id];
            const dim = skill !== null && s.skill !== skill;
            const mark = id === picked ? 'now' : id === rule?.pass ? 'ok' : id === rule?.fail ? 'hard' : '';
            return (
              <circle key={id} cx={p.x} cy={p.y} r={mark ? 9 : 7} fill={colour(s.skill)} opacity={dim ? 0.15 : 1}
                stroke={mark === 'now' ? '#000' : mark === 'ok' ? '#1d7a3f' : mark === 'hard' ? '#c0392b' : '#fff'} strokeWidth={mark ? 3 : 1.5} style={{ cursor: 'pointer' }} onClick={() => setPicked(id)}>
                <title>{`${t.name}, sheet ${t.order.indexOf(id) + 1} · ${s.skill || 'no skill yet'}`}</title>
              </circle>
            );
          }))}
        </svg>
      </div>
      {picked && here && rule ? (
        <div className="graph-detail">
          <p className="gtitle">Selected: <strong>{here.track.name}, sheet {here.index + 1}</strong> · teaches <strong>{model.sheets[picked].skill || 'no skill yet'}</strong></p>
          <div className="gcards">
            {card('This sheet', 'now', picked, 'The child is working on it.')}
            <span className="garrow ok" aria-hidden="true">→</span>
            {card('If it goes well', 'ok', rule.pass, skip ? `After two good ones in a row they skip ahead to ${where(skip)}.` : rule.pass ? 'The next sheet on the same track.' : 'This was the last sheet: the set is complete.')}
            <span className="garrow bad" aria-hidden="true">→</span>
            {card('If it is hard', 'hard', rule.fail, `${failWords(rule.failKind)} After it, the child tries this sheet again.`)}
          </div>
        </div>
      ) : <p className="muted">Click a dot.</p>}
    </div>
  );
}
