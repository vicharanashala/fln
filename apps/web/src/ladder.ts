/**
 * The rules of the worksheet ladder builder. Pure functions: the screen only draws what these decide.
 *
 *  - Right: the next sheet on the same track. With the skip rule on, two right answers in a row skip one sheet.
 *  - Wrong: the nearest sheet on ANOTHER track that has the same skill; after it the child retries the sheet they missed.
 *  - No such sheet: step back one sheet on the same track. At the first sheet: teacher help.
 */
export interface LadderSheetInfo { id: string; name: string; skill: string; design?: SheetDesign }
export interface LadderTrackInfo { id: string; name: string; order: string[] }
export interface LadderModel {
  tracks: LadderTrackInfo[];
  sheets: Record<string, LadderSheetInfo>;
  /** When on, a sheet with no skill is matched to the untagged sheet at the nearest position on another track. */
  byPosition?: boolean;
}

export interface Place { track: LadderTrackInfo; index: number }

export function placeOf(model: LadderModel, sheetId: string): Place | null {
  for (const track of model.tracks) {
    const index = track.order.indexOf(sheetId);
    if (index >= 0) return { track, index };
  }
  return null;
}

const relative = (p: Place) => p.index / Math.max(1, p.track.order.length - 1);

/** The nearest sheet (by position along its track) on another track with the same skill, never one in `exclude`. */
export function alternateFor(model: LadderModel, sheetId: string, exclude: ReadonlySet<string> = new Set()): string | null {
  const here = placeOf(model, sheetId);
  const skill = model.sheets[sheetId]?.skill ?? '';
  if (!here || (!skill && !model.byPosition)) return null;
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const track of model.tracks) {
    if (track.id === here.track.id) continue;
    track.order.forEach((id, index) => {
      if ((model.sheets[id]?.skill ?? '') !== skill || exclude.has(id)) return;
      const distance = Math.abs(relative({ track, index }) - relative(here));
      if (distance < bestDistance) { bestDistance = distance; best = id; }
    });
  }
  return best;
}

export type FailKind = 'alternate' | 'position match' | 'step back' | 'teacher';
export interface SheetRule { pass: string | null; fail: string | null; failKind: FailKind }

/** What happens after a right and after a wrong answer, before any history (the table in the map). */
export function ruleFor(model: LadderModel, sheetId: string): SheetRule {
  const here = placeOf(model, sheetId);
  if (!here) return { pass: null, fail: null, failKind: 'teacher' };
  const alternate = alternateFor(model, sheetId);
  const previous = here.track.order[here.index - 1] ?? null;
  return { pass: here.track.order[here.index + 1] ?? null, fail: alternate ?? previous, failKind: alternate ? (model.sheets[sheetId].skill ? 'alternate' : 'position match') : previous ? 'step back' : 'teacher' };
}

/** Skills that appear on one track only: a wrong answer there has no alternate. */
export function singleTrackSkills(model: LadderModel): string[] {
  const tracksOf = new Map<string, Set<string>>();
  for (const track of model.tracks) for (const id of track.order) {
    const skill = model.sheets[id]?.skill;
    if (skill) tracksOf.set(skill, (tracksOf.get(skill) ?? new Set()).add(track.id));
  }
  return [...tracksOf].filter(([, tracks]) => tracks.size < 2).map(([skill]) => skill).sort();
}

export interface SimState { current: string; returnTo: string | null; streak: number; tried: string[]; done: string | null; blanks?: number }

export function startSim(sheetId: string): SimState { return { current: sheetId, returnTo: null, streak: 0, tried: [sheetId], done: null }; }

/** One answer in the try-it simulator. Returns the new state and a plain sentence for the path log. */
export function answer(model: LadderModel, state: SimState, right: boolean, skipRule: boolean): { state: SimState; message: string } {
  const here = placeOf(model, state.current);
  if (!here || state.done) return { state, message: 'Finished' };
  const next = (patch: Partial<SimState>, message: string) => {
    const merged = { ...state, ...patch };
    if (!merged.done && !merged.tried.includes(merged.current)) merged.tried = [...merged.tried, merged.current];
    return { state: merged, message };
  };
  if (right) {
    if (state.returnTo) return next({ current: state.returnTo, returnTo: null, streak: state.streak + 1 }, 'Right: back to retry the sheet missed earlier');
    const streak = state.streak + 1;
    const skip = skipRule && streak >= 2 && here.track.order[here.index + 2];
    if (skip) return next({ current: skip, streak: 0 }, 'Right twice: skipped one sheet');
    const upcoming = here.track.order[here.index + 1];
    if (!upcoming) return next({ streak, done: 'Track complete.' }, 'Right: track complete');
    return next({ current: upcoming, streak }, 'Right: next sheet');
  }
  const origin = state.returnTo ?? state.current;
  const alternate = alternateFor(model, state.current, new Set(state.tried));
  if (alternate) return next({ current: alternate, returnTo: origin, streak: 0 }, 'Wrong: a different sheet for the same skill');
  const originPlace = placeOf(model, origin);
  const previous = originPlace?.track.order[originPlace.index - 1];
  if (previous) return next({ current: previous, returnTo: null, streak: 0 }, 'Wrong: nothing else for this skill, stepped back');
  return next({ streak: 0, done: 'Teacher help needed: there is nothing easier to try.' }, 'Wrong: teacher help');
}

