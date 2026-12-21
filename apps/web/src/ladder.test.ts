import assert from 'node:assert';
import { describe, it } from 'node:test';
import { MARKS, failWords, skillRuns, alternateFor, answer, answerMark, byFileName, markKind, markRoutes, type MarkKind, exportMap, placeOf, ruleFor, singleTrackSkills, startSim, type LadderModel } from './ladder';

const sheet = (id: string, skill: string) => ({ id, name: `${id}.jpg`, skill });
/** Track A: a1(SK1) a2(SK2) a3(SK3).  Track B: b1(SK1) b2(SK2) b3(SK4). */
const model: LadderModel = {
  tracks: [{ id: 'A', name: 'Dots', order: ['a1', 'a2', 'a3'] }, { id: 'B', name: 'Lines', order: ['b1', 'b2', 'b3'] }],
  sheets: Object.fromEntries([sheet('a1', 'SK1'), sheet('a2', 'SK2'), sheet('a3', 'SK3'), sheet('b1', 'SK1'), sheet('b2', 'SK2'), sheet('b3', 'SK4')].map(s => [s.id, s])),
};

describe('placeOf and alternateFor', () => {
  it('finds a sheet on its track', () => {
    assert.deepStrictEqual([placeOf(model, 'b2')?.track.id, placeOf(model, 'b2')?.index], ['B', 1]);
    assert.strictEqual(placeOf(model, 'zzz'), null);
  });
  it('picks the same skill on another track, never on the same track', () => {
    assert.strictEqual(alternateFor(model, 'a2'), 'b2');
    assert.strictEqual(alternateFor(model, 'a3'), null);
  });
  it('skips sheets already tried, and has no alternate for an untagged sheet', () => {
    assert.strictEqual(alternateFor(model, 'a1', new Set(['b1'])), null);
    const untagged: LadderModel = { ...model, sheets: { ...model.sheets, a1: sheet('a1', '') } };
    assert.strictEqual(alternateFor(untagged, 'a1'), null);
  });
  it('chooses the nearest by position when several tracks offer the skill', () => {
    const m: LadderModel = {
      tracks: [{ id: 'A', name: 'A', order: ['a1', 'a2', 'a3'] }, { id: 'B', name: 'B', order: ['b1', 'b2', 'b3'] }],
      sheets: Object.fromEntries([sheet('a1', 'S'), sheet('a2', 'x'), sheet('a3', 'S'), sheet('b1', 'S'), sheet('b2', 'y'), sheet('b3', 'S')].map(s => [s.id, s])),
    };
    assert.strictEqual(alternateFor(m, 'a1'), 'b1');
    assert.strictEqual(alternateFor(m, 'a3'), 'b3');
  });
});

describe('ruleFor', () => {
  it('right goes next; wrong goes to the alternate', () => {
    assert.deepStrictEqual(ruleFor(model, 'a2'), { pass: 'a3', fail: 'b2', failKind: 'alternate' });
  });
  it('with no alternate, wrong steps back; on the first sheet, asks for the teacher', () => {
    assert.deepStrictEqual(ruleFor(model, 'a3'), { pass: null, fail: 'a2', failKind: 'step back' });
    const alone: LadderModel = { tracks: [{ id: 'A', name: 'A', order: ['a1'] }], sheets: { a1: sheet('a1', 'SK1') } };
    assert.deepStrictEqual(ruleFor(alone, 'a1'), { pass: null, fail: null, failKind: 'teacher' });
  });
});

describe('singleTrackSkills', () => {
  it('lists skills with no second track', () => assert.deepStrictEqual(singleTrackSkills(model), ['SK3', 'SK4']));
});

describe('the try-it simulator', () => {
  it('right, right skips one sheet when the skip rule is on', () => {
    let s = startSim('a1');
    s = answer(model, s, true, true).state;
    assert.strictEqual(s.current, 'a2');
    s = answer(model, s, true, true).state;
    assert.strictEqual(s.current, 'a3', 'two ahead would pass the end of the track, so it moves one step');
  });
  it('skips ahead when there is room', () => {
    const long: LadderModel = { tracks: [{ id: 'A', name: 'A', order: ['a1', 'a2', 'a3', 'a4'] }], sheets: Object.fromEntries(['a1', 'a2', 'a3', 'a4'].map(i => [i, sheet(i, 'S')])) };
    let s = startSim('a1');
    s = answer(long, s, true, true).state;
    s = answer(long, s, true, true).state;
    assert.strictEqual(s.current, 'a4');
    const off = answer(long, answer(long, startSim('a1'), true, false).state, true, false).state;
    assert.strictEqual(off.current, 'a3', 'with the rule off every right answer is one step');
  });
  it('wrong goes to the alternate; right there returns to retry the missed sheet', () => {
    let s = startSim('a2');
    s = answer(model, s, false, true).state;
    assert.deepStrictEqual([s.current, s.returnTo], ['b2', 'a2']);
    s = answer(model, s, true, true).state;
    assert.deepStrictEqual([s.current, s.returnTo], ['a2', null]);
  });
  it('wrong again after the alternate steps back instead of looping', () => {
    let s = startSim('a2');
    s = answer(model, s, false, true).state;
    s = answer(model, s, false, true).state;
    assert.strictEqual(s.current, 'a1');
    assert.strictEqual(s.returnTo, null);
  });
  it('finishes the track, and asks for the teacher at the very start', () => {
    assert.strictEqual(answer(model, startSim('a3'), true, true).state.done, 'Track complete.');
    const alone: LadderModel = { tracks: [{ id: 'A', name: 'A', order: ['a1'] }], sheets: { a1: sheet('a1', '') } };
    assert.match(answer(alone, startSim('a1'), false, true).state.done ?? '', /Teacher help/);
  });
  it('does nothing once finished', () => {
    const done = answer(model, startSim('a3'), true, true).state;
    assert.strictEqual(answer(model, done, false, true).state, done);
  });
});

