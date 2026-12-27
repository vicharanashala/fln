/**
 * Short forms for writing the ready-made layouts (levelLayouts.ts and the two
 * files it gathers). The house rules they follow are listed in levelLayouts.ts.
 */

import type { LayoutAnswerFormat, LayoutBlock, LayoutTemplate, LayoutVariable } from '../types/layoutTemplate';
import type { QuestionFamily } from '../types/questionTemplateParams';
import type { FigureKind } from '../services/layoutFigures';
import { COUNTABLE } from './drawingNames';

export type LevelLayout = Pick<LayoutTemplate, 'name' | 'conceptId' | 'questionFamily' | 'answerFormat' | 'variables' | 'constraints' | 'rows'>;

// ---------------------------------------------------------------- short forms

export type Block = Omit<LayoutBlock, 'id'>;
export type Size = 'sm' | 'md' | 'lg';

export const text = (t: string, span: number): Block => ({ type: 'text', span, props: { text: t, size: 'md', bold: false, align: 'left' } });
export const question = (t: string, span = 12): Block => ({ type: 'text', span, props: { text: t, size: 'md', bold: true, align: 'left' } });
export const box = (answer: string, span = 2, label = ''): Block => ({ type: 'answerBox', span, props: { label, answer, boxes: 1 } });
/** The question with its answer box at the right end of the line. */
export const ask = (t: string, answer: string): Block[] => [question(t, 10), box(answer)];
export const pics = (svgVar: string, count: number | string, span = 12, size: Size = 'md', perRow = 10): Block =>
  ({ type: 'picture', span, props: { svgVar, count: String(count), size, perRow } });
export const mcq = (answer: string, ...wrong: string[]): Block =>
  ({ type: 'mcq', span: 12, props: { answer, distractors: wrong, optionCount: wrong.length === 2 ? 3 : 4, layout: 'inline' } });
export const blanks = (t: string, ...answers: string[]): Block => ({ type: 'fillBlank', span: 12, props: { text: t, answers } });
/** Pictures to choose from, each with its number: 1 [pic]  2 [pic]. */
export const numbered = (vars: string[], size: Size): Block[] => {
  const span = 12 / vars.length;
  return vars.flatMap((v, i) => [text(`${i + 1}.`, 1), pics(v, 1, span - 1, size, 1)]);
};
/** A row of pictures with a gap shown as a question mark. */
export const pattern = (vars: (string | '?')[]): Block[] =>
  vars.map(v => (v === '?' ? { type: 'text', span: 2, props: { text: '?', size: 'lg', bold: true, align: 'left' } } : pics(v, 1, 2, 'sm', 1)));

export const int = (name: string, min: number, max: number): LayoutVariable => ({ name, kind: 'int', min, max });
export const calc = (name: string, expr: string): LayoutVariable => ({ name, kind: 'calc', expr });
export const pick = (name: string, ...values: string[]): LayoutVariable => ({ name, kind: 'pick', values });
export const svg = (name: string, ...drawings: string[]): LayoutVariable => ({ name, kind: 'svg', themeIds: drawings });
export const shape = (name: string, ...shapes: string[]) => svg(name, ...shapes.map(s => `shapes-colors/${s}`));
/** Something children can share. */
export const shareable = (name = 'pic') => svg(name, 'fruits/apple', 'fruits/mango', 'fruits/pear', 'vegetables/carrot', 'food/lollipop', 'stationery/pencil', 'stationery/crayon', 'toys/spinning-top');
/** Something to count. */
export const things = (name = 'pic') => svg(name, ...COUNTABLE);

export function layout(
  conceptId: string, name: string, questionFamily: QuestionFamily, answerFormat: LayoutAnswerFormat,
  variables: LayoutVariable[], rows: Block[][], constraints: string[] = [],
): LevelLayout {
  return {
    name, conceptId, questionFamily, answerFormat, variables, constraints,
    rows: rows.map((blocks, r) => ({ id: `r${r + 1}`, blocks: blocks.map((b, i) => ({ ...b, id: `r${r + 1}b${i + 1}` }) as LayoutBlock) })),
  };
}

