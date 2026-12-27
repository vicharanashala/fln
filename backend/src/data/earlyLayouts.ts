/**
 * Ready-made layouts for levels 1 to 18 (ages 3 to 5). These children cannot
 * read or write yet. The teacher reads the question out and the child ticks a
 * picture; levels that cannot be ticked have a task for the teacher.
 */

import { P, Q, R, int, pattern, pics, pick, shape, svg, task, things, tick, type LevelLayout } from './layoutForms';

const FRUIT = (name: string) => svg(name, 'fruits/apple', 'fruits/mango', 'fruits/pear', 'fruits/pineapple');
const ANIMAL = (name: string) => svg(name, 'animals/cat', 'animals/cow', 'animals/elephant', 'animals/goat', 'animals/monkey');
const VEHICLE = (name: string) => svg(name, 'transport/bus', 'transport/car', 'transport/truck', 'transport/tractor');
const CLOTHES = (name: string) => svg(name, 'clothing/shirt', 'clothing/frock', 'clothing/cap', 'clothing/skirt');
const ROOM = (name: string) => svg(name, 'household/chair', 'household/key', 'household/umbrella', 'household/cup');
const SIZED = (name = 'pic') => svg(name, 'fruits/apple', 'fruits/mango', 'animals/fish', 'sports/football', 'flowers-plants/tree', 'sports/kite', 'animals/elephant');

/** "Tick the group with 4 ducks." The wrong groups are drawn at random, so the answer is not always the middle one. */
const tickGroup = (conceptId: string, name: string, min: number, max: number, low: number, high: number) =>
  tick(conceptId, name, 'counting', 'Tick the group with {{n}} {{pic_many}}.', [int('n', min, max), int('a', low, high), int('b', low, high), things()],
    [['pic', '{{n}}', 'sm'], ['pic', '{{a}}', 'sm'], ['pic', '{{b}}', 'sm']], [], ['a != n && b != n && a != b']);

