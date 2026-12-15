/**
 * Ready-made layouts for levels 61 to 109 (Classes 2 to 4). The house rules are
 * in levelLayouts.ts. Wrong options are mistakes children really make, such as
 * swapping the digits, not random numbers.
 */

import {
  ask, askWide, blanks, box, calc, choice, column, figure, int, layout, mcq, pick, pics, question, shape, shareable, svg, task, text, things, tick, words,
  type LevelLayout,
} from './layoutForms';
import type { LayoutVariable } from '../types/layoutTemplate';

const digit = (name: string, min = 1, max = 9) => int(name, min, max);
/** Three or more boxes, each with its label. */
const labelled = (...parts: [label: string, answer: string][]) => parts.map(([label, answer]) => box(answer, 12 / parts.length, label));

// ---------------------------------------------------------------- Class 2, levels 61-77

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const class2: LevelLayout[] = [
  // L61 Reading & Writing 3-Digit Numbers
  words('S5.1', 'Write a 3-digit number', 'counting', 'Write the number {{words(n)}} in digits.', '{{n}}', [int('n', 101, 999)]),
  layout('S5.1', 'Choose the 3-digit number name', 'counting', 'mcq-4', [digit('h'), digit('t', 2), digit('o', 2)], [
    [question('Which number is {{words(h * 100 + t * 10 + o)}}?')],
    [mcq('{{h * 100 + t * 10 + o}}', '{{h * 100 + o * 10 + t}}', '{{t * 100 + h * 10 + o}}', '{{o * 100 + t * 10 + h}}')],
  ], ['h != t && t != o && h != o']),

  // L62 Tens as Bundles/Groups
  layout('S5.2', 'Count tens and ones', 'operation', 'single-number', [digit('t', 2), int('o', 0, 9)], [
    ask('Each long bar is 10. What number do the blocks show?', '{{t * 10 + o}}'), [figure('blocks', '0, {{t}}, {{o}}')],
  ]),
  layout('S5.2', 'Bundles of ten sticks', 'operation', 'single-number', [digit('t', 2), digit('o')],
    [ask('Ali has {{t}} bundles of 10 sticks and {{o}} loose sticks. How many sticks does Ali have altogether?', '{{t * 10 + o}}')]),

  // L63 Flexible 2-Digit Decomposition
  layout('S5.3', 'One ten less', 'operation', 'fill-blanks', [digit('t', 3), int('o', 1, 8)],
    [[question('Write the missing number of ones.')], [blanks('{{t * 10 + o}} = {{t - 1}} tens and __ ones', '{{10 + o}}')]]),
  layout('S5.3', 'Break a number in two', 'operation', 'fill-blanks', [int('n', 30, 99), int('a', 11, 80)],
    [[question('Write the missing number.')], [blanks('{{n}} = {{a}} + __', '{{n - a}}')]], ['n - a >= 10 && a % 10 != 0']),

  // L64 2-Digit Addition with Regrouping
  column('S5.4', 'Add in columns (2 digits)', '+', [int('a', 15, 79), int('b', 15, 79)], ['a % 10 + b % 10 >= 10 && a + b <= 99']),
  words('S5.4', 'Addition story (2 digits)', 'operation', 'A bus has {{a}} people. {{b}} more people get in. How many people are in the bus now?', '{{a + b}}', [int('a', 15, 49), int('b', 15, 39)], ['a % 10 + b % 10 >= 10']),

  // L65 2-Digit Subtraction with Regrouping
  column('S5.5', 'Subtract in columns (2 digits)', '-', [int('a', 31, 98), int('b', 12, 79)], ['a % 10 < b % 10 && a - b >= 5']),
  words('S5.5', 'Subtraction story (2 digits)', 'operation', 'A shop has {{a}} kites. It sells {{b}} kites. How many kites are left?', '{{a - b}}', [int('a', 31, 98), int('b', 12, 79)], ['a % 10 < b % 10 && a - b >= 5']),

  // L66 Multiplication as Repeated Addition
  layout('S5.6', 'Equal groups', 'operation', 'single-number', [int('g', 2, 4), int('n', 2, 5), things()], [
    ask('There are {{g}} rows with {{n}} {{pic_many}} in each row. How many {{pic_many}} are there?', '{{g * n}}'),
    ...[1, 2, 3, 4].map(i => [pics('pic', `{{(g >= ${i}) * n}}`, 12, 'sm')]),
  ]),
  layout('S5.6', 'Adding again and again', 'operation', 'fill-blanks', [int('n', 2, 9)],
    [[question('Adding the same number again and again is multiplying. Write the missing number.')], [blanks('{{n}} + {{n}} + {{n}} + {{n}} = __ \u00d7 {{n}}', '4')]]),

  // L67 Division as Equal Sharing
  layout('S5.7', 'Share between children', 'operation', 'single-number', [int('p', 2, 5), int('s', 2, 5), shareable()], [
    ask('{{p}} children share {{p * s}} {{pic_many}} equally. How many {{pic_many}} does each child get?', '{{s}}'), [pics('pic', '{{p * s}}', 12, 'sm')],
  ], ['p * s <= 20']),
  layout('S5.7', 'Pack equal bags', 'operation', 'single-number', [int('p', 2, 5), int('s', 3, 9)],
    [ask('Rina puts {{p * s}} apples equally in {{p}} bags. How many apples are in each bag?', '{{s}}')]),

  // L68 Multiplication Tables (2, 3, 4, 5, 10)
  words('S5.8', 'Tables of 2, 3, 4, 5 and 10', 'operation', 'Multiply: {{a}} \u00d7 {{b}} = ?', '{{a * b}}', [pick('a', '2', '3', '4', '5', '10'), int('b', 2, 10)]),
  words('S5.8', 'A table story', 'operation', 'One hand has 5 fingers. How many fingers do {{b}} hands have?', '{{5 * b}}', [int('b', 3, 9)]),

  // L69 Informal Fractions (Folding)
  choice('S5.10', 'Fold once', 'shape', 'You fold a paper once in the middle. How many equal parts do you get?', ['2', '1', '3', '4']),
  choice('S5.10', 'Fold twice', 'shape', 'You fold a paper in half, then in half again. How many equal parts do you get?', ['4', '2', '3', '6']),
  ...([['Half', '1, 2'], ['Quarter', '1, 4']] as const).flatMap(([name, values]) => (['circle', 'bar'] as const).map(form =>
    layout('S5.10', `How much is shaded? (${name.toLowerCase()}, ${form})`, 'shape', 'mcq-4', [], [
      [question('How much of the shape is shaded?')], [figure('fraction', `${values}, ${form}`)],
      [mcq(name, ...['Half', 'Quarter', 'All of it', 'None of it'].filter(x => x !== name))],
    ]))),

  // L70 Uniform Non-Standard Measurement
  task('S5.11', 'Measure with one kind of thing', 'comparison', 'Ask the child to measure the {{what}} with pencils of the same length.', 'pencils placed end to end, no gaps, no overlaps, and the right count.', [pick('what', 'table', 'bench', 'mat', 'blackboard')]),
  words('S5.11', 'How much longer?', 'comparison', 'A table is {{a}} hand spans long. A bench is {{b}} hand spans long. How many hand spans longer is the bench?', '{{b - a}}', [int('a', 4, 8), int('b', 7, 15)], ['b - a >= 2']),
  ...[4, 6, 9].map(n => layout('S5.11', `Measure the line in ${n} units`, 'comparison', 'single-number', [svg('unit', 'stationery/crayon', 'household/key', 'flowers-plants/leaf')], [
    ask('How many {{unit_many}} long is the line?', String(n)), [{ type: 'divider', span: n, props: {} }], [pics('unit', n, 12, 'sm', 10)],
  ])),

  // L71 2D Shape Set Identification
  tick('S5.12', 'Shape with the most sides', 'shape', 'Tick the {{a_one}}.', [shape('a', 'pentagon', 'hexagon', 'octagon'), shape('b', 'square', 'rectangle'), shape('c', 'triangle'), shape('d', 'circle', 'oval')], [['a'], ['b'], ['c'], ['d']]),
  ...([['3', 'triangle', ['square', 'pentagon', 'circle']], ['5', 'pentagon', ['triangle', 'hexagon', 'rectangle']], ['6', 'hexagon', ['square', 'pentagon', 'triangle']]] as const).map(([n, right, wrong]) =>
    tick('S5.12', `Which shape has ${n} sides?`, 'shape', `Which shape has ${n} sides? Tick it.`, [shape('a', right), ...wrong.map((w, i) => shape('bcd'[i], w))], [['a'], ['b'], ['c'], ['d']])),
  choice('S5.12', 'Square and rectangle', 'shape', 'Which shape has 4 sides, all of the same length?', ['Square', 'Rectangle', 'Triangle', 'Circle']),
  task('S5.12', 'Name shapes around you', 'shape', 'Ask the child to find a {{s}} in the classroom.', 'the child points to a real {{s}} and says how they know.', [pick('s', 'circle', 'square', 'rectangle', 'triangle')]),

  // L72 Calendar Reading
  ...[0, 2, 4].map(d => layout('S5.14', `First ${WEEKDAYS[d]} of the month`, 'calendar', 'single-number', [int('s', 0, 6), pick('days', '30', '31')], [
    ask(`Look at the calendar. What is the date of the first ${WEEKDAYS[d]}?`, `{{(${d} - s + 7) % 7 + 1}}`), [figure('calendar', '{{s}}, {{days}}')],
  ])),
  layout('S5.14', 'Days in the month', 'calendar', 'single-number', [int('s', 0, 6), pick('days', '28', '30', '31')], [
    ask('Look at the calendar. How many days are there in the month?', '{{days}}'), [figure('calendar', '{{s}}, {{days}}')],
  ]),
  choice('S5.14', 'Month after June', 'calendar', 'Which month comes after June?', ['July', 'May', 'August', 'January']),
  choice('S5.14', 'Months in a year', 'calendar', 'How many months are there in a year?', ['12', '7', '10', '30']),

  // L73 Data Handling (Sorting & Tallies)
  layout('S5.15', 'Read the tally marks', 'counting', 'single-number', [int('n', 4, 19)], [ask('Count the tally marks. Write the number.', '{{n}}'), [figure('tally', '{{n}}')]]),
  layout('S5.15', 'Compare two tallies', 'comparison', 'single-number', [int('a', 6, 14), int('b', 3, 12)], [
    ask('The tally shows cats and dogs. How many more cats are there than dogs?', '{{a - b}}'),
    [text('Cats', 2), figure('tally', '{{a}}', 10)], [text('Dogs', 2), figure('tally', '{{b}}', 10)],
  ], ['a >= b + 2']),
  layout('S5.15', 'Sort and count', 'counting', 'single-number', [int('a', 2, 5), int('b', 1, 4), int('c', 1, 4), svg('x', 'fruits/apple', 'fruits/mango'), svg('y', 'transport/car', 'transport/bus')], [
    [question('How many {{x_many}} are there? How many {{y_many}} are there?')],
    [pics('x', '{{a}}', 6, 'sm', 5), pics('y', '{{b}}', 6, 'sm', 5)], [pics('y', '{{c}}', 6, 'sm', 5)],
    [box('{{a}}', 6, '{{x_many}}'), box('{{b + c}}', 6, '{{y_many}}')],
  ]),

  // L74 Number Patterns & Sequences
  layout('S5.16', 'Pattern going up', 'pattern', 'fill-blanks', [int('a', 1, 40), int('d', 2, 6)], [[question('Find the pattern. Write the next number.')], [blanks('{{a}}, {{a + d}}, {{a + 2 * d}}, {{a + 3 * d}}, __', '{{a + 4 * d}}')]]),
  layout('S5.16', 'Pattern going down', 'pattern', 'fill-blanks', [int('a', 40, 99), int('d', 2, 6)], [[question('The numbers get smaller. Write the next number.')], [blanks('{{a}}, {{a - d}}, {{a - 2 * d}}, {{a - 3 * d}}, __', '{{a - 4 * d}}')]]),

  // L75 Zero as a Placeholder
  words('S5.17', 'A number with zero ones or tens', 'operation', 'Write the number with {{h}} hundreds, 0 tens and {{o}} ones.', '{{h * 100 + o}}', [digit('h', 2), digit('o', 2)]),
  layout('S5.17', 'What zero means', 'operation', 'mcq-4', [digit('h'), digit('o')], [
    [question('What does the 0 in {{h * 100 + o}} tell you?')], [mcq('No tens', 'No ones', 'No hundreds', 'Ten tens')],
  ]),

  // L76 Extended Number Line (0-100)
  layout('S5.18', 'Jump in tens', 'sequencing', 'single-number', [int('t', 0, 6), int('j', 2, 3)], [
    ask('Start at {{t * 10}}. Jump {{j}} steps of 10 forward. Which number do you reach?', '{{(t + j) * 10}}'), [{ type: 'divider', span: 12, props: { from: '0', to: '100', step: '10' } }],
  ]),
  layout('S5.18', 'Which ten is closer?', 'comparison', 'single-number', [int('t', 1, 8), pick('o', '1', '2', '3', '7', '8', '9'), calc('n', 't * 10 + o')], [
    ask('Is {{n}} closer to {{t * 10}} or to {{t * 10 + 10}}?', '{{(t + (o > 5)) * 10}}'), [{ type: 'divider', span: 12, props: { from: '0', to: '100', step: '10' } }],
  ]),

  // L77 Skip Counting (2s, 5s, 10s)
  ...[2, 5, 10].map(d => layout('S5.19', `Count in ${d}s`, 'sequencing', 'fill-blanks', [int('k', 1, 9)],
    [[question(`Count in ${d}s. Write the missing numbers.`)], [blanks(`{{k * ${d}}}, {{k * ${d} + ${d}}}, __ , __ , {{k * ${d} + ${4 * d}}}`, `{{k * ${d} + ${2 * d}}}`, `{{k * ${d} + ${3 * d}}}`)]])),
];

