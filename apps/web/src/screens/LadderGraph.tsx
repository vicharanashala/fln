import { useMemo, useState } from 'react';
import { placeOf, ruleFor, type LadderModel } from '../ladder';
import type { LadderSheet } from '../types';

/** Spread the skills evenly round the colour wheel so neighbours differ; every other one is darker. */
const palette = (skills: string[]) => {
  const named = skills.filter(Boolean);
  return (skill: string) => {
    const i = named.indexOf(skill);
    return i < 0 ? '#98897a' : `hsl(${Math.round((i * 360) / named.length + (i % 2) * 12)} 70% ${i % 2 ? 34 : 48}%)`;
  };
};

const LABEL = 220;
const DX = 15;
const ROW = 32;
const TOP = 16;

/**
 * The adaptive map as a picture: one row per track, one dot per sheet in order, coloured by skill.
 * Click a dot to see where a right answer and a wrong answer send the child.
 */
export function GraphTab({ model, skipRule, images }: { model: LadderModel; skipRule: boolean; images: Record<string, LadderSheet> }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [skill, setSkill] = useState<string | null>(null);

  const skills = useMemo(() => [...new Set(Object.values(model.sheets).map(s => s.skill))].sort(), [model]);
  const colour = useMemo(() => palette(skills), [skills]);
  const rows = model.tracks.filter(t => t.order.length > 0);
  const longest = Math.max(1, ...rows.map(t => t.order.length));
  const width = LABEL + longest * DX + 24;
  const height = TOP + rows.length * ROW + 8;

  const pos = useMemo(() => {
    const m: Record<string, { x: number; y: number }> = {};
    rows.forEach((t, r) => t.order.forEach((id, i) => { m[id] = { x: LABEL + i * DX, y: TOP + r * ROW + 14 }; }));
    return m;
  }, [rows]);

  const rule = picked ? ruleFor(model, picked) : null;
  const here = picked ? placeOf(model, picked) : null;
  const skip = picked && here && skipRule ? here.track.order[here.index + 2] ?? null : null;
  const where = (id: string | null) => { const p = id ? placeOf(model, id) : null; return id && p ? `${p.track.name} #${p.index + 1}` : null; };

  const curve = (from: string, to: string) => {
    const a = pos[from], b = pos[to];
    if (!a || !b) return '';
    const lift = a.y === b.y ? -16 : 0;
    return `M${a.x},${a.y} Q${(a.x + b.x) / 2},${(a.y + b.y) / 2 + lift} ${b.x},${b.y}`;
  };

  return (
    <div className="graph">
      <p className="muted">One row per track, one dot per sheet in order, coloured by skill. Click a dot to see where a right answer (green) and a wrong answer (red) send the child. Click a skill to show only its sheets.</p>
      <div className="legend">
        {skills.map(s => (
          <button key={s || 'none'} type="button" className={skill === s ? 'on' : ''} onClick={() => setSkill(skill === s ? null : s)}>
            <span className="dot" style={{ background: colour(s) }} /> {s || 'no skill'}
          </button>
        ))}
      </div>
      <div className="graph-wrap">
        <svg width={width} height={height} role="img" aria-label="Adaptive map of all tracks">
          <defs>
            <marker id="arrow-ok" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#1d7a3f" /></marker>
            <marker id="arrow-bad" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#c0392b" /></marker>
          </defs>
          {rows.map((t, r) => (
            <g key={t.id}>
              <text x={LABEL - 12} y={TOP + r * ROW + 18} textAnchor="end" className="graph-label">{t.name.length > 30 ? `${t.name.slice(0, 29)}…` : t.name} ({t.order.length})</text>
              <line x1={LABEL} x2={LABEL + (t.order.length - 1) * DX} y1={TOP + r * ROW + 14} y2={TOP + r * ROW + 14} stroke="#d9c7a8" />
            </g>
          ))}
          {picked && rule?.fail && <path d={curve(picked, rule.fail)} fill="none" stroke="#c0392b" strokeWidth="2" markerEnd="url(#arrow-bad)" />}
          {picked && rule?.pass && <path d={curve(picked, rule.pass)} fill="none" stroke="#1d7a3f" strokeWidth="2" markerEnd="url(#arrow-ok)" />}
          {picked && skip && <path d={curve(picked, skip)} fill="none" stroke="#1d7a3f" strokeWidth="1.5" strokeDasharray="4 3" />}
          {rows.map(t => t.order.map(id => {
            const s = model.sheets[id];
            const p = pos[id];
            const dim = skill !== null && s.skill !== skill;
            return (
              <circle key={id} cx={p.x} cy={p.y} r={id === picked ? 7 : 5} fill={colour(s.skill)} opacity={dim ? 0.12 : 1}
                stroke={id === picked ? '#000' : 'none'} strokeWidth="2" style={{ cursor: 'pointer' }} onClick={() => setPicked(id)}>
                <title>{`${t.name} #${t.order.indexOf(id) + 1} · ${s.skill || 'no skill'}`}</title>
              </circle>
            );
          }))}
        </svg>
      </div>
      {picked && here && rule ? (
        <div className="graph-detail">
          <img src={images[picked]?.image} alt="" />
          <div>
            <p><strong>{here.track.name} #{here.index + 1}</strong> · {model.sheets[picked].skill || 'no skill'}</p>
            <p>Right: {where(rule.pass) ?? 'track complete'}{skip ? ` (two right in a row: ${where(skip)})` : ''}</p>
            <p>Wrong: {where(rule.fail) ?? 'teacher help'} <span className="muted">({rule.failKind})</span></p>
          </div>
          {rule.fail && <img src={images[rule.fail]?.image} alt="" />}
        </div>
      ) : <p className="muted">Click a dot.</p>}
    </div>
  );
}
