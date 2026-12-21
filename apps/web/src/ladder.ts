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
 * What a child can DO on a sheet, and how that decides the next sheet.
 *
 * A child of three rarely gives a clean right or wrong. The six outcomes below are every thing a pencil can
 * leave on the page. Each says something different about the child, so each routes differently:
 *   correct   -> on (the skill is there)
 *   partial   -> a different sheet for the same skill (half there)
 *   wrong     -> a different sheet for the same skill, then the missed sheet again (a concept gap)
 *   everything-> marked every picture: no discrimination yet, same route as wrong
 *   scribble  -> marks all over: a pencil-control problem, not a concept problem, so go to a pre-writing sheet
 *   blank     -> nothing marked: ask the teacher to encourage and try the same sheet once more, then as wrong
 * ------------------------------------------------------------------------------------------- */
export type OutcomeKind = 'correct' | 'partial' | 'wrong' | 'everything' | 'scribble' | 'blank';
export const OUTCOMES: { kind: OutcomeKind; label: string; hint: string }[] = [
  { kind: 'correct', label: 'Did it right', hint: 'Marked every right picture and nothing else.' },
  { kind: 'partial', label: 'Part right', hint: 'Marked some right pictures, missed others, no wrong ones.' },
  { kind: 'wrong', label: 'Marked the wrong one', hint: 'Marked a picture that was not the answer.' },
  { kind: 'everything', label: 'Marked everything', hint: 'Circled or ticked every picture.' },
  { kind: 'scribble', label: 'Scribbled all over', hint: 'Marks fill the page: the pencil is not under control yet.' },
  { kind: 'blank', label: 'Left it blank', hint: 'Nothing marked at all.' },
];

export type AnswerKind = 'circle' | 'tick' | 'colour' | 'match' | 'trace' | 'draw' | 'count' | 'other';
export const ANSWER_KINDS: { kind: AnswerKind; label: string }[] = [
  { kind: 'circle', label: 'Circle the answer' }, { kind: 'tick', label: 'Tick or cross the answer' }, { kind: 'colour', label: 'Colour the answer' },
  { kind: 'match', label: 'Join with a line' }, { kind: 'trace', label: 'Trace a path or shape' }, { kind: 'draw', label: 'Draw or complete' },
  { kind: 'count', label: 'Count and mark or write' }, { kind: 'other', label: 'Other' },
];

/** A rectangle on the sheet, in fractions of its width and height (0 to 1). */
export interface AnswerZone { id: string; x: number; y: number; w: number; h: number; role: 'target' | 'distractor'; label?: string }
/** What a sheet asks for and where the answers are. Without zones the outcome is chosen by a person. */
export interface SheetDesign { kind: AnswerKind; expected: string; zones: AnswerZone[] }
/** One pencil stroke: points in fractions of the sheet. */
export type Stroke = [number, number][];

const MARGIN = 0.02;
const inZone = (z: AnswerZone, [x, y]: [number, number]) => x >= z.x - MARGIN && x <= z.x + z.w + MARGIN && y >= z.y - MARGIN && y <= z.y + z.h + MARGIN;