describe('exportMap and byFileName', () => {
  it('names sheets by file and says what happens next', () => {
    const out = exportMap(model, true);
    assert.deepStrictEqual(out.tracks[0].sheets[1], { position: 2, file: 'a2.jpg', skill: 'SK2', ifRight: 'a3.jpg (Dots #3)', ifWrong: 'b2.jpg (Lines #2)', ifWrongKind: 'alternate' });
  });
  it('sorts numbers in file names as numbers', () => {
    assert.deepStrictEqual(['w10.jpg', 'w2.jpg', 'w1.jpg'].sort(byFileName), ['w1.jpg', 'w2.jpg', 'w10.jpg']);
  });
});

describe('untagged sheets matched by position', () => {
  const m = (byPosition: boolean): LadderModel => ({
    byPosition,
    tracks: [{ id: 'A', name: 'A', order: ['a1', 'a2', 'a3'] }, { id: 'B', name: 'B', order: ['b1', 'b2', 'b3'] }],
    sheets: Object.fromEntries([sheet('a1', ''), sheet('a2', ''), sheet('a3', 'S'), sheet('b1', ''), sheet('b2', ''), sheet('b3', 'S')].map(s => [s.id, s])),
  });
  it('is off by default: no alternate without a skill', () => {
    assert.strictEqual(alternateFor(m(false), 'a2'), null);
    assert.strictEqual(ruleFor(m(false), 'a2').failKind, 'step back');
  });
  it('when on, picks the untagged sheet at the nearest position on another track', () => {
    assert.strictEqual(alternateFor(m(true), 'a2'), 'b2');
    assert.deepStrictEqual(ruleFor(m(true), 'a2'), { pass: 'a3', fail: 'b2', failKind: 'position match' });
  });
  it('never mixes tagged and untagged sheets', () => {
    assert.strictEqual(alternateFor(m(true), 'a3'), 'b3');
    assert.notStrictEqual(alternateFor(m(true), 'a1'), 'b3');
  });
});


const line = (x0: number, y0: number, x1: number, y1: number): [number, number][] => Array.from({ length: 12 }, (_, i): [number, number] => [x0 + (x1 - x0) * i / 11, y0 + (y1 - y0) * i / 11]);
const circle = (cx: number, cy: number, r = 0.08): [number, number][] => Array.from({ length: 30 }, (_, i): [number, number] => [cx + r * Math.cos(i / 4.6), cy + (r / 1.333) * Math.sin(i / 4.6)]);
const zig = (): [number, number][] => Array.from({ length: 14 }, (_, i): [number, number] => [0.1 + i * 0.05, 0.3 + (i % 2 ? 0.04 : -0.04)]);
const dab = (x: number, y: number): [number, number][] => [[x, y], [x + 0.005, y]];

