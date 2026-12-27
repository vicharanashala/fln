/**
 * What each library drawing is called in a question, so the words always name
 * the picture that is printed: "Count the mangoes", never "count the pictures".
 * A drawing not listed here uses its file name: palm-tree, palm trees.
 */

export interface DrawingName { one: string; many: string; a: string }

/** [singular, plural]. A missing plural is the singular with the usual ending. */
const NAMES: Record<string, [string, string?]> = {
  'animals/butterfly': ['butterfly', 'butterflies'],
  'animals/fish': ['fish', 'fish'],
  'animals/jellyfish': ['jellyfish', 'jellyfish'],
  'animals/octopus': ['octopus', 'octopuses'],
  'animals/sheep': ['sheep', 'sheep'],
  'animals/starfish': ['starfish', 'starfish'],
  'birds/flamingo': ['flamingo', 'flamingos'],
  'birds/nest': ['nest'],
  'fruits/cherries': ['pair of cherries', 'pairs of cherries'],
  'fruits/grapes': ['bunch of grapes', 'bunches of grapes'],
  'fruits/kiwi': ['kiwi', 'kiwis'],
  'fruits/mango': ['mango', 'mangoes'],
  'fruits/strawberry': ['strawberry', 'strawberries'],
  'vegetables/corn': ['corn cob'],
  'vegetables/radish': ['radish', 'radishes'],
  'vegetables/tomato': ['tomato', 'tomatoes'],
  'food/birthday-cake': ['cake'],
  'food/cheese': ['piece of cheese', 'pieces of cheese'],
  'food/chocolate': ['chocolate bar'],
  'food/candy': ['toffee', 'toffees'],
  'food/glass-of-milk': ['glass of milk', 'glasses of milk'],
  'food/honey-jar': ['jar of honey', 'jars of honey'],
  'food/ice-cream': ['ice cream', 'ice creams'],
  'food/laddoo': ['plate of laddoos', 'plates of laddoos'],
  'food/noodles': ['bowl of noodles', 'bowls of noodles'],
  'food/pizza': ['slice of pizza', 'slices of pizza'],
  'food/popcorn': ['tub of popcorn', 'tubs of popcorn'],
  'transport/school-bus': ['school bus', 'school buses'],
  'transport/bus': ['bus', 'buses'],
  'toys/balloons': ['bunch of balloons', 'bunches of balloons'],
  'toys/beach-ball': ['beach ball'],
  'toys/bow-and-arrow': ['bow and arrow', 'bows and arrows'],
  'toys/tabla': ['tabla set'],
  'toys/toy-blocks': ['set of blocks', 'sets of blocks'],
  'toys/see-saw': ['see-saw'],
  'toys/yo-yo': ['yo-yo', 'yo-yos'],
  'stationery/compass': ['compass', 'compasses'],
  'stationery/glue': ['bottle of glue', 'bottles of glue'],
  'stationery/paintbrush': ['paint palette'],
  'stationery/paper-clip': ['pair of paper clips', 'pairs of paper clips'],
  'stationery/scissors': ['pair of scissors', 'pairs of scissors'],
  'school/chalk': ['box of chalk', 'boxes of chalk'],
  'school/pencil-box': ['pencil box', 'pencil boxes'],
  'school/school-building': ['school'],
  'flowers-plants/cactus': ['cactus', 'cactuses'],
  'flowers-plants/daisy': ['daisy', 'daisies'],
  'flowers-plants/leaf': ['leaf', 'leaves'],
  'nature-environment/mountains': ['mountain range'],
  'nature-environment/thunderstorm': ['storm cloud'],
  'household/first-aid-box': ['first aid box', 'first aid boxes'],
  'household/matka': ['matka', 'matkas'],
  'household/soap': ['bar of soap', 'bars of soap'],
  'household/torch': ['torch', 'torches'],
  'household/toothbrush': ['toothbrush', 'toothbrushes'],
  'household/table-fan': ['fan'],
  'clothing/boots': ['pair of boots', 'pairs of boots'],
  'clothing/gloves': ['pair of gloves', 'pairs of gloves'],
  'clothing/shorts': ['pair of shorts', 'pairs of shorts'],
  'clothing/slippers': ['pair of slippers', 'pairs of slippers'],
  'clothing/socks': ['pair of socks', 'pairs of socks'],
  'clothing/trousers': ['pair of trousers', 'pairs of trousers'],
  'clothing/wrist-watch': ['watch', 'watches'],
  'clothing/t-shirt': ['T-shirt', 'T-shirts'],
  'sports/carrom': ['carrom board'],
  'sports/cricket-bat': ['cricket bat and ball', 'cricket bats and balls'],
  'sports/trophy': ['trophy', 'trophies'],
  'numbers-counting/dice': ['dice', 'dice'],
  'shapes-colors/sphere': ['sphere'],
};

const plural = (word: string) => (/(s|x|z|ch|sh)$/.test(word) ? `${word}es` : /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`);

export function drawingName(drawingId: string): DrawingName {
  const [one, many] = NAMES[drawingId] ?? [drawingId.slice(drawingId.indexOf('/') + 1).replace(/-/g, ' ')];
  return { one, many: many ?? plural(one), a: `${/^[aeiou]/i.test(one) ? 'an' : 'a'} ${one}` };
}

/**
 * Drawings of one whole thing that a child of this age in India knows. Only
 * these are used for counting: a drawing that shows two strawberries, or an
 * orange with an extra half, gives a wrong count.
 */
export const COUNTABLE: readonly string[] = [
  'fruits/apple', 'fruits/mango', 'fruits/pear', 'fruits/pineapple',
  'vegetables/brinjal', 'vegetables/carrot', 'vegetables/tomato', 'vegetables/pumpkin',
  'animals/butterfly', 'animals/cat', 'animals/cow', 'animals/elephant', 'animals/fish', 'animals/goat', 'animals/monkey',
  'birds/duck', 'birds/hen', 'birds/owl', 'birds/parrot',
  'transport/bicycle', 'transport/bus', 'transport/car', 'transport/tractor', 'transport/truck',
  'toys/drum', 'toys/pinwheel', 'toys/spinning-top', 'sports/football', 'sports/kite',
  'stationery/crayon', 'stationery/pencil', 'school/school-bag', 'flowers-plants/sunflower', 'flowers-plants/leaf',
  'household/cup', 'household/key', 'household/umbrella', 'clothing/cap', 'food/lollipop',
];