// ---------------------------------------------------------------- Class 3, levels 78-91

const unit = (name: string, t: string, right: string, ...wrong: string[]) => choice('S6.8', name, 'vocabulary', t, [right, ...wrong]);
const clock = (conceptId: string, name: string, minute: string, variables: LayoutVariable[], right: string, ...wrong: string[]) =>
  layout(conceptId, name, 'calendar', 'mcq-4', [int('h', 1, 12), ...variables], [[question('What time does the clock show?')], [figure('clock', `{{h}}, ${minute}`)], [mcq(right, ...wrong)]]);
const bars = (a: string, b: string, c: string) => figure('bars', `${a}, {{a}}, ${b}, {{b}}, ${c}, {{c}}`);

const class3: LevelLayout[] = [
  // L78 3-Digit Place Value & Expanded Form
  layout('S6.1', 'Read the blocks', 'operation', 'single-number', [int('h', 1, 3), digit('t'), digit('o')], [askWide('What number do the blocks show?', '{{h * 100 + t * 10 + o}}'), [figure('blocks', '{{h}}, {{t}}, {{o}}')]]),
  layout('S6.1', 'Hundreds, tens and ones', 'operation', 'single-number', [digit('h'), digit('t', 0), digit('o', 0)], [
    [question('How many hundreds, tens and ones are in {{h * 100 + t * 10 + o}}?')], labelled(['H', '{{h}}'], ['T', '{{t}}'], ['O', '{{o}}']),
  ]),
  layout('S6.1', 'Expanded form', 'operation', 'fill-blanks', [digit('h'), digit('t'), digit('o')], [
    [question('Write the missing number.')], [blanks('{{h * 100 + t * 10 + o}} = {{h * 100}} + __ + {{o}}', '{{t * 10}}')],
  ]),

  // L79 Flexible 3-Digit Decomposition
  layout('S6.2', 'One hundred less', 'operation', 'fill-blanks', [digit('h', 2), int('t', 1, 8)], [[question('Write the missing number of tens.')], [blanks('{{h * 100 + t * 10}} = {{h - 1}} hundreds and __ tens', '{{10 + t}}')]]),
  layout('S6.2', 'All in tens', 'operation', 'fill-blanks', [digit('h'), digit('t')], [[question('Write the missing number of tens.')], [blanks('{{h * 100 + t * 10}} = __ tens', '{{h * 10 + t}}')]]),

  // L80 3-Digit Comparison & Ordering
  ...(['biggest', 'smallest'] as const).map(w => words('S6.3', `The ${w} of three`, 'comparison', `Which number is the ${w}: {{a}}, {{b}} or {{c}}?`, w === 'biggest' ? '{{max(a, b, c)}}' : '{{min(a, b, c)}}',
    [int('a', 101, 999), int('b', 101, 999), int('c', 101, 999)], ['a != b && b != c && a != c && abs(a - b) <= 120 && abs(b - c) <= 120'])),
  layout('S6.3', 'Put in order', 'comparison', 'arrange', [int('a', 101, 999), int('b', 101, 999), int('c', 101, 999), int('d', 101, 999)], [
    [question('Write the numbers in order, from the smallest to the biggest.')], [{ type: 'arrange', span: 12, props: { items: ['{{a}}', '{{b}}', '{{c}}', '{{d}}'], order: 'asc' } }],
  ], ['a != b && a != c && a != d && b != c && b != d && c != d']),

  // L81 Reading & Writing 4-Digit Numbers
  words('S6.4', 'Write a 4-digit number', 'counting', 'Write the number {{words(n)}} in digits.', '{{n}}', [int('n', 1001, 9999)]),
  words('S6.4', 'Just after', 'sequencing', 'Which number comes just after {{n}}?', '{{n + 1}}', [int('k', 10, 98), calc('n', 'k * 100 + 99')]),

  // L82 3-Digit Addition & Subtraction Problems
  column('S6.5', 'Add in columns (3 digits)', '+', [int('a', 125, 699), int('b', 125, 699)], ['a % 10 + b % 10 >= 10 && a + b <= 999']),
  column('S6.5', 'Subtract in columns (3 digits)', '-', [int('a', 301, 999), int('b', 112, 799)], ['a % 10 < b % 10 && a - b >= 20']),
  words('S6.5', 'School story: add', 'operation', 'A school has {{a}} girls and {{b}} boys. How many children are in the school?', '{{a + b}}', [int('a', 125, 480), int('b', 125, 480)], ['a % 10 + b % 10 >= 10']),
  words('S6.5', 'Library story: subtract', 'operation', 'A library has {{a}} books. Children borrow {{b}} books. How many books are left?', '{{a - b}}', [int('a', 301, 999), int('b', 112, 799)], ['a % 10 < b % 10 && a - b >= 20']),

  // L83 Full Multiplication Tables (2-10)
  words('S6.6', 'Tables of 2 to 10', 'operation', 'Multiply: {{a}} \u00d7 {{b}} = ?', '{{a * b}}', [int('a', 2, 10), int('b', 2, 10)]),
  layout('S6.6', 'Missing number in a table', 'operation', 'fill-blanks', [int('a', 3, 10), int('b', 2, 10)], [[question('Write the missing number.')], [blanks('{{a}} \u00d7 __ = {{a * b}}', '{{b}}')]]),

  // L84 Division Facts & Inverse Relation
  layout('S6.7', 'Divide', 'operation', 'single-number', [int('a', 2, 10), int('b', 2, 10)], [ask('Divide: {{a * b}} \u00f7 {{a}} = ?', '{{b}}')]),
  layout('S6.7', 'From multiplying to dividing', 'operation', 'single-number', [int('a', 3, 10), int('b', 3, 10)], [ask('{{a}} \u00d7 {{b}} = {{a * b}}. So what is {{a * b}} \u00f7 {{b}}?', '{{a}}')], ['a != b']),

  // L85 Standard Measurement Units
  unit('Unit for a pencil', 'Which unit do you use to measure the length of a pencil?', 'Centimetre', 'Kilometre', 'Litre', 'Kilogram'),
  unit('Unit for a road', 'Which unit do you use to measure a road between two cities?', 'Kilometre', 'Centimetre', 'Litre', 'Gram'),
  unit('Unit for rice', 'Which unit do you use to weigh a bag of rice?', 'Kilogram', 'Metre', 'Litre', 'Centimetre'),
  unit('Unit for water', 'Which unit do you use to measure the water in a bucket?', 'Litre', 'Metre', 'Kilogram', 'Kilometre'),
  layout('S6.8', 'Metres or centimetres', 'comparison', 'mcq-4', [int('a', 2, 9), int('b', 20, 95)], [[question('Which is longer, {{a}} metres or {{b}} centimetres?')], [mcq('{{a}} metres', '{{b}} centimetres', 'Both are the same')]]),
  task('S6.8', 'Measure with a scale', 'comparison', 'Ask the child to measure the {{what}} with a scale and say the length.', 'the child starts at 0, not at 1, and says centimetres.', [pick('what', 'notebook', 'pencil', 'eraser', 'pencil box')]),

  // L86 Relating 2D Faces to 3D Solids
  ...([['cube', 'Square', ['Circle', 'Triangle', 'Rectangle']], ['cylinder', 'Circle', ['Square', 'Triangle', 'Star']], ['cuboid', 'Rectangle', ['Circle', 'Triangle', 'Star']]] as const).map(([solid, right, wrong]) =>
    layout('S6.9', `Flat face of a ${solid}`, 'shape', 'mcq-4', [shape('s', solid)], [[question('What shape is the flat face of a {{s_one}}?')], [pics('s', 1, 12, 'lg')], [mcq(right, ...wrong)]])),
  tick('S6.9', 'Six square faces', 'shape', 'Which solid has 6 equal square faces? Tick it.', [shape('a', 'cube'), shape('b', 'cylinder'), shape('c', 'cone'), shape('d', 'sphere')], [['a'], ['b'], ['c'], ['d']]),
  task('S6.9', 'Match faces to solids', 'shape', 'Give the child a box and a tin. Ask: "Which shapes can you draw by tracing them?"', 'rectangle or square from the box, circle from the tin.'),

  // L87 Telling Time (Hours & Half-Hours)
  clock('S6.10', 'Read the clock: full hours', '0', [], '{{h}}:00', '{{h}}:30', '{{h % 12 + 1}}:00', '{{(h + 5) % 12 + 1}}:00'),
  clock('S6.10', 'Read the clock: half hours', '30', [], '{{h}}:30', '{{h}}:00', '{{h % 12 + 1}}:30', '{{(h + 5) % 12 + 1}}:30'),
  layout('S6.10', 'One hour later', 'calendar', 'mcq-4', [int('h', 1, 10)], [[question('The time is {{h}}:30. What time will it be after 1 hour?')], [mcq('{{h + 1}}:30', '{{h}}:30', '{{h + 1}}:00', '{{h + 2}}:30')]]),

  // L88 Money Arithmetic
  words('S6.11', 'Total cost', 'operation', 'A pen costs Rs {{a}}. A notebook costs Rs {{b}}. How many rupees do both cost together?', '{{a + b}}', [int('a', 8, 45), int('b', 18, 95)]),
  words('S6.11', 'Money back', 'operation', 'A toy costs Rs {{a}}. You give Rs {{g}}. How many rupees do you get back?', '{{g - a}}', [int('a', 21, 95), pick('g', '50', '100')], ['g > a && a % 10 != 0']),

  // L89 Formal Fractions (Half/Quarter)
  ...([['1/2', '1, 2', ['1/4', '3/4', '2/1']], ['1/4', '1, 4', ['1/2', '3/4', '4/1']], ['3/4', '3, 4', ['1/4', '1/2', '4/3']]] as [string, string, string[]][]).flatMap(([right, values, wrong]) => (['circle', 'bar'] as const).map(form =>
    layout('S6.12', `Fraction shaded: ${right} (${form})`, 'shape', 'mcq-4', [], [
      [question('Which fraction of the shape is shaded?')], [figure('fraction', `${values}, ${form}`)], [mcq(right, ...wrong)],
    ]))),
  layout('S6.12', 'Half of a group', 'operation', 'single-number', [int('k', 2, 9), things()], [ask('What is half of {{2 * k}} {{pic_many}}?', '{{k}}'), [pics('pic', '{{2 * k}}', 12, 'sm')]]),
  layout('S6.12', 'A quarter of a group', 'operation', 'single-number', [int('k', 2, 5), things()], [ask('What is a quarter of {{4 * k}} {{pic_many}}?', '{{k}}'), [pics('pic', '{{4 * k}}', 12, 'sm')]]),

  // L90 Pattern Rules & Generalization
  layout('S6.13', 'Name the rule', 'pattern', 'mcq-4', [int('a', 2, 30), int('d', 3, 9)], [
    [question('What is the rule: {{a}}, {{a + d}}, {{a + 2 * d}}, {{a + 3 * d}}?')], [mcq('Add {{d}}', 'Add {{d + 1}}', 'Subtract {{d}}', 'Multiply by 2')],
  ], ['a != d']),
  layout('S6.13', 'Number machine', 'pattern', 'single-number', [int('a', 5, 40), int('d', 3, 9), int('x', 5, 60)], [
    ask('A machine turns {{a}} into {{a + d}}. It always adds the same number. What does it turn {{x}} into?', '{{x + d}}'),
  ], ['x != a && x != a + d']),

  // L91 Data Handling (Pictographs & Bar Graphs)
  layout('S6.14', 'Read a picture graph', 'comparison', 'single-number', [int('a', 4, 9), int('b', 1, 7), int('c', 1, 9), svg('x', 'fruits/apple'), svg('y', 'fruits/mango'), svg('z', 'fruits/pear')], [
    ask('The graph shows fruits sold. How many more apples than mangoes were sold?', '{{a - b}}'),
    ...(['x', 'y', 'z'] as const).map((v, i) => [text(['Apples', 'Mangoes', 'Pears'][i], 3), pics(v, `{{${'abc'[i]}}}`, 9, 'sm', 10)]),
  ], ['a >= b + 2']),
  layout('S6.14', 'Read one bar', 'counting', 'single-number', [int('a', 1, 10), int('b', 1, 10), int('c', 1, 10)], [ask('The graph shows pets. How many cats are there?', '{{b}}'), [bars('Dogs', 'Cats', 'Birds')]]),
  layout('S6.14', 'Compare two bars', 'comparison', 'single-number', [int('a', 4, 10), int('b', 1, 8), int('c', 1, 10)], [ask('The graph shows pets. How many more dogs are there than cats?', '{{a - b}}'), [bars('Dogs', 'Cats', 'Birds')]], ['a >= b + 2']),
];