/** A question with fixed words and options, and a picture when one helps. */
export const choice = (conceptId: string, name: string, family: QuestionFamily, words: string, options: [string, ...string[]], picture?: { drawing: string; count: number }) =>
  layout(conceptId, name, family, 'mcq-4', picture ? [svg('pic', picture.drawing)] : [], [
    [question(words)],
    ...(picture ? [[pics('pic', picture.count)]] : []),
    [mcq(...options)],
  ]);

/** "Which one ..., the A or the B? Write 1 or 2." with the two pictures. */
export const whichOne = (conceptId: string, name: string, family: QuestionFamily, words: string, first: LayoutVariable, second: LayoutVariable, answer: 1 | 2) =>
  layout(conceptId, name, family, 'single-number', [first, second], [
    ask(`${words}, the {{${first.name}_one}} or the {{${second.name}_one}}? Write 1 or 2.`, String(answer)),
    numbered([first.name, second.name], 'lg'),
  ]);

// Shapes in three groups, so that shapes in one question always differ.
export const P = () => shape('p', 'circle', 'triangle');
export const Q = () => shape('q', 'square', 'star');
export const R = () => shape('r', 'heart', 'diamond');

// ---------------------------------------------------------------- for the older classes

/** The question with a wider answer box, for numbers of three digits or more. */
export const askWide = (t: string, answer: string): Block[] =>
  [question(t, 9), { type: 'answerBox', span: 3, props: { label: '', answer, boxes: 1, wide: true } }];
export const figure = (kind: FigureKind, values: string, span = 12): Block => ({ type: 'figure', span, props: { figure: kind, values } });
/** A question in words with a wide answer box and nothing else. */
export const words = (conceptId: string, name: string, family: QuestionFamily, t: string, answer: string, variables: LayoutVariable[], constraints: string[] = []) =>
  layout(conceptId, name, family, 'single-number', variables, [askWide(t, answer)], constraints);
/** A sum written in columns, with space to work under the line. */
export const column = (conceptId: string, name: string, op: '+' | '-' | 'x', variables: LayoutVariable[], constraints: string[] = []) => {
  const [verb, sign] = op === '+' ? ['Add {{a}} and {{b}}.', '+'] : op === '-' ? ['Subtract {{b}} from {{a}}.', '-'] : ['Multiply {{a}} by {{b}}.', '*'];
  return layout(conceptId, name, 'operation', 'single-number', variables, [
    [question(verb, 5), figure('sum', `{{a}}, ${op}, {{b}}`, 4), { type: 'answerBox', span: 3, props: { label: '', answer: `{{a ${sign} b}}`, boxes: 1, wide: true } }],
  ], constraints);
};

// ---------------------------------------------------------------- for children who cannot read yet

type Option = [svgVar: string, count?: string | number, size?: Size];
/** A question the teacher reads out; the child ticks a picture. The first option is the right one. */
export const tick = (conceptId: string, name: string, family: QuestionFamily, t: string, variables: LayoutVariable[], options: Option[], show: Block[][] = [], constraints: string[] = []) =>
  layout(conceptId, name, family, 'mcq-4', variables, [
    [question(t)],
    // Space after what is shown, so it is not taken for one of the choices.
    ...show, ...(show.length ? [[{ type: 'spacer', span: 12, props: { height: 4 } } as Block]] : []),
    [{ type: 'pictureChoice', span: 12, props: { options: options.map(([svgVar, count = 1, size = 'lg']) => ({ svgVar, count: String(count), size })) } }],
  ], constraints);

/**
 * A level that can only be checked by watching or listening to the child: what
 * the teacher does, what to look for, and three ticks.
 */
export const task = (conceptId: string, name: string, family: QuestionFamily, instruction: string, lookFor: string, variables: LayoutVariable[] = [], show: Block[][] = []) =>
  layout(conceptId, name, family, 'observed', variables, [
    [question(instruction)],
    ...show,
    [text(`Look for: ${lookFor}`, 12)],
    [{ type: 'mcq', span: 12, props: { answer: 'Yes', distractors: ['With help', 'Not yet'], optionCount: 3, layout: 'inline', fixedOrder: true } }],
  ]);