/** The whole map as plain data, for copying. Sheets are named by their original file. */
export function exportMap(model: LadderModel, skipRule: boolean) {
  const label = (id: string | null) => { const p = id ? placeOf(model, id) : null; return id && p ? `${model.sheets[id].name} (${p.track.name} #${p.index + 1})` : null; };
  return {
    skipRule,
    tracks: model.tracks.map(track => ({
      name: track.name,
      sheets: track.order.map((id, index) => { const r = ruleFor(model, id); return { position: index + 1, file: model.sheets[id].name, skill: model.sheets[id].skill || null, ifRight: label(r.pass), ifWrong: label(r.fail), ifWrongKind: r.failKind }; }),
    })),
  };
}

/** Plain-text order of file names so a folder of pictures can be added in the order a person expects: 2 before 10. */
export function byFileName(a: string, b: string): number { return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }); }

/* ---------------------------------------------------------------------------------------------
 * Nothing on a sheet is right or wrong. A child makes something, and the next sheet follows from WHAT THEY MADE.
 *
 * Marks, from the first a hand makes to the ones that need most control (the usual order children grow into them):
 *   nothing, scribble, dots, vertical line, horizontal line, zigzag, slanted line, loop (circle), cross, closed shape,
 * and "their own picture" (a house, a sun: whatever they imagined, named by the person watching).
 * Each sheet INVITES one mark. After a sheet:
 *   - made the invited mark, or one needing more control, or their own picture -> on to the next sheet
 *   - made a simpler mark -> the sheet that invites exactly that mark (they have shown where they are), then back
 *   - made nothing -> the same sheet once more with a teacher's encouragement, then one step back
 * ------------------------------------------------------------------------------------------- */
export type MarkKind = 'nothing' | 'scribble' | 'dots' | 'vertical' | 'horizontal' | 'zigzag' | 'slanted' | 'loop' | 'cross' | 'shape' | 'own';
export const MARKS: { kind: MarkKind; label: string; hint: string; rank: number }[] = [
  { kind: 'nothing', label: 'Made nothing', hint: 'No mark at all.', rank: 0 },
  { kind: 'scribble', label: 'Scribbled', hint: 'Back-and-forth marks all over, no single shape.', rank: 1 },
  { kind: 'dots', label: 'Dots or dabs', hint: 'Short taps or tiny marks.', rank: 2 },
  { kind: 'vertical', label: 'Up-and-down lines', hint: 'Straight lines from top to bottom.', rank: 3 },
  { kind: 'horizontal', label: 'Side-to-side lines', hint: 'Straight lines from left to right.', rank: 3 },
  { kind: 'zigzag', label: 'Zigzag or wavy line', hint: 'One line turning back and forth.', rank: 4 },
  { kind: 'slanted', label: 'Slanted lines', hint: 'Straight lines that lean.', rank: 4 },
  { kind: 'loop', label: 'Loops or circles', hint: 'A line that comes back to where it began.', rank: 5 },
  { kind: 'cross', label: 'A cross', hint: 'One line over another.', rank: 6 },
  { kind: 'shape', label: 'A closed shape with corners', hint: 'Square, triangle or similar.', rank: 7 },
  { kind: 'own', label: 'Their own picture', hint: 'A drawing of something they imagined (a house, a sun).', rank: 9 },
];
const rankOf = (k: MarkKind | undefined) => MARKS.find(m => m.kind === k)?.rank ?? 0;
export const markLabel = (k: MarkKind) => MARKS.find(m => m.kind === k)?.label ?? k;

/** What a sheet invites the child to make, and a note on what it looks like. */
export interface SheetDesign { invites: MarkKind; note: string }
/** One pencil stroke: points in fractions of the sheet width and height. */
export type Stroke = [number, number][];