describe('markKind: what the child made', () => {
  it('names nothing, dots, lines, loops, crosses, zigzags', () => {
    assert.strictEqual(markKind([])?.kind, 'nothing');
    assert.strictEqual(markKind([dab(0.2, 0.2), dab(0.5, 0.4)])?.kind, 'dots');
    assert.strictEqual(markKind([line(0.2, 0.1, 0.2, 0.6), line(0.4, 0.1, 0.4, 0.6)])?.kind, 'vertical');
    assert.strictEqual(markKind([line(0.1, 0.2, 0.7, 0.2)])?.kind, 'horizontal');
    assert.strictEqual(markKind([line(0.1, 0.1, 0.5, 0.5)])?.kind, 'slanted');
    assert.strictEqual(markKind([circle(0.5, 0.4)])?.kind, 'loop');
    assert.strictEqual(markKind([line(0.5, 0.2, 0.5, 0.6), line(0.3, 0.4, 0.7, 0.4)])?.kind, 'cross');
    assert.strictEqual(markKind([zig()])?.kind, 'zigzag');
  });
  it('a closed path with corners is a shape', () => {
    const square: [number, number][] = [...line(0.2, 0.2, 0.5, 0.2), ...line(0.5, 0.2, 0.5, 0.5), ...line(0.5, 0.5, 0.2, 0.5), ...line(0.2, 0.5, 0.2, 0.2)];
    assert.strictEqual(markKind([square])?.kind, 'shape');
  });
  it('marks all over the page are a scribble', () => {
    const rows = [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95].map(y => Array.from({ length: 10 }, (_, i): [number, number] => [i / 9, y]));
    assert.strictEqual(markKind(rows)?.kind, 'scribble');
  });
  it('says "cannot tell" for a mix, so a person chooses', () => {
    assert.strictEqual(markKind([circle(0.3, 0.3), line(0.5, 0.1, 0.5, 0.6), dab(0.8, 0.8), zig()]), null);
  });
});

describe('answerMark: the next sheet from what the child made', () => {
  const inv = (id: string, invites: MarkKind) => ({ ...sheet(id, 'pre-writing control'), design: { invites, note: '' } });
  const m: LadderModel = {
    tracks: [{ id: 'S', name: 'Scribble', order: ['s1'] }, { id: 'D', name: 'Dots', order: ['d1'] }, { id: 'L', name: 'Lines', order: ['l1', 'l2'] }, { id: 'C', name: 'Circles', order: ['c1'] }],
    sheets: Object.fromEntries([inv('s1', 'scribble'), inv('d1', 'dots'), inv('l1', 'vertical'), inv('l2', 'horizontal'), inv('c1', 'loop')].map(s => [s.id, s])),
  };
  it('the invited mark, or a harder one, or their own picture, goes on', () => {
    assert.strictEqual(answerMark(m, startSim('l1'), 'vertical', false).state.current, 'l2');
    assert.strictEqual(answerMark(m, startSim('l1'), 'loop', false).state.current, 'l2');
    assert.strictEqual(answerMark(m, startSim('l1'), 'own', false).state.current, 'l2');
    assert.strictEqual(answerMark(m, startSim('s1'), 'dots', false).state.done, 'Track complete.');
  });
  it('a simpler mark goes to the sheet that invites exactly that, then back', () => {
    const s = answerMark(m, startSim('c1'), 'dots', false).state;
    assert.deepStrictEqual([s.current, s.returnTo], ['d1', 'c1']);
    assert.strictEqual(answerMark(m, s, 'dots', false).state.current, 'c1', 'having shown dots there, back to the circle sheet');
  });
  it('with no sheet for what they made, steps back; the first sheet asks for the teacher', () => {
    const alone: LadderModel = { tracks: [{ id: 'S', name: 'Scribble', order: ['s1'] }], sheets: { s1: inv('s1', 'loop') } };
    assert.match(answerMark(alone, startSim('s1'), 'nothing', false).message, /same sheet again/);
    assert.match(answerMark(alone, answerMark(alone, startSim('s1'), 'nothing', false).state, 'nothing', false).state.done ?? '', /Teacher help/);
    assert.match(answerMark(alone, startSim('s1'), 'dots', false).state.done ?? '', /Teacher help/, 'simpler than invited, no sheet for it, nothing easier');
  });
  it('nothing once repeats the sheet, twice steps back', () => {
    const once = answerMark(m, startSim('l2'), 'nothing', false).state;
    assert.strictEqual(once.current, 'l2');
    const twice = answerMark(m, once, 'nothing', false);
    assert.notStrictEqual(twice.state.current, 'l2');
    assert.match(twice.message, /nothing twice/);
  });
  it('lists where every kind of mark leads', () => {
    const routes = markRoutes(m, 'c1', false);
    assert.strictEqual(routes.length, MARKS.length);
    assert.strictEqual(routes.find(r => r.kind === 'dots')?.next, 'd1');
    assert.strictEqual(routes.find(r => r.kind === 'nothing')?.next, 'c1');
  });
});

describe('skillRuns and failWords', () => {
  it('groups neighbouring sheets of one skill into bands', () => {
    const sheets = { a: { skill: 'x' }, b: { skill: 'x' }, c: { skill: 'y' }, d: { skill: 'x' } };
    assert.deepStrictEqual(skillRuns(['a', 'b', 'c', 'd'], sheets), [{ from: 0, to: 1, skill: 'x' }, { from: 2, to: 2, skill: 'y' }, { from: 3, to: 3, skill: 'x' }]);
    assert.deepStrictEqual(skillRuns([], sheets), []);
  });
  it('explains every kind of fallback in words', () => {
    for (const k of ['alternate', 'position match', 'step back', 'teacher'] as const) assert.ok(failWords(k).length > 20);
  });
});
