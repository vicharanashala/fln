/**
 * The rules of the worksheet ladder builder. Pure functions: the screen only draws what these decide.
 *
 *  - Right: the next sheet on the same track. With the skip rule on, two right answers in a row skip one sheet.
 *  - Wrong: the nearest sheet on ANOTHER track that has the same skill; after it the child retries the sheet they missed.
 *  - No such sheet: step back one sheet on the same track. At the first sheet: teacher help.
 */
export interface LadderSheetInfo { id: string; name: string; skill: string }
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

export interface SimState { current: string; returnTo: string | null; streak: number; tried: string[]; done: string | null }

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
