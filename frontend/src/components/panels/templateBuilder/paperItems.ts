// What the diagnostic paper editor holds, and the changes it makes to the
// question list. Questions are drawn, signed and printed by the backend
// (backend/src/services/diagnosticPaper.ts); the browser only arranges them.

export interface PaperItem {
  id: string;
  source: 'layout' | 'bank';
  levelNumber: number;
  levelName: string;
  questionKey: string;
  signature: string;
  /** Sent back to the server exactly as it came. */
  content: Record<string, any>;
}

export interface PaperDraft { id?: string; name: string; items: PaperItem[] }
export interface PaperSummary { id: string; name: string; questionCount: number; levelNumbers: number[]; updatedAt: string }
export interface Shortfall { levelNumber: number; levelName: string; requested: number; added: number }

export const MAX_PAPER_QUESTIONS = 40;

export const questionText = (item: PaperItem): string =>
  String((item.source === 'layout' ? item.content.plainText : item.content.question) ?? '');

/** Move the item at `from` so that it ends up at `to`. Positions outside the list leave it unchanged. */
export function moveItem(items: PaperItem[], from: number, to: number): PaperItem[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export const removeItem = (items: PaperItem[], id: string): PaperItem[] => items.filter(i => i.id !== id);

export const replaceItem = (items: PaperItem[], id: string, replacement: PaperItem): PaperItem[] =>
  items.map(i => (i.id === id ? replacement : i));

/** What to tell the author about levels that could not give every question asked for. */
export function shortfallMessages(shortfalls: Shortfall[]): string[] {
  const none = shortfalls.filter(s => s.added === 0).map(s => s.levelNumber);
  return [
    ...(none.length ? [`Nothing more to print from level${none.length > 1 ? 's' : ''} ${levelRanges(none)}. Approve a template in Question templates, or add approved questions to the question bank.`] : []),
    ...shortfalls.filter(s => s.added > 0).map(s => `Level ${s.levelNumber} (${s.levelName}) gave ${s.added} of ${s.requested} questions.`),
  ];
}

/** "19-21, 25" */
export function levelRanges(levels: number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < levels.length; i++) {
    const start = levels[i];
    while (levels[i + 1] === levels[i] + 1) i++;
    parts.push(start === levels[i] ? `${start}` : `${start}-${levels[i]}`);
  }
  return parts.join(', ');
}