function zoneHit(z: AnswerZone, strokes: Stroke[], kind: AnswerKind): boolean {
  for (const stroke of strokes) {
    if (stroke.some(p => inZone(z, p))) return true;
    if (kind === 'circle' && stroke.length > 8) {
      // A loop drawn AROUND a picture never touches its middle: count it when the loop's box holds the picture's centre and is small.
      const xs = stroke.map(p => p[0]); const ys = stroke.map(p => p[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const cx = z.x + z.w / 2; const cy = z.y + z.h / 2;
      if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1 && (x1 - x0) * (y1 - y0) < 0.4) return true;
    }
  }
  return false;
}

/** Share of an 8x8 grid over the sheet that the child's marks touch: scribbling covers a lot of it. */
function coverage(strokes: Stroke[]): number {
  const cells = new Set<number>();
  for (const stroke of strokes) for (const [x, y] of stroke) cells.add(Math.min(7, Math.max(0, Math.floor(y * 8))) * 8 + Math.min(7, Math.max(0, Math.floor(x * 8))));
  return cells.size / 64;
}

export interface Classified { kind: OutcomeKind; reason: string }

/** Decides the outcome from what was drawn. Returns null when the sheet has no answer zones: then a person must choose. */
export function classify(design: SheetDesign | undefined, strokes: Stroke[]): Classified | null {
  const ink = strokes.filter(s => s.length > 1);
  if (ink.length === 0) return { kind: 'blank', reason: 'Nothing was marked.' };
  const zones = design?.zones ?? [];
  const targets = zones.filter(z => z.role === 'target');
  if (!design || targets.length === 0) return null;
  const distractors = zones.filter(z => z.role === 'distractor');
  const onSheet = coverage(ink);
  const hitT = targets.filter(z => zoneHit(z, ink, design.kind)).length;
  const hitD = distractors.filter(z => zoneHit(z, ink, design.kind)).length;
  if (onSheet >= 0.5 && ink.length >= 3) return { kind: 'scribble', reason: `Marks cover ${Math.round(onSheet * 100)}% of the page.` };
  if (distractors.length > 0 && hitT === targets.length && hitD === distractors.length) return { kind: 'everything', reason: 'Every picture was marked.' };
  if (hitD > 0) return { kind: 'wrong', reason: `Marked ${hitD} wrong picture${hitD > 1 ? 's' : ''}${hitT ? ` and ${hitT} of ${targets.length} right` : ''}.` };
  if (hitT === targets.length) return { kind: 'correct', reason: `Marked all ${targets.length} right picture${targets.length > 1 ? 's' : ''}, nothing else.` };
  if (hitT > 0) return { kind: 'partial', reason: `Marked ${hitT} of ${targets.length} right pictures.` };
  return { kind: 'wrong', reason: 'Marks are away from every answer.' };
}

const PREWRITING = /pre-?writing/i;

/** The easiest sheet of the pre-writing skill the child has not tried yet. */
export function prewritingSheet(model: LadderModel, exclude: ReadonlySet<string>): string | null {
  let best: string | null = null; let bestIndex = Infinity;
  for (const track of model.tracks) track.order.forEach((id, index) => {
    if (PREWRITING.test(model.sheets[id]?.skill ?? '') && !exclude.has(id) && index < bestIndex) { best = id; bestIndex = index; }
  });
  return best;
}

/** One finished sheet in the simulator, given what the child did. */
export function answerOutcome(model: LadderModel, state: SimState, outcome: OutcomeKind, skipRule: boolean): { state: SimState; message: string } {
  if (outcome === 'correct') return answer(model, { ...state, blanks: 0 }, true, skipRule);
  if (outcome === 'blank') {
    if ((state.blanks ?? 0) < 1) return { state: { ...state, blanks: 1, streak: 0 }, message: 'Left blank: same sheet again, with the teacher encouraging' };
    const r = answer(model, { ...state, blanks: 0 }, false, skipRule);
    return { state: r.state, message: `Blank twice, so treated as wrong. ${r.message}` };
  }
  if (outcome === 'scribble' && !PREWRITING.test(model.sheets[state.current]?.skill ?? '')) {
    const pre = prewritingSheet(model, new Set(state.tried));
    if (pre) {
      const origin = state.returnTo ?? state.current;
      return { state: { ...state, current: pre, returnTo: origin, streak: 0, blanks: 0, tried: [...state.tried, pre] }, message: 'Scribbled: a pre-writing sheet first, then back to this one' };
    }
  }
  const r = answer(model, { ...state, blanks: 0 }, false, skipRule);
  const label = outcome === 'partial' ? 'Part right' : outcome === 'everything' ? 'Marked everything' : outcome === 'scribble' ? 'Scribbled (no pre-writing sheet left)' : 'Marked the wrong one';
  const rest = r.message.replace(/^Wrong: /, '');
  return { state: r.state, message: `${label}. ${rest.charAt(0).toUpperCase()}${rest.slice(1)}` };
}

/** For one sheet: where each thing a child can do on it leads. */
export function outcomeRoutes(model: LadderModel, sheetId: string, skipRule: boolean): { kind: OutcomeKind; label: string; next: string | null; message: string }[] {
  return OUTCOMES.map(o => {
    const r = answerOutcome(model, startSim(sheetId), o.kind, skipRule);
    return { kind: o.kind, label: o.label, next: r.state.done ? null : r.state.current, message: r.message };
  });
}
