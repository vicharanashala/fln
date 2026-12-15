// Shapes the Template Builder edits. They mirror backend/src/types/layoutTemplate.ts;
// the backend validates and resolves them, the browser only edits the JSON.

export type VariableKind = 'int' | 'calc' | 'pick' | 'svg';
export type LayoutVariable =
  | { name: string; kind: 'int'; min: number; max: number; exclude?: number[] }
  | { name: string; kind: 'calc'; expr: string }
  | { name: string; kind: 'pick'; values: string[] }
  /**
   * themeIds: chosen picture categories (`fruits`); older templates may also hold an old theme id
   * (`vehicles`) or one drawing (`fruits/apple`). excludedDrawingIds: drawings unticked for this
   * variable only.
   */
  | { name: string; kind: 'svg'; themeIds: string[]; excludedDrawingIds?: string[] };

export type BlockType =
  | 'text' | 'number' | 'picture' | 'answerBox' | 'mcq' | 'trueFalse' | 'match' | 'fillBlank' | 'arrange' | 'spacer' | 'divider'
  | 'pictureChoice' | 'figure';

export interface LayoutBlock { id: string; type: BlockType; span: number; props: Record<string, any> }
export interface LayoutRow { id: string; blocks: LayoutBlock[] }

export interface LayoutTemplate {
  id?: string;
  name: string;
  conceptId: string;
  levelNumber?: number;
  levelName?: string;
  questionFamily: string;
  answerFormat: string;
  variables: LayoutVariable[];
  constraints: string[];
  rows: LayoutRow[];
  status: 'draft' | 'approved';
  updatedAt?: string;
  updatedByEmail?: string;
}

export type ResolvedBlock = { type: BlockType; span: number } & Record<string, any>;
export interface ResolvedLayout {
  rows: { blocks: ResolvedBlock[] }[];
  answers: string[];
  values: Record<string, string | number>;
  plainText: string;
  answerType: string;
  /** Different questions this layout can make, counted up to questionsNeeded. */
  distinctQuestions?: number;
  questionsNeeded?: number;
}

export interface Catalog {
  levels: { levelNumber: number; levelName: string; conceptId: string; stage: number; strand: string }[];
  questionFamilies: string[];
  answerFormats: string[];
  pictureCatalog: PictureCatalog;
  /** Ready-made layouts for each level. */
  examples: Omit<LayoutTemplate, 'status'>[];
  /** What each figure is drawn from, e.g. clock: "hour, minute: 3, 30". */
  figures: { id: string; needs: string }[];
  /** Levels that have a task for the teacher. */
  oralLevels: number[];
}

export interface PictureCatalog {
  categories: { id: string; label: string; sampleDrawingId: string | null; drawings: { id: string; label: string }[] }[];
  /** Old theme ids that may still be stored: shown as the drawings they stand for, never offered. */
  aliases: { id: string; label: string; drawingIds: string[] }[];
}

/** Where the browser loads a library drawing from (served read-only by the backend). */
export const drawingUrl = (drawingId: string) => `/api/svg-library/${drawingId}.svg`;

export const MAX_BLOCKS_PER_ROW = 6;

/** Palette entries, grouped the way an author thinks about a question. */
export const PALETTE: { group: string; items: { type: BlockType; label: string; hint: string }[] }[] = [
  {
    group: 'Show the child',
    items: [
      { type: 'text', label: 'Text', hint: 'Instruction or question, with {{placeholders}}' },
      { type: 'number', label: 'Number', hint: 'A big number, boxed or plain' },
      { type: 'picture', label: 'Pictures', hint: 'A picture repeated N times' },
      { type: 'figure', label: 'Figure', hint: 'A clock, graph, tally, fraction, sum or grid' },
    ],
  },
  {
    group: 'Child answers',
    items: [
      { type: 'answerBox', label: 'Answer box', hint: 'Empty boxes to write in' },
      { type: 'mcq', label: 'Multiple choice', hint: 'A–D options, wrong answers can be automatic' },
      { type: 'pictureChoice', label: 'Tick a picture', hint: 'For children who cannot read yet' },
      { type: 'trueFalse', label: 'True / False', hint: 'A statement to mark' },
      { type: 'fillBlank', label: 'Fill in the blanks', hint: 'Use __ for each blank' },
      { type: 'match', label: 'Match the following', hint: 'Pairs, right side shuffled' },
      { type: 'arrange', label: 'Arrange in order', hint: 'Smallest to biggest or reverse' },
    ],
  },
  {
    group: 'Spacing',
    items: [
      { type: 'spacer', label: 'Space', hint: 'Empty space' },
      { type: 'divider', label: 'Line', hint: 'A horizontal line' },
    ],
  },
];

export const BLOCK_LABEL: Record<BlockType, string> = Object.fromEntries(
  PALETTE.flatMap(g => g.items.map(i => [i.type, i.label])),
) as Record<BlockType, string>;

export const ANSWER_BLOCKS: BlockType[] = ['answerBox', 'mcq', 'pictureChoice', 'trueFalse', 'match', 'fillBlank', 'arrange'];

let counter = 0;
export function newId(prefix: string): string {
  counter++;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}`;
}

/** Sensible starting props for each block, using the first variables if there are any. */
export function defaultBlock(type: BlockType, variables: LayoutVariable[]): LayoutBlock {
  const nums = variables.filter(v => v.kind === 'int' || v.kind === 'calc').map(v => v.name);
  const first = nums[0] ?? 'a';
  const last = nums[nums.length - 1] ?? 'a';
  const pic = variables.find(v => v.kind === 'svg')?.name ?? '';
  const props: Record<BlockType, Record<string, any>> = {
    text: { text: 'Count and write the number.', size: 'md', bold: false, align: 'left' },
    number: { value: `{{${first}}}`, boxed: true, size: 'lg' },
    picture: { svgVar: pic, count: `{{${first}}}`, size: 'md', perRow: 5 },
    answerBox: { label: '', answer: `{{${last}}}`, boxes: 1 },
    mcq: { answer: `{{${last}}}`, distractors: [], optionCount: 4, layout: 'inline' },
    trueFalse: { statement: `{{${first}}} is bigger than 5`, truth: `${first} > 5` },
    match: { pairs: [{ left: `{{${first}}}`, right: '' }, { left: '', right: '' }] },
    fillBlank: { text: `{{${first}}} + __ = {{${last}}}`, answers: [''] },
    arrange: { items: [`{{${first}}}`, `{{${last}}}`], order: 'asc' },
    spacer: { height: 8 },
    divider: {},
    pictureChoice: { options: [{ svgVar: pic, count: '1', size: 'lg' }, { svgVar: pic, count: '2', size: 'lg' }] },
    figure: { figure: 'clock', values: '3, 30' },
  };
  const fullWidth: BlockType[] = ['text', 'mcq', 'match', 'fillBlank', 'arrange', 'divider', 'spacer', 'trueFalse', 'pictureChoice', 'figure'];
  return { id: newId('b'), type, span: fullWidth.includes(type) ? 12 : 6, props: props[type] };
}

export function emptyTemplate(): LayoutTemplate {
  return {
    name: '',
    conceptId: '',
    questionFamily: 'counting',
    answerFormat: 'single-number',
    variables: [
      { name: 'a', kind: 'int', min: 1, max: 9 },
    ],
    constraints: [],
    rows: [],
    status: 'draft',
  };
}

/** Free space left in a row, in twelfths. */
export function rowSpace(row: LayoutRow): number {
  return 12 - row.blocks.reduce((s, b) => s + b.span, 0);
}