const ASPECT = 4 / 3; // sheets are taller than wide: y is stretched so distances are true
type P = [number, number];
const scaled = (s: Stroke): P[] => s.map(([x, y]) => [x, y * ASPECT]);
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

interface Shape { kind: 'dot' | 'vertical' | 'horizontal' | 'slanted' | 'zigzag' | 'loop' | 'shape' | 'scribble'; cx: number; cy: number; w: number; h: number }

/** Turns a stroke makes, as signed angles between steps, after thinning the points so a shaky hand does not count as corners. */
function turns(pts: P[]): number[] {
  const thin: P[] = [pts[0]];
  for (const p of pts) if (dist(p, thin[thin.length - 1]) > 0.02) thin.push(p);
  const out: number[] = [];
  for (let i = 1; i < thin.length - 1; i++) {
    const a = Math.atan2(thin[i][1] - thin[i - 1][1], thin[i][0] - thin[i - 1][0]);
    const b = Math.atan2(thin[i + 1][1] - thin[i][1], thin[i + 1][0] - thin[i][0]);
    let d = b - a;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    out.push(d);
  }
  return out;
}

function shapeOf(stroke: Stroke): Shape {
  const pts = scaled(stroke);
  const xs = pts.map(p => p[0]); const ys = pts.map(p => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = x1 - x0; const h = y1 - y0;
  const base = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w, h };
  let length = 0;
  for (let i = 1; i < pts.length; i++) length += dist(pts[i - 1], pts[i]);
  if (length < 0.04) return { kind: 'dot', ...base };
  const chord = dist(pts[0], pts[pts.length - 1]);
  const t = turns(pts);
  const sharp = t.filter(a => Math.abs(a) > 0.9).length;
  const total = t.reduce((a, b) => a + b, 0);
  if (chord / length > 0.85) {
    if (h > 2 * w) return { kind: 'vertical', ...base };
    if (w > 2 * h) return { kind: 'horizontal', ...base };
    return { kind: 'slanted', ...base };
  }
  const closed = chord < 0.3 * Math.max(w, h, 0.0001) + 0.03;
  if (closed && Math.abs(total) > 4.5 && length > 0.1) return { kind: sharp >= 3 ? 'shape' : 'loop', ...base };
  // A zigzag travels from one end to the other; a scribble turns back on itself and stays in one place.
  const travels = chord / Math.max(w, h, 0.0001) > 0.7;
  if (travels && (sharp >= 2 || t.filter(a => Math.abs(a) > 0.5).length >= 4)) return { kind: 'zigzag', ...base };
  if (sharp >= 6 || (length > 1.2 && sharp >= 4)) return { kind: 'scribble', ...base };
  if (sharp >= 2) return { kind: 'zigzag', ...base };
  return { kind: 'scribble', ...base };
}

/** Share of an 8x8 grid over the sheet that the marks touch: scribbling covers a lot of it. */
function coverage(strokes: Stroke[]): number {
  const cells = new Set<number>();
  for (const s of strokes) for (const [x, y] of s) cells.add(Math.min(7, Math.max(0, Math.floor(y * 8))) * 8 + Math.min(7, Math.max(0, Math.floor(x * 8))));
  return cells.size / 64;
}

/** Names what the strokes look like. Returns null when it cannot tell (a mix, or a picture): then a person chooses. */
export function markKind(strokes: Stroke[]): { kind: MarkKind; reason: string } | null {
  const ink = strokes.filter(s => s.length > 0);
  if (ink.length === 0) return { kind: 'nothing', reason: 'No mark was made.' };
  const shapes = ink.map(shapeOf);
  const count = (k: Shape['kind']) => shapes.filter(x => x.kind === k).length;
  const n = shapes.length;
  if (coverage(ink) >= 0.5 && n >= 3) return { kind: 'scribble', reason: 'Marks cover much of the page.' };
  if (count('dot') === n) return { kind: 'dots', reason: `${n} dot${n > 1 ? 's' : ''} or dab${n > 1 ? 's' : ''}.` };
  const v = shapes.filter(x => x.kind === 'vertical'); const hz = shapes.filter(x => x.kind === 'horizontal');
  if (v.length === 1 && hz.length === 1 && n === 2) {
    const [a, b] = [v[0], hz[0]];
    if (Math.abs(a.cx - b.cx) < b.w / 2 && Math.abs(b.cy - a.cy) < a.h / 2) return { kind: 'cross', reason: 'One line across another.' };
  }
  const named: [Shape['kind'], MarkKind, string][] = [['vertical', 'vertical', 'Up-and-down lines.'], ['horizontal', 'horizontal', 'Side-to-side lines.'], ['slanted', 'slanted', 'Slanted lines.'], ['zigzag', 'zigzag', 'A zigzag or wavy line.'], ['loop', 'loop', 'Loops or circles.'], ['shape', 'shape', 'A closed shape with corners.'], ['scribble', 'scribble', 'Scribbled marks.']];
  for (const [k, mark, reason] of named) if (count(k) >= Math.ceil(n * 0.7)) return { kind: mark, reason };
  return null;
}

