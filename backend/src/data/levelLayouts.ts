/**
 * Ready-made question layouts for all 109 levels: levels 1 to 18 in
 * earlyLayouts.ts, 19 to 60 (Balvatika and Class 1) here, 61 to 109 in
 * olderLayouts.ts. The Template Builder offers them as examples; none is used
 * until a Superadmin opens it there and approves it.
 *
 * House rules, checked by tests/level-layouts.test.ts:
 * - One short question that a child understands the first time it is read out.
 * - The words name the picture that is printed ({{pic_many}}) and the numbers
 *   that are used. Nothing is called "this", "these" or "the other picture".
 * - Every question has an answer that can be checked. Nothing is left open.
 * - The question is the bold first line, with its answer box at the right end.
 * - Things to count come from COUNTABLE: drawings that show one whole thing.
 *
 * - Children on levels 1 to 18 cannot read or write yet: the teacher reads the
 *   question out and the child ticks a picture.
 *
 * A level has several layouts when its questions cannot be varied with numbers
 * or pictures alone. A level the curriculum checks by watching or listening to
 * the child (config/assessmentMode.ts) has a task for the teacher, and where
 * possible also the nearest question that works on paper.
 */

import { getLevelForConcept } from '../config/curriculumMap';
import { earlyLayouts } from './earlyLayouts';
import { olderLayouts } from './olderLayouts';
import {
  P, Q, R, ask, blanks, box, text, calc, choice, int, layout, mcq, numbered, pattern, pics, pick, question, shape, shareable, svg, task, things, whichOne,
  type LevelLayout,
} from './layoutForms';

export type { LevelLayout };

// ---------------------------------------------------------------- Balvatika, levels 19-46