// ---------------------------------------------------------------- Class 4, levels 92-109

const convert = (name: string, big: string, small: string, size: number) => layout('S7.7', name, 'operation', 'fill-blanks', [int('a', 2, 9)],
  [[question('Write the missing number.')], [blanks(`{{a}} ${big} = __ ${small}`, `{{a * ${size}}}`)]]);

const class4: LevelLayout[] = [
  // L92 4-Digit & 5-Digit Place Value
  layout('S7.1', 'Value of a digit', 'operation', 'mcq-4', [digit('a', 1, 4), digit('b', 5), digit('c', 1, 4), digit('d', 1, 4), digit('e', 1, 4)], [
    [question('What is the value of {{b}} in {{a * 10000 + b * 1000 + c * 100 + d * 10 + e}}?')], [mcq('{{b * 1000}}', '{{b * 100}}', '{{b * 10000}}', '{{b}}')],
  ]),
  layout('S7.1', 'Expanded form (4 digits)', 'operation', 'fill-blanks', [digit('a'), digit('b'), digit('c'), digit('d')], [
    [question('Write the missing number.')], [blanks('{{a * 1000 + b * 100 + c * 10 + d}} = {{a * 1000}} + __ + {{c * 10}} + {{d}}', '{{b * 100}}')],
  ]),
  words('S7.1', 'Write a 5-digit number', 'counting', 'Write the number {{words(n)}} in digits.', '{{n}}', [int('k', 11, 99), int('r', 1, 9), calc('n', 'k * 1000 + r * 100')]),

  // L93 Large Number Operations & Regrouping
  column('S7.2', 'Add in columns (4 digits)', '+', [int('a', 1125, 6999), int('b', 1125, 6999)], ['a % 10 + b % 10 >= 10 && a + b <= 9999']),
  column('S7.2', 'Subtract in columns (4 digits)', '-', [int('a', 3001, 9999), int('b', 1112, 7999)], ['a % 10 < b % 10 && a - b >= 200']),

  // L94 Complex Multi-Digit Word Problems
  words('S7.3', 'Bought and sold', 'operation', 'A shop has {{a}} books. It buys {{b}} more and then sells {{c}}. How many books are left?', '{{a + b - c}}', [int('a', 1100, 4500), int('b', 110, 950), int('c', 110, 990)]),
  words('S7.3', 'Three villages', 'operation', 'Three villages have {{a}}, {{b}} and {{c}} people. How many people live in all three villages?', '{{a + b + c}}', [int('a', 350, 2500), int('b', 350, 2500), int('c', 350, 2500)]),
  words('S7.3', 'How many more to collect', 'operation', 'A school wants {{g}} bottles. Class 3 brings {{a}} and Class 4 brings {{b}}. How many more bottles are needed?', '{{g - a - b}}', [pick('g', '1000', '1500', '2000'), int('a', 210, 480), int('b', 210, 480)]),

  // L95 Extended Multiplication
  column('S7.4', 'Multiply by 1 digit', 'x', [int('a', 23, 98), int('b', 3, 9)], ['a % 10 != 0']),
  column('S7.4', 'Multiply by 2 digits', 'x', [int('a', 12, 49), int('b', 11, 29)], ['a % 10 != 0 && b % 10 != 0']),
  words('S7.4', 'Boxes of pencils', 'operation', 'One box has {{a}} pencils. How many pencils are in {{b}} boxes?', '{{a * b}}', [int('a', 12, 36), int('b', 12, 25)]),

  // L96 Formal Long Division
  words('S7.5', 'Divide a bigger number', 'operation', 'Divide: {{b * q}} \u00f7 {{b}} = ?', '{{q}}', [int('b', 3, 9), int('q', 12, 98)]),
  layout('S7.5', 'Divide with a remainder', 'operation', 'single-number', [int('b', 3, 9), int('q', 11, 40), int('r', 1, 8)], [
    [question('Divide {{b * q + r}} by {{b}}. Write the answer and what is left over.')], [box('{{q}}', 6, 'Answer'), box('{{r}}', 6, 'Left over')],
  ], ['r < b']),
  words('S7.5', 'Seats in rows', 'operation', '{{b * q}} chairs stand in rows of {{b}}. How many rows are there?', '{{q}}', [int('b', 4, 9), int('q', 12, 45)]),

  // L97 Fractional Notation & Equivalence
  layout('S7.6', 'Write the shaded fraction', 'shape', 'mcq-4', [int('n', 5, 10), int('k', 1, 9)], [
    [question('Which fraction of the bar is shaded?')], [figure('fraction', '{{k}}, {{n}}, bar')], [mcq('{{k}}/{{n}}', '{{n - k}}/{{n}}', '{{k}}/{{n - k}}', '{{n}}/{{k}}')],
  ], ['k < n && k != n - k && n - k > 1 && k > 1']),
  layout('S7.6', 'Equal fractions', 'operation', 'fill-blanks', [int('b', 2, 6), int('a', 1, 5), int('m', 2, 5)], [
    [question('Make the two fractions equal. Write the missing number.')], [blanks('{{a}}/{{b}} = __ /{{b * m}}', '{{a * m}}')],
  ], ['a < b']),
  layout('S7.6', 'Bigger fraction', 'comparison', 'mcq-4', [int('a', 2, 5), int('b', 4, 10)], [[question('Which is bigger, 1/{{a}} or 1/{{b}}?')], [mcq('1/{{a}}', '1/{{b}}', 'Both are equal')]], ['b > a']),

  // L98 Standard Unit Conversion
  convert('Metres to centimetres', 'metres', 'centimetres', 100), convert('Kilometres to metres', 'kilometres', 'metres', 1000),
  convert('Kilograms to grams', 'kilograms', 'grams', 1000), convert('Litres to millilitres', 'litres', 'millilitres', 1000),
  layout('S7.7', 'Metres and centimetres together', 'operation', 'fill-blanks', [int('a', 1, 9), int('b', 10, 95)], [[question('Write the missing number.')], [blanks('{{a}} m {{b}} cm = __ cm', '{{a * 100 + b}}')]]),

  // L99 Applied Measurement Word Problems
  words('S7.8', 'Rope story', 'operation', 'A rope is {{a}} metres long. Sita cuts off {{b}} metres. How many metres are left?', '{{a - b}}', [int('a', 25, 95), int('b', 8, 60)], ['a - b >= 5']),
  words('S7.8', 'Milk story', 'operation', 'A family drinks {{a}} litres of milk each day. How many litres do they drink in {{d}} days?', '{{a * d}}', [int('a', 2, 6), int('d', 5, 14)]),
  words('S7.8', 'Weight in grams', 'operation', 'A bag weighs {{k}} kg {{g}} g. How many grams is it in all?', '{{k * 1000 + g}}', [int('k', 1, 6), pick('g', '100', '250', '400', '500', '750')]),

  // L100 3D Nets & Spatial Perspective
  layout('S7.9', 'Fold the net', 'shape', 'mcq-4', [pick('net', '0100, 1111, 0100', '1000, 1111, 0001', '0010, 1111, 0100', '1000, 1111, 1000')], [
    [question('You cut out the net and fold it. Which solid do you get?')], [figure('grid', '{{net}}')], [mcq('Cube', 'Cone', 'Cylinder', 'Sphere')],
  ]),
  ...([['cylinder', 'Circle'], ['cube', 'Square'], ['cone', 'Circle']] as const).map(([solid, right]) =>
    layout('S7.9', `A ${solid} from above`, 'shape', 'mcq-4', [shape('s', solid)], [[question('You look at a {{s_one}} from above. Which outline do you see?')], [pics('s', 1, 12, 'lg')], [mcq(right, ...['Circle', 'Square', 'Triangle', 'Star'].filter(x => x !== right))]])),
  choice('S7.9', 'Net with circles', 'shape', 'A net has 2 circles and 1 rectangle. Which solid does it make?', ['Cylinder', 'Cube', 'Cone', 'Sphere']),

  // L101 Advanced Time Calculation
  clock('S7.10', 'Read the clock: 5 minutes', '{{m}}', [pick('m', '10', '20', '25', '35', '40', '50')], '{{h}}:{{m}}', '{{h % 12 + 1}}:{{m}}', '{{h}}:{{m + 5}}', '{{h}}:{{m / 5}}0'),
  layout('S7.10', 'When does it end?', 'calendar', 'mcq-4', [int('h', 1, 11), pick('m', '10', '15', '20'), pick('d', '15', '20', '30')], [
    [question('A class starts at {{h}}:{{m}} and lasts {{d}} minutes. When does it end?')], [mcq('{{h}}:{{m + d}}', '{{h + 1}}:{{m + d}}', '{{h}}:{{m + d + 5}}', '{{h}}:{{d}}')],
  ], ['m != d']),
  words('S7.10', 'Minutes between two times', 'calendar', 'A bus leaves at {{h}}:{{m}} and arrives at {{h}}:{{e}}. How many minutes does it take?', '{{e - m}}', [int('h', 1, 12), int('m', 10, 30), int('e', 35, 59)]),
  words('S7.10', 'Hours to minutes', 'calendar', 'How many minutes are there in {{h}} hours?', '{{h * 60}}', [int('h', 2, 9)]),

  // L102 Complex Money Problems
  words('S7.11', 'Buy several and get money back', 'operation', 'One pen costs Rs {{p}}. You buy {{n}} pens and give Rs {{g}}. How many rupees do you get back?', '{{g - p * n}}', [int('p', 6, 25), int('n', 3, 8), pick('g', '100', '200')], ['g - p * n >= 5 && g - p * n < 100']),
  words('S7.11', 'Two kinds of things', 'operation', 'You buy {{a}} cups for Rs {{p}} each and {{b}} plates for Rs {{q}} each. How many rupees do you pay?', '{{a * p + b * q}}', [int('a', 2, 6), int('p', 12, 35), int('b', 2, 5), int('q', 20, 60)]),
  words('S7.11', 'Saving money', 'operation', 'Ravi saves Rs {{s}} each week. How many weeks will it take to save Rs {{s * w}}?', '{{w}}', [pick('s', '20', '25', '40', '50'), int('w', 4, 12)]),

  // L103 Advanced Number Patterns
  layout('S7.12', 'Multiplying pattern', 'pattern', 'fill-blanks', [int('a', 1, 5), int('r', 2, 3)], [[question('Find the pattern. Write the next number.')], [blanks('{{a}}, {{a * r}}, {{a * r * r}}, {{a * r * r * r}}, __', '{{a * r * r * r * r}}')]]),
  layout('S7.12', 'The jumps grow', 'pattern', 'fill-blanks', [int('a', 1, 20), int('d', 1, 4)], [
    [question('Each jump is 1 more than the last. Write the next number.')], [blanks('{{a}}, {{a + d}}, {{a + 2 * d + 1}}, {{a + 3 * d + 3}}, __', '{{a + 4 * d + 6}}')],
  ]),

  // L104 Bar Graphs & Data Interpretation
  layout('S7.13', 'Add all the bars', 'operation', 'single-number', [int('a', 2, 10), int('b', 2, 10), int('c', 2, 10)], [ask('The graph shows trees planted. How many trees were planted in all?', '{{a + b + c}}'), [bars('Neem', 'Mango', 'Pipal')]]),
  ...(['most', 'fewest'] as const).map(w => layout('S7.13', `Which has the ${w}?`, 'comparison', 'mcq-4', [int('a', 1, 10), int('b', 1, 10), int('c', 1, 10)], [
    [question(`The graph shows trees planted. Which tree was planted the ${w === 'most' ? 'most' : 'least'}?`)], [bars('Neem', 'Mango', 'Pipal')], [mcq(w === 'most' ? 'Mango' : 'Pipal', 'Neem', w === 'most' ? 'Pipal' : 'Mango')],
  ], [w === 'most' ? 'b > a && b > c' : 'c < a && c < b'])),

  // L105 Factors & Multiples
  layout('S7.14', 'Find a factor', 'operation', 'mcq-4', [int('a', 2, 9), int('b', 3, 9), calc('n', 'a * b'), int('x', 2, 12), int('y', 2, 12), int('z', 2, 12)], [[question('Which number is a factor of {{n}}?')], [mcq('{{a}}', '{{x}}', '{{y}}', '{{z}}')]],
    ['n % x != 0 && n % y != 0 && n % z != 0 && x != y && y != z && x != z']),
  layout('S7.14', 'Find a multiple', 'operation', 'mcq-4', [int('a', 3, 9), int('b', 3, 10), int('x', 10, 80), int('y', 10, 80), int('z', 10, 80)], [[question('Which number is a multiple of {{a}}?')], [mcq('{{a * b}}', '{{x}}', '{{y}}', '{{z}}')]],
    ['x % a != 0 && y % a != 0 && z % a != 0 && x != y && y != z && x != z']),
  layout('S7.14', 'List the multiples', 'sequencing', 'fill-blanks', [int('a', 3, 12)], [[question('Write the missing multiples of {{a}}.')], [blanks('{{a}}, {{2 * a}}, __ , {{4 * a}}, __', '{{3 * a}}', '{{5 * a}}')]]),

  // L106 Decimals (Tenths & Hundredths)
  layout('S7.15', 'Shaded tenths', 'shape', 'mcq-4', [int('k', 1, 9)], [[question('The bar has 10 equal parts. Which decimal is shaded?')], [figure('fraction', '{{k}}, 10, bar')], [mcq('{{k / 10}}', '{{k}}', '{{k / 100}}', '{{(10 - k) / 10}}')]], ['k != 5']),
  words('S7.15', 'Bigger decimal', 'comparison', 'Which number is bigger, {{a / 10}} or {{b / 10}}?', '{{max(a, b) / 10}}', [int('a', 1, 99), int('b', 1, 99)], ['a != b && a % 10 != 0 && b % 10 != 0 && abs(a - b) <= 20']),
  words('S7.15', 'Hundredths as a decimal', 'operation', 'Write {{n}} hundredths as a decimal.', '{{n / 100}}', [int('n', 11, 99)], ['n % 10 != 0']),

  // L107 Angles & Turn
  ...([['Smaller than a right angle', 'small', ['25', '35', '45', '55', '60']], ['Equal to a right angle', 'right', ['90']], ['Bigger than a right angle', 'big', ['115', '125', '135', '145', '155']]] as const).map(([right, name, values]) =>
    layout('S7.16', `Compare with a right angle (${name})`, 'shape', 'mcq-4', [pick('d', ...values)], [
      [question('How big is the angle?')], [figure('angle', '{{d}}')], [mcq(right, ...['Smaller than a right angle', 'Equal to a right angle', 'Bigger than a right angle'].filter(x => x !== right))],
    ])),
  choice('S7.16', 'Full turn', 'shape', 'How many right angles make one full turn?', ['4', '1', '2', '3']),
  choice('S7.16', 'Turn right from north', 'shape', 'You face north and turn right by one right angle. Where do you face now?', ['East', 'West', 'South', 'North']),
  choice('S7.16', 'Half turn from east', 'shape', 'You face east and make a half turn. Where do you face now?', ['West', 'North', 'South', 'East']),

  // L108 Symmetry & Reflection
  ...([['square', 4], ['rectangle', 2], ['heart', 1]] as const).map(([s, n]) => layout('S7.17', `Lines of symmetry: ${s}`, 'shape', 'single-number', [shape('s', s)],
    [[question('How many lines of symmetry does a {{s_one}} have?', 7), pics('s', 1, 3, 'lg', 1), box(String(n))]])),
  layout('S7.17', 'Letter with two matching halves', 'shape', 'mcq-4', [pick('a', 'A', 'M', 'T', 'U', 'W')], [[question('Which letter folds into 2 matching halves?')], [mcq('{{a}}', 'F', 'G', 'R')]]),
  layout('S7.17', 'Same in a mirror', 'shape', 'mcq-4', [pick('a', '8', '0')], [[question('Which number looks the same in a mirror?')], [mcq('{{a}}', '2', '5', '7')]]),

  // L109 Perimeter & Area
  layout('S7.18', 'Perimeter of a rectangle', 'operation', 'single-number', [int('a', 5, 15), int('b', 2, 9)], [askWide('What is the perimeter of the rectangle in cm?', '{{2 * (a + b)}}'), [figure('rectangle', '{{a}}, {{b}}, cm')]], ['a > b']),
  layout('S7.18', 'Area of a rectangle', 'operation', 'single-number', [int('a', 4, 12), int('b', 2, 8)], [askWide('What is the area of the rectangle in square cm?', '{{a * b}}'), [figure('rectangle', '{{a}}, {{b}}, cm')]], ['a > b']),
  ...([['1111, 1111, 1100', 10], ['11100, 11111, 11111', 13], ['0110, 1111, 1111', 10], ['11000, 11111, 11111', 12]] as const).map(([rows, n], i) =>
    layout('S7.18', `Count the squares (${i + 1})`, 'counting', 'single-number', [], [ask('Each small square is 1 square cm. What is the area of the shape?', String(n)), [figure('grid', rows)]])),
];

export const olderLayouts: LevelLayout[] = [...class2, ...class3, ...class4];