const nearestWithMark = (model: LadderModel, mark: MarkKind, from: string, exclude: ReadonlySet<string>): string | null => {
  const here = placeOf(model, from);
  let best: string | null = null; let bestDistance = Infinity;
  for (const track of model.tracks) track.order.forEach((id, index) => {
    if (id === from || exclude.has(id) || model.sheets[id]?.design?.invites !== mark) return;
    const d = here ? Math.abs(relative({ track, index }) - relative(here)) + (track.id === here.track.id ? 0 : 0.01) : index;
    if (d < bestDistance) { best = id; bestDistance = d; }
  });
  return best;
};

/** One finished sheet in the simulator, given what the child made. */
export function answerMark(model: LadderModel, state: SimState, made: MarkKind, skipRule: boolean): { state: SimState; message: string } {
  const invited = model.sheets[state.current]?.design?.invites;
  const name = markLabel(made).toLowerCase();
  if (made === 'nothing') {
    if ((state.blanks ?? 0) < 1) return { state: { ...state, blanks: 1, streak: 0 }, message: 'Made nothing: same sheet again, with the teacher encouraging' };
    const r = answer(model, { ...state, blanks: 0 }, false, skipRule);
    return { state: r.state, message: `Made nothing twice. ${r.message.replace(/^Wrong: /, 'Stepped back: ')}` };
  }
  if (!invited || rankOf(made) >= rankOf(invited)) {
    const r = answer(model, { ...state, blanks: 0 }, true, skipRule);
    return { state: r.state, message: `Made ${name}${invited ? ` (the sheet invites ${markLabel(invited).toLowerCase()})` : ''}. ${r.message.replace(/^Right: /, '')}` };
  }
  const there = nearestWithMark(model, made, state.current, new Set(state.tried));
  if (there) {
    const origin = state.returnTo ?? state.current;
    return { state: { ...state, current: there, returnTo: origin, streak: 0, blanks: 0, tried: [...state.tried, there] }, message: `Made ${name}, simpler than the sheet invites: a sheet that invites exactly that, then back` };
  }
  const r = answer(model, { ...state, blanks: 0 }, false, skipRule);
  return { state: r.state, message: `Made ${name}, simpler than the sheet invites; no sheet for it. ${r.message.replace(/^Wrong: /, '')}` };
}

/** For one sheet: where each thing a child can make leads. */
export function markRoutes(model: LadderModel, sheetId: string, skipRule: boolean): { kind: MarkKind; label: string; next: string | null; message: string }[] {
  return MARKS.map(m => {
    const r = answerMark(model, startSim(sheetId), m.kind, skipRule);
    return { kind: m.kind, label: m.label, next: r.state.done ? null : r.state.current, message: r.message };
  });
}

/** Consecutive sheets of one track that teach the same skill, as [first index, last index, skill]: the coloured bands in the graph. */
export function skillRuns(order: string[], sheets: Record<string, { skill: string }>): { from: number; to: number; skill: string }[] {
  const runs: { from: number; to: number; skill: string }[] = [];
  order.forEach((id, i) => {
    const skill = sheets[id]?.skill ?? '';
    const last = runs[runs.length - 1];
    if (last && last.skill === skill) last.to = i; else runs.push({ from: i, to: i, skill });
  });
  return runs;
}

/** What a failKind means, in plain words for someone new to the map. */
export function failWords(kind: FailKind): string {
  switch (kind) {
    case 'alternate': return 'A different sheet that teaches the same skill, so the child gets a fresh try.';
    case 'position match': return 'A sheet at the same place on another track (these sheets have no skill tag yet, so this is a guess).';
    case 'step back': return 'One sheet back on the same track: nothing else teaches this skill, so the child goes back to something easier.';
    case 'teacher': return 'This is the first sheet and nothing easier exists: the teacher helps.';
  }
}
