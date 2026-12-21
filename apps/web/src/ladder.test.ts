import assert from 'node:assert';
import { describe, it } from 'node:test';
import { alternateFor, answer, answerOutcome, byFileName, classify, type SheetDesign, exportMap, placeOf, ruleFor, singleTrackSkills, startSim, type LadderModel } from './ladder';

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


const zone = (id: string, x: number, y: number, role: 'target' | 'distractor') => ({ id, x, y, w: 0.2, h: 0.2, role });
const design: SheetDesign = { kind: 'circle', expected: 'Circle the ball', zones: [zone('t', 0.1, 0.1, 'target'), zone('d1', 0.6, 0.1, 'distractor'), zone('d2', 0.1, 0.6, 'distractor')] };
const dab = (x: number, y: number): [number, number][] => [[x, y], [x + 0.02, y + 0.02], [x + 0.03, y]];

describe('classify: what the child drew', () => {
  it('needs zones, otherwise a person chooses (but blank is still blank)', () => {
    assert.strictEqual(classify(undefined, [dab(0.2, 0.2)]), null);
    assert.strictEqual(classify({ kind: 'circle', expected: '', zones: [] }, [dab(0.2, 0.2)]), null);
    assert.strictEqual(classify(undefined, [])?.kind, 'blank');
  });
  it('correct, wrong, part right, blank, marked everything', () => {
    assert.strictEqual(classify(design, [dab(0.15, 0.15)])?.kind, 'correct');
    assert.strictEqual(classify(design, [dab(0.65, 0.15)])?.kind, 'wrong');
    assert.strictEqual(classify(design, [dab(0.15, 0.15), dab(0.65, 0.15)])?.kind, 'wrong');
    assert.strictEqual(classify(design, [])?.kind, 'blank');
    assert.strictEqual(classify(design, [dab(0.15, 0.15), dab(0.65, 0.15), dab(0.15, 0.65)])?.kind, 'everything');
    const two: SheetDesign = { ...design, zones: [zone('t1', 0.1, 0.1, 'target'), zone('t2', 0.5, 0.1, 'target'), zone('d', 0.1, 0.7, 'distractor')] };
    assert.strictEqual(classify(two, [dab(0.15, 0.15)])?.kind, 'partial');
    assert.strictEqual(classify(two, [dab(0.15, 0.15), dab(0.55, 0.15)])?.kind, 'correct');
  });
  it('a loop drawn around a picture counts for circle sheets, a stray mark away from everything is wrong', () => {
    const loop: [number, number][] = Array.from({ length: 20 }, (_, i) => [0.2 + 0.22 * Math.cos(i / 3.1), 0.2 + 0.22 * Math.sin(i / 3.1)]);
    assert.strictEqual(classify({ ...design, zones: [zone('t', 0.14, 0.14, 'target'), zone('d', 0.7, 0.7, 'distractor')] }, [loop])?.kind, 'correct');
    assert.strictEqual(classify(design, [dab(0.45, 0.45)])?.kind, 'wrong');
  });
  it('marks all over the page are a scribble, not a wrong answer', () => {
    const lines: [number, number][][] = [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95].map(y => Array.from({ length: 10 }, (_, i): [number, number] => [i / 9, y]));
    assert.strictEqual(classify(design, lines)?.kind, 'scribble');
  });
});

describe('answerOutcome: the next sheet from what the child did', () => {
  const m: LadderModel = {
    tracks: [{ id: 'A', name: 'Objects', order: ['a1', 'a2', 'a3'] }, { id: 'B', name: 'Objects 2', order: ['b1', 'b2'] }, { id: 'P', name: 'Pencil', order: ['p1', 'p2'] }],
    sheets: Object.fromEntries([sheet('a1', 'identify'), sheet('a2', 'identify'), sheet('a3', 'identify'), sheet('b1', 'identify'), sheet('b2', 'identify'), sheet('p1', 'pre-writing control'), sheet('p2', 'pre-writing control')].map(s => [s.id, s])),
  };
  it('correct goes on; part right and wrong go to another sheet of the skill', () => {
    assert.strictEqual(answerOutcome(m, startSim('a2'), 'correct', false).state.current, 'a3');
    const wrong = answerOutcome(m, startSim('a2'), 'partial', false);
    assert.strictEqual(wrong.state.current, 'b1');
    assert.strictEqual(wrong.state.returnTo, 'a2');
    assert.strictEqual(answerOutcome(m, startSim('a2'), 'everything', false).state.current, 'b1');
  });
  it('a scribble goes to the easiest pre-writing sheet, then comes back to the sheet missed', () => {
    const s = answerOutcome(m, startSim('a2'), 'scribble', false).state;
    assert.deepStrictEqual([s.current, s.returnTo], ['p1', 'a2']);
    assert.strictEqual(answerOutcome(m, s, 'correct', false).state.current, 'a2');
  });
  it('scribbling on a pre-writing sheet is just wrong, and with none left it is treated as wrong', () => {
    assert.strictEqual(answerOutcome(m, startSim('p2'), 'scribble', false).state.returnTo, null);
    const noPre: LadderModel = { ...m, sheets: { ...m.sheets, p1: sheet('p1', 'x'), p2: sheet('p2', 'x') } };
    assert.strictEqual(answerOutcome(noPre, startSim('a2'), 'scribble', false).state.current, 'b1');
  });
  it('blank once repeats the sheet, blank twice counts as wrong', () => {
    const once = answerOutcome(m, startSim('a2'), 'blank', false).state;
    assert.strictEqual(once.current, 'a2');
    assert.strictEqual(answerOutcome(m, once, 'blank', false).state.current, 'b1');
  });
});
