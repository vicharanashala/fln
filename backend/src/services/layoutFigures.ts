/**
 * Drawings a question needs that the picture library cannot give, because they
 * change with the numbers: a clock at 3:30, a bar graph, 3 parts of 8 shaded.
 *
 * A figure is a size and a list of simple marks, in points with y going down.
 * The PDF and the on-screen preview both draw the same marks, so they cannot
 * disagree.
 */

export const FIGURE_KINDS = ['clock', 'fraction', 'tally', 'blocks', 'sum', 'calendar', 'bars', 'grid', 'rectangle', 'angle'] as const;
export type FigureKind = (typeof FIGURE_KINDS)[number];

export type FigureMark =
  | { k: 'line'; x1: number; y1: number; x2: number; y2: number; w: number }
  | { k: 'rect'; x: number; y: number; width: number; height: number; fill: boolean }
  | { k: 'circle'; x: number; y: number; r: number; fill: 'none' | 'ink' }
  /** A closed area, shaded. */
  | { k: 'area'; d: string }
  /** `y` is the baseline. `x` is the middle of the text. */
  | { k: 'text'; x: number; y: number; text: string; size: number; bold: boolean };

export interface Figure { width: number; height: number; marks: FigureMark[] }

export class FigureError extends Error {}

const BODY = 18;
const round = (n: number) => Math.round(n * 100) / 100;

/** What each kind needs, shown to an author who gets it wrong. */
export const FIGURE_HELP: Record<FigureKind, string> = {
  clock: 'hour, minute: 3, 30',
  fraction: 'shaded parts, all parts, bar or circle: 3, 8, bar',
  tally: 'how many: 7',
  blocks: 'hundreds, tens, ones: 1, 4, 6',
  sum: 'first number, + or - or x, second number: 47, +, 38',
  calendar: 'first day (0 is Monday, 6 is Sunday), days in the month: 2, 30',
  bars: 'name and number pairs: Cats, 4, Dogs, 6',
  grid: 'rows of squares, 1 for a square and 0 for a gap: 0100, 1111, 0100',
  rectangle: 'length, width, unit: 6, 4, cm',
  angle: 'degrees: 90',
};