const balvatika: LevelLayout[] = [
  // L19 Numeral Recognition (1-10)
  layout('S3.1', 'Find the group with that many', 'counting', 'single-number',
    [int('a', 2, 10), int('b', 2, 10), int('c', 2, 10), int('k', 1, 3), calc('n', '(k == 1) * a + (k == 2) * b + (k == 3) * c'), things()],
    [
      ask('Which group has {{n}} {{pic_many}}? Write 1, 2 or 3.', '{{k}}'),
      ...['a', 'b', 'c'].map((v, i) => [text(`${i + 1}.`, 1), pics('pic', `{{${v}}}`, 11, 'sm')]),
    ], ['a != b && b != c && a != c']),

  // L20 Numeral-Quantity Correspondence
  layout('S3.2', 'Count and choose the number', 'counting', 'mcq-4',
    [int('n', 2, 10), things()],
    [[question('How many {{pic_many}} are there?')], [pics('pic', '{{n}}', 12, 'sm')], [mcq('{{n}}')]]),

  // L21 Numeral Comparison (Object-Mediated)
  ...(['bigger', 'smaller'] as const).map(word => layout('S3.3', `Count two groups: the ${word} number`, 'comparison', 'single-number',
    [int('a', 2, 9), int('b', 2, 9), things()],
    [
      ask(`Count the {{pic_many}} in each group. Write the ${word} number.`, word === 'bigger' ? '{{max(a, b)}}' : '{{min(a, b)}}'),
      [pics('pic', '{{a}}', 6, 'sm', 5), pics('pic', '{{b}}', 6, 'sm', 5)],
    ], ['a != b'])),

  // L22 Seriation (by size)
  ...([['md', 'lg', 'sm'], ['lg', 'sm', 'md']] as const).map((sizes, i) => layout('S3.4', `Number the pictures by size (${i + 1})`, 'comparison', 'arrange',
    [svg('pic', 'fruits/apple', 'fruits/mango', 'animals/fish', 'sports/football', 'flowers-plants/tree', 'flowers-plants/leaf', 'sports/kite')],
    [
      [question('Number the {{pic_many}} by size. Write 1 for the smallest and 3 for the biggest.')],
      sizes.map(s => pics('pic', 1, 4, s, 1)),
      sizes.map(s => box(String(['sm', 'md', 'lg'].indexOf(s) + 1), 4)),
    ])),

  // L23 Flexible Classification
  layout('S3.5', 'Sort fruits and animals', 'classification', 'single-number',
    [int('a', 1, 4), int('b', 1, 4), int('c', 1, 4), int('d', 1, 4),
      svg('f1', 'fruits/apple', 'fruits/mango'), svg('f2', 'fruits/pear', 'fruits/pineapple'),
      svg('g1', 'animals/cat', 'animals/cow'), svg('g2', 'animals/fish', 'animals/elephant')],
    [
      [question('How many fruits are there? How many animals are there?')],
      [pics('f1', '{{a}}', 6, 'sm', 5), pics('g1', '{{b}}', 6, 'sm', 5)],
      [pics('g2', '{{d}}', 6, 'sm', 5), pics('f2', '{{c}}', 6, 'sm', 5)],
      [box('{{a + c}}', 6, 'Fruits'), box('{{b + d}}', 6, 'Animals')],
    ]),

  // L24 Numeral Sequencing
  layout('S3.6', 'Missing number (1 to 20)', 'sequencing', 'fill-blanks',
    [int('a', 1, 16)],
    [[question('Write the missing number.')], [blanks('{{a}}, {{a + 1}}, __ , {{a + 3}}, {{a + 4}}', '{{a + 2}}')]]),

  // L25 Comparative Vocabulary (Formalizing)
  whichOne('S3.7', 'Which is heavier?', 'vocabulary', 'Which one is heavier',
    svg('heavy', 'animals/elephant', 'transport/truck', 'household/refrigerator'), svg('light', 'stationery/pencil', 'flowers-plants/leaf', 'household/spoon'), 1),
  whichOne('S3.7', 'Which is lighter?', 'vocabulary', 'Which one is lighter',
    svg('heavy', 'animals/cow', 'transport/bus', 'household/sofa'), svg('light', 'stationery/crayon', 'fruits/apple', 'household/key'), 2),

  // L26 Patterns (2-Item Indep & 3-Item Intro)
  layout('S3.8', 'Next shape in a 2-shape pattern', 'pattern', 'single-number', [shape('p', 'circle', 'triangle', 'heart'), shape('q', 'square', 'star', 'diamond')],
    [ask('Which shape comes next in the pattern? Write 1 or 2.', '2'), pattern(['p', 'q', 'p', 'q', 'p', '?']), numbered(['p', 'q'], 'sm')]),
  layout('S3.8', 'Next shape in a 3-shape pattern', 'pattern', 'single-number', [P(), Q(), R()],
    [ask('Which shape comes next in the pattern? Write 1, 2 or 3.', '1'), pattern(['p', 'q', 'r', 'p', 'q', '?']), numbered(['r', 'p', 'q'], 'sm')]),

  // L27 Shape Composition & Decomposition
  choice('S3.10', 'Cut a square', 'shape', 'You cut a square from one corner to the opposite corner. What do you get?', ['2 triangles', '2 circles', '2 squares', '4 circles'], { drawing: 'shapes-colors/square', count: 1 }),
  choice('S3.10', 'Join two squares', 'shape', 'You join 2 squares side by side. Which shape do you get?', ['Rectangle', 'Circle', 'Triangle', 'Star'], { drawing: 'shapes-colors/square', count: 2 }),
  choice('S3.10', 'Cut a circle', 'shape', 'You cut a circle into 2 equal parts. What do you get?', ['2 half circles', '2 squares', '2 triangles', '2 stars'], { drawing: 'shapes-colors/circle', count: 1 }),
  choice('S3.10', 'Join two half circles', 'shape', 'You join the flat sides of 2 half circles. Which shape do you get?', ['Circle', 'Square', 'Triangle', 'Star'], { drawing: 'shapes-colors/semicircle', count: 2 }),
  choice('S3.10', 'Shapes in a house', 'shape', 'A house has a square wall and a pointed roof. Which shape is the roof?', ['Triangle', 'Circle', 'Square', 'Oval']),

  // L28 Number Names to 20 (Rote) - oral level
  ...([[['3', 'three'], ['7', 'seven'], ['12', 'twelve']], [['5', 'five'], ['9', 'nine'], ['14', 'fourteen']], [['2', 'two'], ['11', 'eleven'], ['18', 'eighteen']],
    [['8', 'eight'], ['13', 'thirteen'], ['20', 'twenty']], [['6', 'six'], ['15', 'fifteen'], ['17', 'seventeen']]] as const).map((pairs, i) =>
    layout('S3.11', `Match numbers and names (${i + 1})`, 'counting', 'matching', [], [
      [question('Draw a line from each number to its name.')],
      [{ type: 'match', span: 12, props: { pairs: pairs.map(([left, right]) => ({ left, right })) } }],
    ])),

  task('S3.11', 'Say the numbers to 20', 'counting', 'Ask the child to count aloud from {{a}} to 20.', 'every number said once, in the right order.', [int('a', 1, 9)]),

  // L29 Counts in Any Order - oral level
  layout('S3.12', 'Count from both sides', 'counting', 'single-number',
    [int('n', 4, 10), things()],
    [
      [question('Count the {{pic_many}} from left to right. Then count the {{pic_many}} from right to left.')],
      [pics('pic', '{{n}}', 12, 'sm')],
      [box('{{n}}', 6, 'First count'), box('{{n}}', 6, 'Second count')],
    ]),

  task('S3.12', 'Count in any order', 'counting', 'Put {{n}} stones in a line. Ask the child to count from the left, the right and the middle.', 'the child says {{n}} every time, and knows the number does not change.', [int('n', 5, 10)]),

  // L30 Writes Numerals to 9
  layout('S3.13', 'Count and write the number (to 9)', 'counting', 'single-number',
    [int('n', 2, 9), things()],
    [ask('How many {{pic_many}} are there? Write the number.', '{{n}}'), [pics('pic', '{{n}}', 12, 'sm')]]),

  layout('S3.13', 'Write the numbers in order', 'sequencing', 'fill-blanks', [int('a', 1, 4)],
    [[question('Write the numbers from {{a}} to {{a + 5}} in order.')], [blanks('{{a}}, {{a + 1}}, __ , __ , __ , {{a + 5}}', '{{a + 2}}', '{{a + 3}}', '{{a + 4}}')]]),
  layout('S3.13', 'Write the number three times', 'counting', 'single-number', [int('n', 1, 9)],
    [[question('Write the number {{n}} in each box.')], [box('{{n}}'), box('{{n}}'), box('{{n}}')]]),

  // L31 Combines Groups to 9 (no symbol)
  layout('S3.14', 'How many altogether?', 'operation', 'single-number',
    [int('a', 2, 6), int('b', 2, 6), things()],
    [
      ask('There are 2 groups of {{pic_many}}. How many {{pic_many}} are there altogether?', '{{a + b}}'),
      [pics('pic', '{{a}}', 6, 'sm', 5), pics('pic', '{{b}}', 6, 'sm', 5)],
    ], ['a + b <= 9']),

  // L32 Takes Away to 9 (no symbol)
  layout('S3.15', 'Cross out: how many are left?', 'operation', 'single-number',
    [int('a', 4, 9), int('b', 2, 7), things()],
    [ask('Cross out {{b}} {{pic_many}}. How many {{pic_many}} are left?', '{{a - b}}'), [pics('pic', '{{a}}', 12, 'sm')]], ['a > b']),

  // L33 Makes Groups & Counts Objects/Groups - oral level
  ...[2, 3].map(size => layout('S3.16', `Make groups of ${size}`, 'operation', 'single-number',
    [int('g', 2, size === 2 ? 5 : 4), things()],
    [ask(`Draw a circle around every ${size} {{pic_many}}. How many groups did you make?`, '{{g}}'), [pics('pic', `{{g * ${size}}}`, 12, 'sm', 6)]])),

  task('S3.16', 'Make groups with real things', 'operation', 'Give the child {{g * s}} stones. Ask the child to make groups of {{s}}.', '{{g}} equal groups, and the child can say how many groups there are.', [int('s', 2, 3), int('g', 2, 4)]),

  // L34 Shares Objects Equally (up to 20, among 4-5)
  layout('S3.17', 'Share equally', 'operation', 'single-number',
    [int('p', 4, 5), int('s', 2, 4), shareable()],
    [ask('Share {{p * s}} {{pic_many}} equally among {{p}} children. How many {{pic_many}} does each child get?', '{{s}}'), [pics('pic', '{{p * s}}', 12, 'sm')]]),

  // L35 Creates a New Pattern: completing one has an answer that can be checked
  layout('S3.18', 'Missing shape in a 2-shape pattern', 'pattern', 'single-number', [shape('p', 'circle', 'triangle', 'heart'), shape('q', 'square', 'star', 'diamond')],
    [ask('One shape is missing from the pattern. Which shape is it? Write 1 or 2.', '1'), pattern(['p', 'q', '?', 'q', 'p', 'q']), numbered(['p', 'q'], 'sm')]),
  layout('S3.18', 'Missing shape in a 3-shape pattern', 'pattern', 'single-number', [P(), Q(), R()],
    [ask('One shape is missing from the pattern. Which shape is it? Write 1, 2 or 3.', '3'), pattern(['p', 'q', 'r', 'p', '?', 'r']), numbered(['p', 'r', 'q'], 'sm')]),

  // L36 Describes a Repeating Pattern's Rule - oral level
  ...([['2 shapes', ['p', 'q', 'p', 'q', 'p', 'q'], '2'], ['3 shapes', ['p', 'q', 'r', 'p', 'q', 'r'], '3']] as const).map(([name, row, answer]) =>
    layout('S3.19', `How many shapes repeat? (${name})`, 'pattern', 'single-number', [P(), Q(), ...(answer === '3' ? [R()] : [])],
      [ask('How many different shapes repeat in the pattern?', answer), pattern([...row])])),

  task('S3.19', 'Say the rule of a pattern', 'pattern', 'Show the pattern. Ask the child: "What repeats?"', 'the child names the part that repeats, for example "{{p_one}}, {{q_one}}".', [P(), Q()], [pattern(['p', 'q', 'p', 'q', 'p', 'q'])]),

  // L37 Describes 3D Solids in Own Words - oral level
  whichOne('S3.20', 'Which one can roll?', 'shape', 'Which one can roll',
    svg('flat', 'household/first-aid-box', 'school/pencil-box', 'household/refrigerator'), svg('ball', 'sports/football', 'toys/beach-ball', 'sports/basketball'), 2),
  whichOne('S3.20', 'Which one has corners?', 'shape', 'Which one has corners',
    shape('flat', 'cube', 'cuboid', 'pyramid'), shape('ball', 'sphere'), 1),

  task('S3.20', 'Tell me about a solid', 'shape', 'Give the child a {{s_one}}. Ask: "What can you tell me about it?"', 'the child says in their own words if it rolls, slides, or has corners.', [svg('s', 'sports/football', 'numbers-counting/dice', 'school/pencil-box')], [[pics('s', 1)]]),

  // L38 Traces Faces of 3D Objects - oral level
  ...([['Circle', ['cylinder', 'cone'], ['Square', 'Triangle', 'Rectangle']], ['Square', ['cube'], ['Circle', 'Triangle', 'Star']], ['Rectangle', ['cuboid'], ['Circle', 'Triangle', 'Star']]] as const)
    .map(([answer, solids, wrong]) => layout('S3.21', `Trace the bottom: ${answer.toLowerCase()}`, 'shape', 'mcq-4', [shape('solid', ...solids)],
      [[question('You trace around the flat bottom of a {{solid_one}}. Which shape do you get?')], [pics('solid', 1)], [mcq(answer, ...wrong)]])),
  choice('S3.21', 'Trace a coin', 'shape', 'You trace around a coin. Which shape do you get?', ['Circle', 'Square', 'Triangle', 'Rectangle']),

  task('S3.21', 'Trace a real object', 'shape', 'Give the child a {{s_one}} and paper. Ask the child to trace around the bottom.', 'the child holds it still, traces all the way round, and names the shape.', [svg('s', 'household/cup', 'school/pencil-box', 'numbers-counting/dice')], [[pics('s', 1)]]),

  // L39 Draws 2D Shapes Freehand
  layout('S3.22', 'Draw the shape', 'shape', 'single-number', [pick('s', 'circle', 'square', 'triangle', 'rectangle', 'star')],
    [[question('Draw a {{s}} in the box.', 8), { type: 'answerBox', span: 4, props: { label: '', answer: '{{s}}', boxes: 1, drawing: true } }]]),

  // L40 Compares Capacity of Two Vessels - oral level
  whichOne('S3.23', 'Which one holds more water?', 'comparison', 'Which one holds more water',
    svg('small', 'household/cup', 'household/spoon'), svg('big', 'household/bucket', 'household/matka'), 2),
  whichOne('S3.23', 'Which one holds less water?', 'comparison', 'Which one holds less water',
    svg('small', 'household/cup', 'household/spoon'), svg('big', 'household/bucket', 'household/cooking-pot'), 1),

  task('S3.23', 'Fill two pots', 'comparison', 'Give the child a {{a_one}} and a {{b_one}}. Ask which one holds more water.', 'the child pours from one to the other to find out, then says which holds more.', [svg('a', 'household/cup', 'household/jug'), svg('b', 'household/bucket', 'household/matka')], [[pics('a', 1, 6), pics('b', 1, 6)]]),

  // L41 Names Days of the Week & Months - oral level
  choice('S3.24', 'Day after Monday', 'calendar', 'Which day comes after Monday?', ['Tuesday', 'Friday', 'Sunday', 'Thursday']),
  choice('S3.24', 'Day before Friday', 'calendar', 'Which day comes before Friday?', ['Thursday', 'Monday', 'Saturday', 'Tuesday']),
  choice('S3.24', 'Day after Saturday', 'calendar', 'Which day comes after Saturday?', ['Sunday', 'Wednesday', 'Friday', 'Tuesday']),
  choice('S3.24', 'Days in a week', 'calendar', 'How many days are there in a week?', ['7', '5', '10', '12']),
  choice('S3.24', 'Month after January', 'calendar', 'Which month comes after January?', ['February', 'June', 'December', 'August']),
  choice('S3.24', 'First month', 'calendar', 'Which is the first month of the year?', ['January', 'March', 'July', 'December']),

  task('S3.24', 'Say the days and months', 'calendar', 'Ask the child to say the {{what}} in order.', 'every name said once, in the right order.', [pick('what', 'days of the week', 'months of the year')]),

  // L42 Solves Simple Number Riddles/Puzzles - oral level
  layout('S3.25', 'Number riddle', 'reasoning', 'single-number', [int('a', 1, 8)],
    [ask('I am a number. I am more than {{a}} and less than {{a + 2}}. Which number am I?', '{{a + 1}}')]),

  task('S3.25', 'A riddle aloud', 'reasoning', 'Say: "I have {{a}} sweets. I get {{b}} more. How many do I have?"', 'the child says {{a + b}}, with fingers or in their head.', [int('a', 2, 5), int('b', 1, 4)]),

  // L43 Concept of Zero
  layout('S4.12', 'Cross out all: zero left', 'counting', 'single-number', [int('n', 2, 6), things()],
    [ask('Cross out all {{n}} {{pic_many}}. How many {{pic_many}} are left?', '0'), [pics('pic', '{{n}}', 12, 'sm')]]),

  // L44 Ordinal Positions (1st-10th)
  ...[2, 3, 5].map(place => layout('S4.13', `Place from the left (${place})`, 'sequencing', 'single-number',
    [svg('t', 'transport/car', 'transport/bus', 'transport/truck'), svg('o', 'transport/bicycle', 'transport/scooter', 'transport/motorcycle')],
    [
      ask('Count from the left. In which place is the {{t_one}}? Write the number.', String(place)),
      [1, 2, 3, 4, 5, 6].map(i => pics(i === place ? 't' : 'o', 1, 2, 'sm', 1)),
    ])),

  // L45 Currency Recognition
  layout('S5.9', 'Which amount is more?', 'comparison', 'single-number',
    [pick('a', '1', '2', '5', '10', '20', '50'), pick('b', '1', '2', '5', '10', '20', '50')],
    [ask('Which is more money, Rs {{a}} or Rs {{b}}? Write the bigger amount.', '{{max(a, b)}}')], ['a != b']),

  // L46 Spatial Vocabulary
  ...([['Above', ['animals/cat', 'birds/parrot', 'fruits/apple', 'sports/football']], ['Below', ['animals/cat', 'school/school-bag', 'sports/football', 'household/bucket']]] as const).map(([where, drawings]) =>
    layout('S5.13', `${where} the table`, 'vocabulary', 'mcq-4', [svg('thing', ...drawings), svg('table', 'household/table')], [
      [question('Where is the {{thing_one}}?')],
      ...(where === 'Above' ? [[pics('thing', 1)], [pics('table', 1)]] : [[pics('table', 1)], [pics('thing', 1)]]),
      [mcq(`${where} the table`, `${where === 'Above' ? 'Below' : 'Above'} the table`, 'Beside the table')],
    ])),
];

