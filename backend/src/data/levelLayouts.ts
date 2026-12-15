/**
 * One or more ready-made question layouts for every level from 19 to 60
 * (Balvatika and Class 1), written for what the level teaches. The Template
 * Builder offers them as examples; none is used until a Superadmin opens it
 * there and approves it.
 *
 * A level has several layouts when its questions cannot be varied with numbers
 * or pictures alone, e.g. the days of the week. Levels that are normally
 * checked by talking to the child (ORAL_LEVELS) get the nearest question that
 * works on paper; it does not replace the teacher's observation.
 *
 * Pictures are never named in the text unless the layout fixes the drawing, so
 * the words and the pictures cannot disagree.
 */

import type { LayoutAnswerFormat, LayoutBlock, LayoutTemplate, LayoutVariable } from '../types/layoutTemplate';
import type { QuestionFamily } from '../types/questionTemplateParams';

export type LevelLayout = Pick<LayoutTemplate, 'name' | 'conceptId' | 'questionFamily' | 'answerFormat' | 'variables' | 'constraints' | 'rows'>;

/** Levels the curriculum checks by observation; their layouts are written stand-ins. */
export const ORAL_LEVELS = [28, 29, 33, 36, 37, 38, 40, 41, 42];

// ---------------------------------------------------------------- short forms

type Block = Omit<LayoutBlock, 'id'>;
const text = (t: string, span = 12, size: 'sm' | 'md' | 'lg' = 'md'): Block => ({ type: 'text', span, props: { text: t, size, bold: false, align: 'left' } });
const ask = (t: string): Block[] => [{ type: 'text', span: 12, props: { text: t, size: 'md', bold: true, align: 'left' } }];
const pics = (svgVar: string, count: number | string, span = 12, size: 'sm' | 'md' | 'lg' = 'md', perRow = 10): Block =>
  ({ type: 'picture', span, props: { svgVar, count: String(count), size, perRow } });
const num = (value: string, span = 4): Block => ({ type: 'number', span, props: { value, boxed: true, size: 'lg' } });
const box = (answer: string, span = 12, label = '', boxes = 1): Block => ({ type: 'answerBox', span, props: { label, answer, boxes } });
const mcq = (answer: string, distractors: string[] = [], layout: 'inline' | 'stacked' = 'inline'): Block =>
  ({ type: 'mcq', span: 12, props: { answer, distractors, optionCount: distractors.length === 2 ? 3 : 4, layout } });
const blanks = (t: string, ...answers: string[]): Block => ({ type: 'fillBlank', span: 12, props: { text: t, answers } });

const int = (name: string, min: number, max: number): LayoutVariable => ({ name, kind: 'int', min, max });
const calc = (name: string, expr: string): LayoutVariable => ({ name, kind: 'calc', expr });
const pick = (name: string, ...values: string[]): LayoutVariable => ({ name, kind: 'pick', values });
/** A picture variable: each id is a category (`fruits`) or one drawing (`fruits/apple`). */
const svg = (name: string, ...themeIds: string[]): LayoutVariable => ({ name, kind: 'svg', themeIds });
const shape = (name: string, ...shapes: string[]) => svg(name, ...shapes.map(s => `shapes-colors/${s}`));

const COUNTABLE = ['fruits', 'animals', 'birds', 'transport', 'toys'];

function layout(
  conceptId: string, name: string, questionFamily: QuestionFamily, answerFormat: LayoutAnswerFormat,
  variables: LayoutVariable[], rows: Block[][], constraints: string[] = [],
): LevelLayout {
  return {
    name, conceptId, questionFamily, answerFormat, variables, constraints,
    rows: rows.map((blocks, r) => ({ id: `r${r + 1}`, blocks: blocks.map((b, i) => ({ ...b, id: `r${r + 1}b${i + 1}` }) as LayoutBlock) })),
  };
}