export const earlyLayouts: LevelLayout[] = [
  // L1 One-to-One Correspondence
  tick('S1.1', 'One for each', 'counting', 'Each {{who_one}} gets 1 {{what_one}}. Tick the right group of {{what_many}}.',
    [int('n', 2, 4), int('a', 1, 5), int('b', 1, 5), svg('who', 'animals/monkey', 'animals/cow', 'animals/goat', 'animals/elephant'), FRUIT('what')],
    [['what', '{{n}}', 'sm'], ['what', '{{a}}', 'sm'], ['what', '{{b}}', 'sm']], [[pics('who', '{{n}}')]], ['a != n && b != n && a != b']),
  task('S1.1', 'Put one in each cup', 'counting', 'Give the child {{n}} cups and {{n}} spoons. Ask the child to put 1 spoon in each cup.', 'one spoon in every cup, with no cup left out.', [int('n', 3, 5)]),

  // L2 Classification (Single Property)
  tick('S1.2', 'Tick the fruit', 'classification', 'Tick the fruit.', [FRUIT('a'), VEHICLE('b'), ROOM('c')], [['a'], ['b'], ['c']]),
  tick('S1.2', 'Tick the animal', 'classification', 'Tick the animal.', [ANIMAL('a'), FRUIT('b'), VEHICLE('c')], [['a'], ['b'], ['c']]),
  tick('S1.2', 'Tick something to wear', 'classification', 'Which one do you wear? Tick it.', [CLOTHES('a'), ROOM('b'), FRUIT('c')], [['a'], ['b'], ['c']]),
  tick('S1.2', 'Tick something to ride in', 'classification', 'Which one takes you to school? Tick it.', [svg('a', 'transport/bus', 'transport/car', 'transport/bicycle'), FRUIT('b'), CLOTHES('c')], [['a'], ['b'], ['c']]),
  task('S1.2', 'Sort real things', 'classification', 'Mix {{n}} leaves and {{n}} stones. Ask the child to put the same kind together.', 'all the leaves in one group and all the stones in the other.', [int('n', 3, 5)]),

  // L3 Perceptual Same/Different
  tick('S1.3', 'Tick the different one', 'classification', 'Which one is different? Tick it.', [FRUIT('a'), ANIMAL('b')], [['a'], ['b'], ['b'], ['b']]),
  tick('S1.3', 'Tick the same one', 'classification', 'Find one more {{a_one}} and tick it.', [svg('a', 'animals/cat', 'fruits/apple', 'transport/bus', 'birds/duck', 'sports/kite'), svg('b', 'animals/fish', 'fruits/mango', 'transport/bicycle'), svg('c', 'birds/owl', 'household/cup', 'toys/drum')],
    [['a'], ['b'], ['c']], [[pics('a', 1, 12, 'lg')]]),

  // L4 Rote Verbal Counting to 10: only the ear can check it
  task('S1.4', 'Count aloud', 'counting', 'Ask the child to count aloud from 1 to {{n}}.', 'every number said once, in the right order.', [pick('n', '5', '8', '10')]),
  task('S1.4', 'Carry on counting', 'counting', 'Say: "1, 2, {{a}}." Ask the child to carry on to 10.', 'the child says {{a + 1}} next and goes on to 10.', [int('a', 3, 3)]),
  task('S1.4', 'Count and clap', 'counting', 'Clap {{n}} times with the child. Count each clap aloud together, then let the child do it alone.', 'one number for each clap.', [int('n', 5, 10)]),

  // L5 Counting Small Sets (1-3)
  tickGroup('S1.5', 'Tick the group of 2 or 3', 2, 3, 1, 4),
  task('S1.5', 'Give me some stones', 'counting', 'Put 5 stones in front of the child. Say: "Give me {{n}} stones."', 'the child gives {{n}} stones and stops.', [int('n', 2, 3)]),

  // L6 Shape Matching (Perceptual, Any Size/Orientation)
  tick('S1.6', 'Same shape, other size', 'shape', 'Which one has the same shape as the big {{p_one}}? Tick it.', [shape('p', 'circle', 'triangle', 'star'), shape('q', 'square', 'heart'), shape('r', 'diamond', 'rectangle')],
    [['p', 1, 'sm'], ['q', 1, 'md'], ['r', 1, 'md']], [[pics('p', 1, 12, 'lg')]]),
  tick('S1.6', 'Same shape, bigger', 'shape', 'Which one has the same shape as the small {{p_one}}? Tick it.', [shape('p', 'square', 'heart', 'diamond'), shape('q', 'circle', 'triangle'), shape('r', 'star', 'oval')],
    [['p', 1, 'lg'], ['q', 1, 'md'], ['r', 1, 'md']], [[pics('p', 1, 12, 'sm')]]),

  // L7 Perceptual Subitizing
  tick('S1.7', 'Same number at a glance', 'counting', 'Which group has as many as the {{a_many}}? Tick it.', [int('n', 2, 3), int('x', 1, 4), int('y', 1, 4), ANIMAL('a'), FRUIT('b')],
    [['b', '{{n}}', 'sm'], ['b', '{{x}}', 'sm'], ['b', '{{y}}', 'sm']], [[pics('a', '{{n}}')]], ['x != n && y != n && x != y']),
  task('S1.7', 'Look and say how many', 'counting', 'Show the {{pic_many}} for 2 seconds, then cover them. Ask: "How many?"', 'the child says {{n}} at once, without counting one by one.', [int('n', 2, 3), things()], [[pics('pic', '{{n}}')]]),

  // L8 Arranges Familiar Events/Objects in Sequence
  tick('S1.8', 'What comes first: egg to hen', 'sequencing', 'How does a hen grow? Tick what comes first.', [svg('a', 'birds/nest'), svg('b', 'birds/chick'), svg('c', 'birds/hen')], [['a'], ['b'], ['c']]),
  tick('S1.8', 'What comes last: egg to hen', 'sequencing', 'How does a hen grow? Tick what comes last.', [svg('a', 'birds/hen'), svg('b', 'birds/chick'), svg('c', 'birds/nest')], [['a'], ['b'], ['c']]),
  tick('S1.8', 'After the socks', 'sequencing', 'First you put on socks. What do you put on next? Tick it.', [svg('a', 'clothing/shoe'), svg('b', 'clothing/cap'), svg('c', 'household/cup'), svg('s', 'clothing/socks')], [['a'], ['b'], ['c']], [[pics('s', 1, 12, 'lg')]]),
  tick('S1.8', 'Night time', 'sequencing', 'The day is over and it is night. Tick what you see in the sky.', [svg('a', 'nature-environment/moon'), svg('b', 'nature-environment/sun'), svg('c', 'nature-environment/rainbow')], [['a'], ['b'], ['c']]),
  tick('S1.8', 'A plant grows', 'sequencing', 'A small plant grows for many years. Tick what it becomes.', [svg('a', 'flowers-plants/tree'), svg('b', 'flowers-plants/leaf'), svg('c', 'household/chair')], [['a'], ['b'], ['c']]),
  task('S1.8', 'Tell me about your morning', 'sequencing', 'Ask: "What do you do after you wake up? What do you do next?"', 'three or more things, told in an order that makes sense.'),

  // L9 Quantity Comparison
  tick('S2.1', 'Tick the group with more', 'comparison', 'Tick the group with more {{pic_many}}.', [int('a', 3, 8), int('b', 1, 6), things()], [['pic', '{{a}}', 'sm'], ['pic', '{{b}}', 'sm']], [], ['a >= b + 2']),
  tick('S2.1', 'Tick the group with fewer', 'comparison', 'Tick the group with fewer {{pic_many}}.', [int('a', 1, 6), int('b', 3, 8), things()], [['pic', '{{a}}', 'sm'], ['pic', '{{b}}', 'sm']], [], ['b >= a + 2']),

  // L10 Seriation (3 Objects)
  tick('S2.2', 'Tick the biggest', 'comparison', 'Tick the biggest {{pic_one}}.', [SIZED()], [['pic', 1, 'lg'], ['pic', 1, 'md'], ['pic', 1, 'sm']]),
  tick('S2.2', 'Tick the smallest', 'comparison', 'Tick the smallest {{pic_one}}.', [SIZED()], [['pic', 1, 'sm'], ['pic', 1, 'md'], ['pic', 1, 'lg']]),
  tick('S2.2', 'Tick the middle one', 'comparison', 'One is big and one is small. Tick the {{pic_one}} of middle size.', [SIZED()], [['pic', 1, 'md'], ['pic', 1, 'lg'], ['pic', 1, 'sm']]),
  task('S2.2', 'Put three in order', 'comparison', 'Give the child 3 {{what}} of different lengths. Ask the child to put them in order.', 'shortest to longest, or longest to shortest.', [pick('what', 'sticks', 'pencils', 'leaves', 'strips of paper')]),

  // L11 Classification (Increasing Complexity)
  tick('S2.3', 'Two clues: big and what', 'classification', 'Tick the big {{a_one}}.', [FRUIT('a'), ANIMAL('b')], [['a', 1, 'lg'], ['a', 1, 'sm'], ['b', 1, 'lg'], ['b', 1, 'sm']]),
  tick('S2.3', 'Two clues: small and what', 'classification', 'Tick the small {{a_one}}.', [VEHICLE('a'), FRUIT('b')], [['a', 1, 'sm'], ['a', 1, 'lg'], ['b', 1, 'sm'], ['b', 1, 'lg']]),
  tick('S2.3', 'Not a fruit', 'classification', 'Which one is not a fruit? Tick it.', [VEHICLE('a'), svg('b', 'fruits/apple', 'fruits/pear'), svg('c', 'fruits/mango'), svg('d', 'fruits/pineapple')], [['a'], ['b'], ['c'], ['d']]),
  tick('S2.3', 'Not an animal', 'classification', 'Which one is not an animal? Tick it.', [ROOM('a'), svg('b', 'animals/cat', 'animals/goat'), svg('c', 'animals/cow'), svg('d', 'animals/elephant')], [['a'], ['b'], ['c'], ['d']]),

  // L12 Counting to 5 (Cardinality)
  tickGroup('S2.4', 'Tick the group of 3, 4 or 5', 3, 5, 1, 6),
  task('S2.4', 'Count, then say how many', 'counting', 'Ask the child to count the {{pic_many}}. Then ask: "How many are there?"', 'the child says {{n}} without counting again.', [int('n', 3, 5), things()], [[pics('pic', '{{n}}')]]),

  // L13 Counting 6-10
  tickGroup('S2.5', 'Tick the group of 6 to 10', 6, 10, 5, 10),
  task('S2.5', 'Count up to 10 things', 'counting', 'Ask the child to point and count the {{pic_many}} aloud.', 'one number for each {{pic_one}}, ending at {{n}}.', [int('n', 6, 10), things()], [[pics('pic', '{{n}}', 12, 'sm')]]),

  // L14 Shape Identification
  ...(['p', 'q', 'r'] as const).map((s, i) => tick('S2.6', `Tick the named shape (${i + 1})`, 'shape', `Tick the {{${s}_one}}.`, [P(), Q(), R()], [[s], ...(['p', 'q', 'r'] as const).filter(x => x !== s).map(x => [x] as [string])])),
  tick('S2.6', 'Square or rectangle', 'shape', 'Tick the {{a_one}}.', [shape('a', 'square'), shape('b', 'rectangle'), shape('c', 'circle', 'triangle', 'oval')], [['a'], ['b'], ['c']]),

  // L15 2-Item Patterns
  tick('S2.7', 'What comes next? (things)', 'pattern', 'What comes next? Tick it.', [FRUIT('p'), ANIMAL('q')], [['q', 1, 'md'], ['p', 1, 'md']], [pattern(['p', 'q', 'p', 'q', 'p', '?'])]),
  tick('S2.7', 'What comes next? (shapes)', 'pattern', 'Which shape comes next? Tick it.', [P(), Q()], [['p', 1, 'md'], ['q', 1, 'md']], [pattern(['q', 'p', 'q', 'p', 'q', '?'])]),

  // L16 Comparative Vocabulary
  tick('S2.8', 'Which is taller?', 'vocabulary', 'Which one is taller, a {{a_one}} or a {{b_one}}? Tick it.', [svg('a', 'flowers-plants/tree', 'flowers-plants/palm-tree'), svg('b', 'flowers-plants/tulip', 'household/chair', 'animals/cat')], [['a'], ['b']]),
  tick('S2.8', 'Which is heavier?', 'vocabulary', 'Which one is heavier, the {{a_one}} or the {{b_one}}? Tick it.', [svg('a', 'animals/elephant', 'animals/cow', 'transport/bus'), svg('b', 'flowers-plants/leaf', 'stationery/pencil', 'fruits/apple')], [['a'], ['b']]),
  tick('S2.8', 'Which is longer?', 'vocabulary', 'Which one is longer, a {{a_one}} or a {{b_one}}? Tick it.', [svg('a', 'transport/train', 'transport/bus', 'transport/truck'), svg('b', 'stationery/pencil', 'stationery/crayon', 'household/key')], [['a'], ['b']]),
  tick('S2.8', 'Which is smaller?', 'vocabulary', 'Which one is smaller, the {{a_one}} or the {{b_one}}? Tick it.', [svg('a', 'animals/ant', 'animals/ladybug', 'animals/butterfly'), svg('b', 'animals/cow', 'animals/elephant', 'animals/goat')], [['a'], ['b']]),

  // L17 Conceptual Subitizing (to 6)
  tick('S2.9', 'Two groups together', 'counting', 'Put both groups of {{pic_many}} together. Tick the group you get.', [int('a', 1, 3), int('b', 2, 3), int('x', 2, 7), int('y', 2, 7), things()],
    [['pic', '{{a + b}}', 'sm'], ['pic', '{{x}}', 'sm'], ['pic', '{{y}}', 'sm']], [[pics('pic', '{{a}}', 6, 'sm'), pics('pic', '{{b}}', 6, 'sm')]], ['x != a + b && y != a + b && x != y']),
  task('S2.9', 'See two groups, say the total', 'counting', 'Show both groups of {{pic_many}} for 3 seconds, then cover them. Ask: "How many altogether?"', 'the child says {{a + b}} at once, and can say "{{a}} and {{b}}".', [int('a', 2, 3), int('b', 2, 3), things()], [[pics('pic', '{{a}}', 6), pics('pic', '{{b}}', 6)]]),

  // L18 Basic Shape Composition
  tick('S2.10', 'Join two half circles', 'shape', 'Join the flat sides of 2 half circles. Which shape do you get? Tick it.', [shape('a', 'circle'), shape('b', 'triangle', 'star'), shape('c', 'square', 'diamond'), shape('h', 'semicircle')], [['a'], ['b'], ['c']], [[pics('h', 2)]]),
  tick('S2.10', 'Join two squares', 'shape', 'Join 2 squares side by side. Which shape do you get? Tick it.', [shape('a', 'rectangle'), shape('b', 'circle', 'oval'), shape('c', 'triangle', 'star'), shape('h', 'square')], [['a'], ['b'], ['c']], [[pics('h', 2)]]),
  tick('S2.10', 'Join two triangles', 'shape', 'Join 2 triangles along one side. Which shape do you get? Tick it.', [shape('a', 'diamond'), shape('b', 'circle', 'heart'), shape('c', 'star', 'oval'), shape('h', 'triangle')], [['a'], ['b'], ['c']], [[pics('h', 2)]]),
  tick('S2.10', 'The roof of a house', 'shape', 'A house has a square wall and a pointed roof. Tick the shape for the roof.', [shape('a', 'triangle'), shape('b', 'circle', 'oval'), shape('c', 'star', 'heart')], [['a'], ['b'], ['c']]),
  task('S2.10', 'Build with paper shapes', 'shape', 'Give the child 1 paper square and 1 paper triangle. Ask the child to make a house.', 'the triangle on top of the square, sides touching.'),
];