export function buildFigure(kind: FigureKind, values: string[]): Figure {
  const fail = (): never => { throw new FigureError(`A ${kind} figure needs ${FIGURE_HELP[kind]}`); };
  const whole = (i: number, min: number, max: number): number => {
    const n = Number(values[i]);
    return values[i]?.trim() && Number.isInteger(n) && n >= min && n <= max ? n : fail();
  };
  const marks: FigureMark[] = [];
  const line = (x1: number, y1: number, x2: number, y2: number, w = 1.2) => marks.push({ k: 'line', x1: round(x1), y1: round(y1), x2: round(x2), y2: round(y2), w });
  const rect = (x: number, y: number, width: number, height: number, fill = false) => marks.push({ k: 'rect', x: round(x), y: round(y), width: round(width), height: round(height), fill });
  const text = (x: number, y: number, t: string | number, bold = false, size = BODY) => marks.push({ k: 'text', x: round(x), y: round(y), text: String(t), size, bold });
  const done = (width: number, height: number): Figure => ({ width: round(width), height: round(height), marks });

  switch (kind) {
    case 'clock': {
      const hour = whole(0, 1, 12);
      const minute = whole(1, 0, 59);
      const r = 68;
      const c = r + 2;
      const at = (turn: number, length: number) => [c + length * Math.sin(turn * 2 * Math.PI), c - length * Math.cos(turn * 2 * Math.PI)] as const;
      marks.push({ k: 'circle', x: c, y: c, r, fill: 'none' });
      for (let i = 1; i <= 60; i++) {
        const [x1, y1] = at(i / 60, r);
        const [x2, y2] = at(i / 60, i % 5 === 0 ? r - 7 : r - 3);
        line(x1, y1, x2, y2, i % 5 === 0 ? 1.4 : 0.6);
      }
      for (let i = 1; i <= 12; i++) {
        const [x, y] = at(i / 12, r - 18);
        text(x, y + 5.5, i, false, 16);
      }
      const [hx, hy] = at((hour % 12) / 12 + minute / 720, 23);
      const [mx, my] = at(minute / 60, 37);
      line(c, c, hx, hy, 4);
      line(c, c, mx, my, 2);
      marks.push({ k: 'circle', x: c, y: c, r: 3, fill: 'ink' });
      return done(2 * c, 2 * c);
    }
    case 'fraction': {
      const parts = whole(1, 1, 12);
      const shaded = whole(0, 0, parts);
      if (values[2]?.trim() === 'circle') {
        const r = 46;
        const c = r + 1;
        const at = (i: number) => [round(c + r * Math.sin((i / parts) * 2 * Math.PI)), round(c - r * Math.cos((i / parts) * 2 * Math.PI))];
        for (let i = 0; i < shaded; i++) {
          const [x1, y1] = at(i);
          // Through the middle of the arc, so that one whole part is still a full circle.
          const [xm, ym] = at(i + 0.5);
          const [x2, y2] = at(i + 1);
          marks.push({ k: 'area', d: `M ${c} ${c} L ${x1} ${y1} A ${r} ${r} 0 0 1 ${xm} ${ym} A ${r} ${r} 0 0 1 ${x2} ${y2} Z` });
        }
        if (parts > 1) for (let i = 0; i < parts; i++) line(c, c, at(i)[0], at(i)[1]);
        marks.push({ k: 'circle', x: c, y: c, r, fill: 'none' });
        return done(2 * c, 2 * c);
      }
      const w = Math.min(60, 264 / parts);
      for (let i = 0; i < parts; i++) rect(1 + i * w, 1, w, 46, i < shaded);
      return done(parts * w + 2, 48);
    }
    case 'tally': {
      const n = whole(0, 1, 30);
      for (let i = 0; i < n; i++) {
        const x = 4 + Math.floor(i / 5) * 56;
        const at = i % 5;
        if (at < 4) line(x + 6 + at * 9, 2, x + 6 + at * 9, 34, 2);
        else line(x, 30, x + 39, 6, 2);
      }
      return done(Math.ceil(n / 5) * 56, 36);
    }
    case 'blocks': {
      const [h, t, o] = [whole(0, 0, 3), whole(1, 0, 10), whole(2, 0, 19)];
      if (h + t + o === 0) fail();
      const u = 8;
      let x = 1;
      const square = (cols: number) => {
        rect(x, 1, cols * u, 10 * u);
        for (let i = 1; i < 10; i++) line(x, 1 + i * u, x + cols * u, 1 + i * u, 0.6);
        for (let i = 1; i < cols; i++) line(x + i * u, 1, x + i * u, 1 + 10 * u, 0.6);
        x += cols * u + 7;
      };
      for (let i = 0; i < h; i++) square(10);
      for (let i = 0; i < t; i++) square(1);
      for (let i = 0; i < o; i++) rect(x + Math.floor(i / 5) * 18, 1 + (i % 5) * 19, 12, 12);
      x += Math.ceil(o / 5) * 18;
      return done(x, 10 * u + 2);
    }
    case 'sum': {
      const [a, op, b] = [values[0]?.trim() ?? '', values[1]?.trim() ?? '', values[2]?.trim() ?? ''];
      if (!/^\d{1,6}$/.test(a) || !/^\d{1,6}$/.test(b) || !['+', '-', 'x'].includes(op)) fail();
      const step = 22;
      const cols = Math.max(a.length, b.length) + 1;
      const digits = (n: string, y: number) => [...n].forEach((d, i) => text((cols - n.length + i + 0.5) * step, y, d, false, 22));
      digits(a, 20);
      digits(b, 48);
      text(step / 2, 48, op === 'x' ? '×' : op === '-' ? '–' : '+', false, 22);
      line(0, 57, cols * step, 57, 1.6);
      // The space under the line is for working; the answer goes in the answer box.
      return done(cols * step, 90);
    }
    case 'calendar': {
      const first = whole(0, 0, 6);
      const days = whole(1, 28, 31);
      const [w, h] = [46, 25];
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach((d, i) => text((i + 0.5) * w, 18, d, true, 16));
      const rows = Math.ceil((first + days) / 7);
      for (let r = 0; r <= rows; r++) line(0, h * (r + 1), 7 * w, h * (r + 1), 0.8);
      for (let c = 0; c <= 7; c++) line(c * w, h, c * w, h * (rows + 1), 0.8);
      for (let d = 1; d <= days; d++) {
        const at = first + d - 1;
        text(((at % 7) + 0.5) * w, h * (Math.floor(at / 7) + 2) - 6, d);
      }
      return done(7 * w, h * (rows + 1) + 1);
    }
    case 'bars': {
      if (values.length < 4 || values.length % 2) fail();
      const bars = Array.from({ length: values.length / 2 }, (_, i) => ({ name: values[i * 2].trim(), n: whole(i * 2 + 1, 0, 10) }));
      const [left, w, unit] = [30, Math.min(95, 390 / bars.length), 14];
      const base = 10 * unit + 10;
      for (let n = 0; n <= 10; n++) {
        line(left, base - n * unit, left + bars.length * w, base - n * unit, n === 0 ? 1.6 : 0.4);
        if (n % 2 === 0) text(left - 14, base - n * unit + 6, n, false, 16);
      }
      line(left, 10, left, base, 1.6);
      bars.forEach((b, i) => {
        if (b.n > 0) rect(left + (i + 0.22) * w, base - b.n * unit, w * 0.56, b.n * unit, true);
        text(left + (i + 0.5) * w, base + 20, b.name);
      });
      return done(left + bars.length * w + 2, base + 26);
    }
    case 'grid': {
      const rows = values.map(v => v.trim());
      if (rows.length > 8 || rows.some(r => !/^[01]{1,12}$/.test(r))) fail();
      const u = 24;
      rows.forEach((r, y) => [...r].forEach((c, x) => { if (c === '1') rect(1 + x * u, 1 + y * u, u, u); }));
      return done(Math.max(...rows.map(r => r.length)) * u + 2, rows.length * u + 2);
    }
    case 'rectangle': {
      const a = whole(0, 1, 999);
      const b = whole(1, 1, 999);
      const unit = values[2]?.trim() || 'cm';
      const scale = Math.min(170 / a, 80 / b);
      const [w, h] = [Math.max(46, a * scale), Math.max(30, b * scale)];
      rect(1, 1, w, h);
      text(1 + w / 2, h + 20, `${a} ${unit}`);
      text(w + 36, 1 + h / 2 + 6, `${b} ${unit}`);
      return done(w + 72, h + 26);
    }
    case 'angle': {
      const deg = whole(0, 10, 180);
      const rad = (deg * Math.PI) / 180;
      const r = 90;
      const cx = 1 + Math.max(0, -Math.cos(rad) * r);
      const cy = 4 + Math.max(10, Math.sin(rad) * r);
      const to = (length: number, a: number) => [round(cx + length * Math.cos(a)), round(cy - length * Math.sin(a))];
      const [ex, ey] = to(r, rad);
      line(cx, cy, cx + r, cy, 2);
      line(cx, cy, ex, ey, 2);
      // A short arc marks which opening is meant.
      for (let i = 0; i < 8; i++) {
        const [x1, y1] = to(20, (rad * i) / 8);
        const [x2, y2] = to(20, (rad * (i + 1)) / 8);
        line(x1, y1, x2, y2, 1);
      }
      return done(cx + r + 2, cy + 4);
    }
  }
}

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** A whole number up to 99,999 in words: 347 is "three hundred forty-seven". */
export function numberInWords(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 99999) throw new FigureError('Only whole numbers from 0 to 99999 can be written in words');
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
  const [size, name] = n < 1000 ? [100, 'hundred'] : [1000, 'thousand'];
  const rest = n % size;
  return `${numberInWords(Math.floor(n / size))} ${name}${rest ? ` ${numberInWords(rest)}` : ''}`;
}