/** A question with fixed words and choices. */
const choice = (conceptId: string, name: string, family: QuestionFamily, question: string, answer: string, wrong: string[], picture?: { drawing: string; count: number }) =>
  layout(conceptId, name, family, 'mcq-4', picture ? [svg('pic', picture.drawing)] : [], [
    ask(question),
    ...(picture ? [[pics('pic', picture.count, 12, 'lg')]] : []),
    [mcq(answer, wrong, 'stacked')],
  ]);

// ---------------------------------------------------------------- Balvatika, levels 19-46

const balvatika: LevelLayout[] = [
  // L19 Numeral Recognition (1-10)
  layout('S3.1', 'Find the group that matches the number', 'counting', 'single-number',
    [int('a', 1, 10), int('b', 1, 10), int('c', 1, 10), int('k', 1, 3), calc('n', '(k == 1) * a + (k == 2) * b + (k == 3) * c'), svg('pic', ...COUNTABLE)],
    [
      ask('Which group has this many? Write 1, 2 or 3.'),
      [num('{{n}}', 4), box('{{k}}', 8, 'Group')],
      [text('1.', 1), pics('pic', '{{a}}', 11, 'sm')],
      [text('2.', 1), pics('pic', '{{b}}', 11, 'sm')],
      [text('3.', 1), pics('pic', '{{c}}', 11, 'sm')],
    ], ['a != b && b != c && a != c']),

  // L20 Numeral-Quantity Correspondence
  layout('S3.2', 'Count and choose the number', 'counting', 'mcq-4',
    [int('n', 1, 10), svg('pic', ...COUNTABLE)],
    [ask('Count. Which number shows how many?'), [pics('pic', '{{n}}', 12, 'md', 5)], [mcq('{{n}}')]]),

  // L21 Numeral Comparison (Object-Mediated)
  ...(['more', 'less'] as const).map(word => layout('S3.3', `Which number is ${word}? (with pictures)`, 'comparison', 'single-number',
    [int('a', 1, 9), int('b', 1, 9), svg('pic', ...COUNTABLE)],
    [
      ask(`Which number is ${word}? Write it in the box.`),
      [pics('pic', '{{a}}', 6, 'sm', 3), pics('pic', '{{b}}', 6, 'sm', 3)],
      [num('{{a}}', 6), num('{{b}}', 6)],
      [box(word === 'more' ? '{{max(a, b)}}' : '{{min(a, b)}}')],
    ], ['a != b'])),

  // L22 Seriation (by size)
  ...([['md', 'lg', 'sm'], ['lg', 'sm', 'md']] as const).map((sizes, i) => layout('S3.4', `Order by size (${i + 1})`, 'comparison', 'arrange',
    [svg('pic', 'fruits/apple', 'fruits/mango', 'animals/fish', 'toys/balloons', 'sports/football', 'flowers-plants/tree')],
    [
      ask('Write 1 under the smallest, 2 under the next, and 3 under the biggest.'),
      sizes.map(s => pics('pic', 1, 4, s, 1)),
      sizes.map(s => box(String(['sm', 'md', 'lg'].indexOf(s) + 1), 4)),
    ])),

  // L23 Flexible Classification
  layout('S3.5', 'Sort and count two kinds', 'classification', 'single-number',
    [int('a', 1, 3), int('b', 1, 3), int('c', 1, 3), int('d', 1, 3),
      svg('f1', 'fruits/apple', 'fruits/mango'), svg('f2', 'fruits/grapes', 'fruits/pineapple'),
      svg('g1', 'animals/cat', 'animals/cow'), svg('g2', 'animals/fish', 'animals/elephant')],
    [
      ask('Count the fruits. Then count the animals.'),
      [pics('f1', '{{a}}', 6, 'md', 3), pics('g1', '{{b}}', 6, 'md', 3)],
      [pics('g2', '{{d}}', 6, 'md', 3), pics('f2', '{{c}}', 6, 'md', 3)],
      [box('{{a + c}}', 6, 'Fruits'), box('{{b + d}}', 6, 'Animals')],
    ]),

  // L24 Numeral Sequencing
  layout('S3.6', 'Missing number in a sequence (1 to 20)', 'sequencing', 'fill-blanks',
    [int('a', 1, 16)],
    [ask('Write the missing number.'), [blanks('{{a}},  {{a + 1}},  __ ,  {{a + 3}},  {{a + 4}}', '{{a + 2}}')]]),

  // L25 Comparative Vocabulary (Formalizing)
  layout('S3.7', 'Which is heavier?', 'vocabulary', 'single-number',
    [svg('heavy', 'animals/elephant', 'transport/truck', 'household/refrigerator'), svg('light', 'stationery/pencil', 'flowers-plants/leaf', 'household/spoon')],
    [ask('Which one is heavier? Write 1 or 2.'), [text('1.', 6), text('2.', 6)], [pics('heavy', 1, 6, 'lg', 1), pics('light', 1, 6, 'lg', 1)], [box('1')]]),
  layout('S3.7', 'Which is lighter?', 'vocabulary', 'single-number',
    [svg('heavy', 'animals/cow', 'transport/bus', 'household/sofa'), svg('light', 'stationery/paper-clip', 'fruits/strawberry', 'household/key')],
    [ask('Which one is lighter? Write 1 or 2.'), [text('1.', 6), text('2.', 6)], [pics('heavy', 1, 6, 'lg', 1), pics('light', 1, 6, 'lg', 1)], [box('2')]]),

  // L26 Patterns (2-Item Indep & 3-Item Intro)
  layout('S3.8', 'What comes next? (2 shapes)', 'pattern', 'single-number',
    [shape('p', 'circle', 'triangle', 'heart'), shape('q', 'square', 'star', 'diamond')],
    [
      ask('What comes next? Write 1 or 2.'),
      [...['p', 'q', 'p', 'q', 'p'].map(v => pics(v, 1, 2, 'sm', 1)), text('?', 2, 'lg')],
      [text('1.', 1), pics('p', 1, 5, 'sm', 1), text('2.', 1), pics('q', 1, 5, 'sm', 1)],
      [box('2')],
    ]),
  layout('S3.8', 'What comes next? (3 shapes)', 'pattern', 'single-number',
    [shape('p', 'circle', 'triangle'), shape('q', 'square', 'star'), shape('r', 'heart', 'diamond')],
    [
      ask('What comes next? Write 1, 2 or 3.'),
      [...['p', 'q', 'r', 'p', 'q'].map(v => pics(v, 1, 2, 'sm', 1)), text('?', 2, 'lg')],
      [text('1.', 1), pics('r', 1, 3, 'sm', 1), text('2.', 1), pics('p', 1, 3, 'sm', 1), text('3.', 1), pics('q', 1, 3, 'sm', 1)],
      [box('1')],
    ]),

  // L27 Shape Composition & Decomposition
  choice('S3.10', 'Cut a square corner to corner', 'shape', 'Cut this square from one corner to the opposite corner. What do you get?', '2 triangles', ['2 circles', '2 squares', '4 circles'], { drawing: 'shapes-colors/square', count: 1 }),
  choice('S3.10', 'Join two squares', 'shape', 'Put these 2 squares side by side so that they touch. What shape do they make?', 'Rectangle', ['Circle', 'Triangle', 'Star'], { drawing: 'shapes-colors/square', count: 2 }),
  choice('S3.10', 'Cut a circle in half', 'shape', 'Cut this circle through the middle. What do you get?', '2 half circles', ['2 squares', '2 triangles', '2 full circles'], { drawing: 'shapes-colors/circle', count: 1 }),
  choice('S3.10', 'Join two half circles', 'shape', 'Put 2 of these half circles together, flat sides touching. What shape do they make?', 'Circle', ['Square', 'Triangle', 'Star'], { drawing: 'shapes-colors/semicircle', count: 1 }),
  choice('S3.10', 'Shapes in a house', 'shape', 'Draw a house with a square for the wall and one more shape for a pointed roof. Which shape is the roof?', 'Triangle', ['Circle', 'Square', 'Oval'], { drawing: 'shapes-colors/square', count: 1 }),

  // L28 Number Names to 20 (Rote) - oral level
  ...([[['3', 'three'], ['7', 'seven'], ['12', 'twelve']], [['5', 'five'], ['9', 'nine'], ['14', 'fourteen']], [['2', 'two'], ['11', 'eleven'], ['18', 'eighteen']],
    [['8', 'eight'], ['13', 'thirteen'], ['20', 'twenty']], [['6', 'six'], ['15', 'fifteen'], ['17', 'seventeen']]] as const).map((pairs, i) =>
    layout('S3.11', `Match numbers and their names (${i + 1})`, 'counting', 'matching', [], [
      ask('Match each number with its name.'),
      [{ type: 'match', span: 12, props: { pairs: pairs.map(([left, right]) => ({ left, right })) } }],
    ])),

  // L29 Counts in Any Order - oral level
  layout('S3.12', 'Count from both ends', 'counting', 'single-number',
    [int('n', 4, 10), svg('pic', ...COUNTABLE)],
    [
      ask('Count from the first picture to the last. Then count again from the last to the first.'),
      [pics('pic', '{{n}}', 12, 'sm')],
      [box('{{n}}', 6, 'First time'), box('{{n}}', 6, 'Again')],
    ]),

  // L30 Writes Numerals to 9
  layout('S3.13', 'Count and write the number (1 to 9)', 'counting', 'single-number',
    [int('n', 1, 9), svg('pic', ...COUNTABLE)],
    [ask('Count. Write how many.'), [pics('pic', '{{n}}', 8, 'md', 4), box('{{n}}', 4)]]),

  // L31 Combines Groups to 9 (no symbol)
  layout('S3.14', 'Two groups: how many altogether?', 'operation', 'single-number',
    [int('a', 1, 6), int('b', 1, 6), svg('pic', ...COUNTABLE)],
    [
      ask('Count both groups. How many are there altogether?'),
      [pics('pic', '{{a}}', 6, 'md', 3), pics('pic', '{{b}}', 6, 'md', 3)],
      [box('{{a + b}}')],
    ], ['a + b <= 9']),

  // L32 Takes Away to 9 (no symbol)
  layout('S3.15', 'Cross out: how many are left?', 'operation', 'single-number',
    [int('a', 3, 9), int('b', 1, 6), svg('pic', ...COUNTABLE)],
    [ask('Cross out {{b}}. How many are left?'), [pics('pic', '{{a}}', 8, 'md', 4), box('{{a - b}}', 4)]], ['a > b']),

  // L33 Makes Groups & Counts Objects/Groups - oral level
  ...[2, 3].map(size => layout('S3.16', `Groups of ${size}`, 'operation', 'single-number',
    [int('g', 2, 4), svg('pic', ...COUNTABLE)],
    [
      ask(`Draw a loop around every ${size}. How many groups did you make? How many pictures in all?`),
      [pics('pic', `{{g * ${size}}}`, 12, 'sm', 6)],
      [box('{{g}}', 6, 'Groups'), box(`{{g * ${size}}}`, 6, 'In all')],
    ])),

  // L34 Shares Objects Equally (up to 20, among 4-5)
  layout('S3.17', 'Share equally', 'operation', 'single-number',
    [int('p', 4, 5), int('s', 1, 4), svg('pic', 'fruits', 'food', 'toys')],
    [ask('Share these equally among {{p}} children. How many does each child get?'), [pics('pic', '{{p * s}}', 12, 'sm', 10)], [box('{{s}}')]]),

  // L35 Creates a New Pattern
  layout('S3.18', 'Make your own pattern', 'pattern', 'fill-blanks',
    [shape('p', 'circle', 'triangle', 'heart'), shape('q', 'square', 'star', 'diamond')],
    [
      ask('Draw your own pattern with these two shapes. Make it repeat.'),
      [pics('p', 1, 3, 'md', 1), pics('q', 1, 3, 'md', 1)],
      [box('Any pattern of the two shapes that repeats', 12, '', 6)],
    ]),

  // L36 Describes a Repeating Pattern's Rule - oral level
  layout('S3.19', 'How many pictures repeat? (2)', 'pattern', 'single-number',
    [shape('p', 'circle', 'triangle', 'heart'), shape('q', 'square', 'star', 'diamond')],
    [ask('One part of this pattern repeats. How many shapes are in that part?'), ['p', 'q', 'p', 'q', 'p', 'q'].map(v => pics(v, 1, 2, 'sm', 1)), [box('2')]]),
  layout('S3.19', 'How many pictures repeat? (3)', 'pattern', 'single-number',
    [shape('p', 'circle', 'triangle'), shape('q', 'square', 'star'), shape('r', 'heart', 'diamond')],
    [ask('One part of this pattern repeats. How many shapes are in that part?'), ['p', 'q', 'r', 'p', 'q', 'r'].map(v => pics(v, 1, 2, 'sm', 1)), [box('3')]]),

  // L37 Describes 3D Solids in Own Words - oral level
  layout('S3.20', 'Which one can roll?', 'shape', 'single-number',
    [shape('flat', 'cube', 'cuboid', 'pyramid'), svg('ball', 'shapes-colors/sphere', 'sports/football', 'toys/beach-ball')],
    [ask('Which one can roll easily? Write 1 or 2.'), [text('1.', 6), text('2.', 6)], [pics('flat', 1, 6, 'lg', 1), pics('ball', 1, 6, 'lg', 1)], [box('2')]]),
  layout('S3.20', 'Which one has corners?', 'shape', 'single-number',
    [shape('flat', 'cube', 'cuboid', 'pyramid'), svg('ball', 'shapes-colors/sphere', 'sports/football', 'toys/beach-ball')],
    [ask('Which one has corners? Write 1 or 2.'), [text('1.', 6), text('2.', 6)], [pics('flat', 1, 6, 'lg', 1), pics('ball', 1, 6, 'lg', 1)], [box('1')]]),

  // L38 Traces Faces of 3D Objects - oral level
  ...([['Circle', ['cylinder', 'cone', 'hemisphere'], ['Square', 'Triangle', 'Rectangle']], ['Square', ['cube'], ['Circle', 'Triangle', 'Star']], ['Rectangle', ['cuboid'], ['Circle', 'Triangle', 'Star']]] as const)
    .map(([answer, solids, wrong]) => layout('S3.21', `Trace the flat face: ${answer.toLowerCase()}`, 'shape', 'mcq-4',
      [shape('solid', ...solids)],
      [ask('Trace around the flat face of this. Which shape do you get?'), [pics('solid', 1, 12, 'lg', 1)], [mcq(answer, [...wrong], 'stacked')]])),

  // L39 Draws 2D Shapes Freehand
  layout('S3.22', 'Draw the shape', 'shape', 'single-number',
    [pick('s', 'circle', 'square', 'triangle', 'rectangle', 'star', 'oval')],
    [ask('Draw this shape in the box: {{s}}'), [box('A drawing we can recognise as: {{s}}')], [{ type: 'spacer', span: 12, props: { height: 4 } }]]),

  // L40 Compares Capacity of Two Vessels - oral level
  ...(['more', 'less'] as const).map(word => layout('S3.23', `Which holds ${word} water?`, 'comparison', 'single-number',
    [svg('big', 'household/bucket', 'household/matka'), svg('small', 'household/cup', 'household/spoon')],
    [
      ask(`Which one can hold ${word} water? Write 1 or 2.`), [text('1.', 6), text('2.', 6)],
      [pics('small', 1, 6, 'lg', 1), pics('big', 1, 6, 'lg', 1)], [box(word === 'more' ? '2' : '1')],
    ])),

  // L41 Names Days of the Week & Months - oral level
  choice('S3.24', 'Day after Monday', 'calendar', 'Which day comes just after Monday?', 'Tuesday', ['Friday', 'Sunday', 'Thursday']),
  choice('S3.24', 'Day before Friday', 'calendar', 'Which day comes just before Friday?', 'Thursday', ['Monday', 'Saturday', 'Tuesday']),
  choice('S3.24', 'Day after Saturday', 'calendar', 'Which day comes just after Saturday?', 'Sunday', ['Wednesday', 'Friday', 'Tuesday']),
  choice('S3.24', 'Days in a week', 'calendar', 'How many days are there in one week?', '7', ['5', '10', '12']),
  choice('S3.24', 'Month after January', 'calendar', 'Which month comes just after January?', 'February', ['June', 'December', 'August']),
  choice('S3.24', 'First month', 'calendar', 'Which is the first month of the year?', 'January', ['March', 'July', 'December']),

  // L42 Solves Simple Number Riddles/Puzzles - oral level
  layout('S3.25', 'Number riddle: in between', 'reasoning', 'single-number',
    [int('a', 1, 8)],
    [ask('I am more than {{a}}. I am less than {{a + 2}}. Which number am I?'), [box('{{a + 1}}')]]),

  // L43 Concept of Zero
  layout('S4.12', 'Take all away: zero left', 'counting', 'single-number',
    [int('n', 2, 6), svg('pic', 'fruits', 'food')],
    [ask('Cross out all {{n}}. How many are left? Write the number.'), [pics('pic', '{{n}}', 8, 'md', 4), box('0', 4)]]),

  // L44 Ordinal Positions (1st-10th)
  ...[2, 3, 5].map(place => layout('S4.13', `Which place from the left? (${place})`, 'sequencing', 'single-number',
    [svg('t', 'transport/car', 'transport/bus', 'transport/truck'), svg('o', 'transport/bicycle', 'transport/scooter', 'transport/motorcycle')],
    [
      [text('Count from the left. Which place is this one in?', 9), pics('t', 1, 3, 'sm', 1)],
      [1, 2, 3, 4, 5, 6].map(i => pics(i === place ? 't' : 'o', 1, 2, 'sm', 1)),
      [box(String(place), 12, 'Place')],
    ])),

  // L45 Currency Recognition
  layout('S5.9', 'Which money is worth more?', 'comparison', 'single-number',
    [pick('a', '1', '2', '5', '10', '20', '50'), pick('b', '1', '2', '5', '10', '20', '50')],
    [ask('Which is worth more? Write its number.'), [num('Rs {{a}}', 6), num('Rs {{b}}', 6)], [box('{{max(a, b)}}', 12, 'Rs')]], ['a != b']),

  // L46 Spatial Vocabulary
  ...([['above', ['animals/cat', 'birds/parrot']], ['below', ['animals/cat', 'school/school-bag']]] as const).map(([word, things]) => layout('S5.13', `Where is it? (${word})`, 'vocabulary', 'mcq-4',
    [svg('thing', ...things, 'fruits/apple', 'sports/football'), svg('table', 'household/table')],
    [
      ask('Look at the table and the other picture. Where is the other picture?'),
      ...(word === 'above' ? [[pics('thing', 1, 12, 'md', 1)], [pics('table', 1, 12, 'lg', 1)]] : [[pics('table', 1, 12, 'lg', 1)], [pics('thing', 1, 12, 'md', 1)]]),
      [mcq(word === 'above' ? 'Above the table' : 'Below the table', [word === 'above' ? 'Below the table' : 'Above the table', 'Beside the table'], 'stacked')],
    ])),
];