// ---------------------------------------------------------------- Class 1, levels 47-60

const sides = (drawing: string, n: number) => layout('S3.9', `Sides of a ${drawing}`, 'shape', 'single-number', [shape('s', drawing)],
  [[question('How many sides does a {{s_one}} have?', 7), pics('s', 1, 3, 'lg', 1), box(String(n))]]);
const solid = (drawing: string, part: 'flat faces' | 'corners', n: number) => layout('S4.8', `${part === 'corners' ? 'Corners' : 'Flat faces'} of a ${drawing}`, 'shape', 'single-number', [shape('s', drawing)],
  [[question(`How many ${part} does a {{s_one}} have?`, 7), pics('s', 1, 3, 'lg', 1), box(String(n))]]);

const class1: LevelLayout[] = [
  // L47 Abstract Numeral Comparison
  ...(['bigger', 'smaller'] as const).map(word => layout('S4.1', `Which number is ${word}?`, 'comparison', 'single-number', [int('a', 1, 20), int('b', 1, 20)],
    [ask(`Which number is ${word}, {{a}} or {{b}}?`, word === 'bigger' ? '{{max(a, b)}}' : '{{min(a, b)}}')], ['abs(a - b) >= 4'])),

  // L48 Close Numeral Comparison
  ...(['bigger', 'smaller'] as const).map(word => layout('S4.2', `Close numbers: which is ${word}?`, 'comparison', 'single-number', [int('a', 2, 50), int('b', 2, 50)],
    [ask(`Which number is ${word}, {{a}} or {{b}}?`, word === 'bigger' ? '{{max(a, b)}}' : '{{min(a, b)}}')], ['a != b && abs(a - b) <= 2'])),

  // L49 Counting Objects to 20
  layout('S4.3', 'Count up to 20', 'counting', 'single-number', [int('n', 11, 20), things()],
    [ask('How many {{pic_many}} are there? Write the number.', '{{n}}'), [pics('pic', '{{n}}', 12, 'sm', 10)]]),

  // L50 Reading & Writing Numerals to 99
  layout('S4.4', 'Write the number in digits', 'counting', 'single-number', [int('n', 21, 99)],
    [ask('Write the number {{words(n)}} in digits.', '{{n}}')]),
  layout('S4.4', 'Choose the number name', 'counting', 'mcq-4', [int('t', 2, 9), int('o', 2, 9)],
    [[question('How do you say the number {{t * 10 + o}}?')], [mcq('{{words(t * 10 + o)}}', '{{words(o * 10 + t)}}', '{{words(t * 10)}}', '{{words(o + 10)}}')]], ['t != o']),

  // L51 Tens and Ones
  layout('S4.5', 'How many tens and ones?', 'operation', 'single-number', [int('t', 1, 9), int('o', 0, 9)],
    [[question('How many tens and how many ones are there in {{t * 10 + o}}?')], [box('{{t}}', 6, 'Tens'), box('{{o}}', 6, 'Ones')]]),
  layout('S4.5', 'Make the number', 'operation', 'single-number', [int('t', 2, 9), int('o', 2, 9)],
    [ask('Which number has {{t}} tens and {{o}} ones?', '{{t * 10 + o}}')]),

  // L52 Single-Digit Addition
  layout('S4.6', 'Add two small numbers', 'operation', 'single-number', [int('a', 1, 9), int('b', 1, 9)],
    [ask('Add: {{a}} + {{b}} = ?', '{{a + b}}')]),

  // L53 Single-Digit Subtraction
  layout('S4.7', 'Subtract a small number', 'operation', 'single-number', [int('a', 2, 9), int('b', 1, 8)],
    [ask('Subtract: {{a}} - {{b}} = ?', '{{a - b}}')], ['a > b']),

  // L54 3D Shape Properties
  solid('cube', 'flat faces', 6), solid('cuboid', 'flat faces', 6), solid('cylinder', 'flat faces', 2), solid('cone', 'flat faces', 1),
  solid('cube', 'corners', 8), solid('sphere', 'corners', 0),

  task('S4.8', 'Feel a solid', 'shape', 'Give the child a box. Ask: "How many flat faces can you touch? How many corners?"', 'the child turns the box, counts 6 faces and 8 corners, and counts none twice.'),

  // L55 2D Shape Identification & Properties (Named Shapes)
  sides('triangle', 3), sides('square', 4), sides('rectangle', 4), sides('pentagon', 5), sides('hexagon', 6),
  ...([['Circle', 'Square', 'Triangle', 'Oval'], ['Triangle', 'Circle', 'Square', 'Rectangle'], ['Rectangle', 'Circle', 'Triangle', 'Star']] as [string, ...string[]][])
    .map(options => choice('S3.9', `Name the ${options[0].toLowerCase()}`, 'shape', 'What is the name of the shape below?', options, { drawing: `shapes-colors/${options[0].toLowerCase()}`, count: 1 })),

  // L56 Non-Standard Length Estimation. One small picture is as wide as one of the 12 columns.
  ...[5, 6, 7, 8].map(n => layout('S4.9', `Measure the line (${n} long)`, 'comparison', 'single-number', [svg('unit', 'flowers-plants/leaf', 'household/key', 'stationery/crayon')],
    [
      ask('The {{unit_many}} measure the line. How many {{unit_many}} long is the line?', String(n)),
      [{ type: 'divider', span: n, props: {} }],
      [pics('unit', n, 12, 'sm', 10)],
    ])),

  task('S4.9', 'Measure with hand spans', 'comparison', 'Ask the child to guess how many hand spans long the {{what}} is, then measure.', 'hand spans placed end to end, with no gaps, and a guess close to the count.', [pick('what', 'table', 'bench', 'mat', 'door')]),

  // L57 Non-Standard Capacity Estimation
  layout('S4.10', 'Which one fills more cups?', 'comparison', 'single-number',
    [int('a', 2, 9), int('b', 2, 9), svg('v1', 'household/jug', 'household/matka'), svg('v2', 'household/kettle', 'household/cooking-pot')],
    [
      ask('The {{v1_one}} fills {{a}} cups. The {{v2_one}} fills {{b}} cups. Which holds more? Write 1 or 2.', '{{1 + (b > a)}}'),
      numbered(['v1', 'v2'], 'md'),
    ], ['a != b']),

  task('S4.10', 'Measure with cups', 'comparison', 'Ask the child to guess how many cups fill the {{v_one}}, then fill it.', 'full cups every time, counted one by one, and a guess close to the count.', [svg('v', 'household/jug', 'household/cooking-pot', 'household/bucket')], [[pics('v', 1)]]),

  // L58 3-Item Pattern Completion
  ...([['end', ['p', 'q', 'r', 'p', 'q', '?'], ['q', 'r', 'p'], '2'], ['middle', ['q', 'r', 'p', 'q', '?', 'p'], ['p', 'q', 'r'], '3']] as const)
    .map(([where, row, options, answer]) => layout('S4.11', `Complete a 3-shape pattern (${where})`, 'pattern', 'single-number', [P(), Q(), R()],
      [ask('Which shape completes the pattern? Write 1, 2 or 3.', answer), pattern([...row]), numbered([...options], 'sm')])),

  // L59 Informal Number Line (0-20)
  layout('S4.14', 'Jump on the number line', 'sequencing', 'single-number', [pick('s', '0', '10'), int('j', 0, 5), calc('a', 's + j'), int('b', 2, 5)],
    [
      ask('Start at {{a}}. Jump {{b}} steps forward. Which number do you reach?', '{{a + b}}'),
      [{ type: 'divider', span: 12, props: { from: '{{s}}', to: '{{s + 10}}' } }],
    ]),

  // L60 Advanced Shape Composition
  choice('S4.15', 'Join 4 squares', 'shape', 'You join 4 squares in 2 rows of 2. Which shape do you get?', ['Big square', 'Circle', 'Triangle', 'Star'], { drawing: 'shapes-colors/square', count: 4 }),
  choice('S4.15', 'Join 6 triangles', 'shape', 'You join 6 equal triangles around one point. Which shape do you get?', ['Hexagon', 'Circle', 'Square', 'Star'], { drawing: 'shapes-colors/triangle', count: 6 }),
  choice('S4.15', 'Cut a hexagon', 'shape', 'You cut a hexagon from one corner to the opposite corner. What do you get?', ['2 trapeziums', '2 circles', '2 squares', '2 stars'], { drawing: 'shapes-colors/hexagon', count: 1 }),
  choice('S4.15', 'Cut a rectangle', 'shape', 'You cut a rectangle from one corner to the opposite corner. What do you get?', ['2 triangles', '2 circles', '2 squares', '2 stars'], { drawing: 'shapes-colors/rectangle', count: 1 }),
  choice('S4.15', 'Join 2 triangles', 'shape', 'You join 2 equal triangles along one side. Which shape do you get?', ['Diamond', 'Circle', 'Square', 'Hexagon'], { drawing: 'shapes-colors/triangle', count: 2 }),
];

export const LEVEL_LAYOUTS: LevelLayout[] = [...earlyLayouts, ...balvatika, ...class1, ...olderLayouts];

/** Levels with a task for the teacher. */
export const ORAL_LEVELS: number[] = [...new Set(LEVEL_LAYOUTS.filter(l => l.answerFormat === 'observed').map(l => getLevelForConcept(l.conceptId)!.levelNumber))];