// ---------------------------------------------------------------- Class 1, levels 47-60

const sides = (drawing: string, n: number) => layout('S3.9', `How many sides? (${drawing})`, 'shape', 'single-number',
  [shape('s', drawing)], [ask('How many sides does this shape have?'), [pics('s', 1, 6, 'lg', 1), box(String(n), 6)]]);
const solid = (drawing: string, question: string, n: number) => layout('S4.8', `${question} (${drawing})`, 'shape', 'single-number',
  [shape('s', drawing)], [ask(question), [pics('s', 1, 6, 'lg', 1), box(String(n), 6)]]);

const class1: LevelLayout[] = [
  // L47 Abstract Numeral Comparison
  ...(['bigger', 'smaller'] as const).map(word => layout('S4.1', `Which number is ${word}?`, 'comparison', 'single-number',
    [int('a', 1, 20), int('b', 1, 20)],
    [ask(`Which number is ${word}? Write it in the box.`), [num('{{a}}', 4), num('{{b}}', 4), box(word === 'bigger' ? '{{max(a, b)}}' : '{{min(a, b)}}', 4)]],
    ['abs(a - b) >= 4'])),

  // L48 Close Numeral Comparison
  ...(['bigger', 'smaller'] as const).map(word => layout('S4.2', `Close numbers: which is ${word}?`, 'comparison', 'single-number',
    [int('a', 2, 50), int('b', 2, 50)],
    [ask(`These numbers are close. Which is ${word}? Write it in the box.`), [num('{{a}}', 4), num('{{b}}', 4), box(word === 'bigger' ? '{{max(a, b)}}' : '{{min(a, b)}}', 4)]],
    ['a != b && abs(a - b) <= 2'])),

  // L49 Counting Objects to 20
  layout('S4.3', 'Count objects up to 20', 'counting', 'single-number',
    [int('n', 11, 20), svg('pic', ...COUNTABLE)],
    [ask('Count. Write how many.'), [pics('pic', '{{n}}', 12, 'sm', 10)], [box('{{n}}', 12, '', 2)]]),

  // L50 Reading & Writing Numerals to 99
  ...([['twenty-nine', 29], ['forty-seven', 47], ['fifty-six', 56], ['sixty-three', 63], ['seventy', 70], ['eighty-five', 85]] as const)
    .map(([words, n]) => layout('S4.4', `Write in numbers: ${words}`, 'counting', 'single-number', [], [ask(`Write this in numbers: ${words}`), [box(String(n), 12, '', 2)]])),

  // L51 Tens and Ones
  layout('S4.5', 'How many tens and ones?', 'operation', 'fill-blanks',
    [int('t', 1, 9), int('o', 0, 9)],
    [ask('Fill in the tens and the ones.'), [blanks('{{t * 10 + o}}  =  __  tens and', '{{t}}')], [blanks('__  ones', '{{o}}')]]),
  layout('S4.5', 'Make the number from tens and ones', 'operation', 'single-number',
    [int('t', 1, 9), int('o', 1, 9)],
    [ask('{{t}} tens and {{o}} ones make which number?'), [box('{{t * 10 + o}}', 12, '', 2)]], ['t > 1 && o > 1']),

  // L52 Single-Digit Addition
  layout('S4.6', 'Add two small numbers', 'operation', 'single-number',
    [int('a', 1, 9), int('b', 1, 9)],
    [ask('Add.'), [text('{{a}}  +  {{b}}  =', 5, 'lg'), box('{{a + b}}', 7)]]),

  // L53 Single-Digit Subtraction
  layout('S4.7', 'Take away a small number', 'operation', 'single-number',
    [int('a', 2, 9), int('b', 1, 8)],
    [ask('Take away.'), [text('{{a}}  -  {{b}}  =', 5, 'lg'), box('{{a - b}}', 7)]], ['a > b']),

  // L54 3D Shape Properties
  solid('cube', 'How many flat faces does this shape have?', 6),
  solid('cuboid', 'How many flat faces does this shape have?', 6),
  solid('cylinder', 'How many flat faces does this shape have?', 2),
  solid('cone', 'How many flat faces does this shape have?', 1),
  solid('cube', 'How many corners does this shape have?', 8),
  solid('sphere', 'How many corners does this shape have?', 0),

  // L55 2D Shape Identification & Properties (Named Shapes)
  sides('triangle', 3), sides('square', 4), sides('rectangle', 4), sides('pentagon', 5), sides('hexagon', 6),
  ...([['circle', ['Square', 'Triangle', 'Oval']], ['triangle', ['Circle', 'Square', 'Rectangle']], ['rectangle', ['Circle', 'Triangle', 'Star']]] as const)
    .map(([drawing, wrong]) => choice('S3.9', `Name the shape: ${drawing}`, 'shape', 'What is the name of this shape?', drawing[0].toUpperCase() + drawing.slice(1), [...wrong], { drawing: `shapes-colors/${drawing}`, count: 1 })),

  // L56 Non-Standard Length Estimation. The line's width matches this many small pictures.
  ...([[6, 5], [7, 6], [8, 7]] as const).map(([span, n]) => layout('S4.9', `Measure the line (${n} long)`, 'comparison', 'single-number',
    [svg('unit', 'shapes-colors/square', 'stationery/eraser', 'household/key')],
    [
      ask('The line is as long as this row of pictures. How many pictures long is the line?'),
      [{ type: 'divider', span, props: {} }],
      [pics('unit', n, 12, 'sm', 10)],
      [box(String(n), 12, '', 1)],
    ])),

  // L57 Non-Standard Capacity Estimation
  layout('S4.10', 'Which holds more cups?', 'comparison', 'single-number',
    [int('a', 2, 8), int('b', 2, 8), svg('cup', 'household/cup'), svg('v1', 'household/jug'), svg('v2', 'household/bucket', 'household/matka', 'household/cooking-pot')],
    [
      ask('The cups show how much fills each one. Which holds more? Write 1 or 2.'),
      [text('1.', 1), pics('v1', 1, 3, 'md', 1), pics('cup', '{{a}}', 8, 'sm', 4)],
      [text('2.', 1), pics('v2', 1, 3, 'md', 1), pics('cup', '{{b}}', 8, 'sm', 4)],
      [box('{{1 + (b > a)}}')],
    ], ['a != b']),

  // L58 3-Item Pattern Completion
  ...([['first', ['p', 'q', 'r', 'p', 'q'], ['q', 'r', 'p'], '2'], ['second', ['q', 'r', 'p', 'q', 'r'], ['r', 'q', 'p'], '3']] as const)
    .map(([which, row, options, answer]) => layout('S4.11', `Complete the 3-shape pattern (${which})`, 'pattern', 'single-number',
      [shape('p', 'circle', 'triangle'), shape('q', 'square', 'star'), shape('r', 'heart', 'diamond')],
      [
        ask('Which shape completes the pattern? Write 1, 2 or 3.'),
        [...row.map(v => pics(v, 1, 2, 'sm', 1)), text('?', 2, 'lg')],
        options.flatMap((v, i) => [text(`${i + 1}.`, 1), pics(v, 1, 3, 'sm', 1)]),
        [box(answer)],
      ])),

  // L59 Informal Number Line (0-20)
  layout('S4.14', 'Jump forward on the number line', 'sequencing', 'single-number',
    [int('a', 0, 15), int('b', 2, 5)],
    [
      ask('Start at {{a}}. Jump {{b}} forward. Where do you land?'),
      [text('0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20', 12, 'sm')],
      [{ type: 'divider', span: 12, props: {} }],
      [box('{{a + b}}')],
    ]),

  // L60 Advanced Shape Composition
  choice('S4.15', 'Join 4 small squares', 'shape', 'Put these 4 squares together in 2 rows of 2. What shape do they make?', 'A bigger square', ['A circle', 'A triangle', 'A star'], { drawing: 'shapes-colors/square', count: 4 }),
  choice('S4.15', 'Join 6 triangles', 'shape', '6 of these triangles meet at one point, with no gaps. What shape do they make?', 'Hexagon', ['Circle', 'Square', 'Star'], { drawing: 'shapes-colors/triangle', count: 1 }),
  choice('S4.15', 'Cut a hexagon in half', 'shape', 'Cut this hexagon from one corner to the opposite corner. What do you get?', '2 trapeziums', ['2 circles', '2 squares', '2 stars'], { drawing: 'shapes-colors/hexagon', count: 1 }),
  choice('S4.15', 'Cut a rectangle corner to corner', 'shape', 'Cut this rectangle from one corner to the opposite corner. What do you get?', '2 triangles', ['2 circles', '2 squares', '4 rectangles'], { drawing: 'shapes-colors/rectangle', count: 1 }),
  choice('S4.15', 'Join 2 triangles', 'shape', 'Join 2 of these triangles along one full side. What shape do they make?', 'Diamond', ['Circle', 'Square', 'Hexagon'], { drawing: 'shapes-colors/triangle', count: 1 }),
];

export const LEVEL_LAYOUTS: LevelLayout[] = [...balvatika, ...class1];
