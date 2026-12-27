# FLN SVG Library

A library of print-quality SVG illustrations for **FLN (Foundational Literacy & Numeracy)** worksheets for
**LKG, UKG, Class 1, Class 2 and Class 3**.

The illustrations are made to fill the image placeholders in our worksheet templates. Each one shows a single
everyday object that a young child can name at a glance: an apple, a cow, a pencil, a ball.

## Folder structure

```
svg-library/
  animals/              cow, dog, cat, elephant, lion, ...
  birds/                parrot, peacock, crow, sparrow, ...
  fruits/               apple, banana, mango, grapes, ...
  vegetables/           carrot, tomato, brinjal, potato, ...
  flowers-plants/       rose, sunflower, lotus, tree, ...
  stationery/           pencil, eraser, sharpener, crayon, ...
  school/               school-bag, book, blackboard, desk, ...
  clothing/             t-shirt, frock, shorts, cap, shoes, ...
  sports/               ball, cricket-bat, football, kite, ...
  nature-environment/   sun, hills, river, cloud, rainbow, ...
  transport/            bus, bicycle, car, train, boat, ...
  household/            cup, chair, clock, umbrella, lamp, ...
  food/                 roti, rice-bowl, milk-glass, ...
  body-parts/           hand, eye, ear, nose, ...
  people/               boy, girl, teacher, family, feeling faces, ...
  shapes-colors/        circle, square, triangle, star, ...
  numbers-counting/     counters, beads, dots, ...
```

## Naming

- Lowercase kebab-case, named after the object: `apple.svg`, `cricket-bat.svg`, `school-bag.svg`
- Variants get a suffix: `apple-green.svg`, `cow-sitting.svg`, `pencil-outline.svg`

## Using an SVG in a worksheet

Every file uses a square `viewBox="0 0 512 512"` and has no fixed width or height, so it scales to any
placeholder:

```html
<img src="fruits/apple.svg" alt="Apple" style="width:100%;height:100%;object-fit:contain">
```

See [STYLE_GUIDE.md](STYLE_GUIDE.md) for the rules every illustration follows.

## Workflow

1. New illustrations are drafted outside the repo.
2. Each draft is rendered and reviewed by a person.
3. Only approved SVGs are moved into `svg-library/<category>/` and committed.

4. Run `npm run build:svg-catalog` from the repo root. It checks every drawing and rewrites
   `svg-library/manifest.json`. Commit the new SVG and the updated manifest together.

## How worksheets use the library

The worksheet templates (the Template Builder's Picture variables and question templates) read
`manifest.json`, never the folders directly. So a drawing exists for worksheets only once it is in the
manifest.

- **Ids:** a category is its folder name (`fruits`) and a drawing is `<category>/<file name>`
  (`fruits/apple`). Templates store these ids. Renaming a file or folder breaks templates that use
  it, so don't rename approved drawings.
- **Printing:** every drawing must print in one ink. Only black or near-black (like `#1A1A1A`) and
  white are allowed. Supported elements are `path`, `circle`, `ellipse`, `rect`, `g`, `defs`,
  `clipPath` (one outline each), `title` and `desc`. Transforms, `clip-path` and `stroke-dasharray`
  are supported.
- **Checks:** `build:svg-catalog` refuses to write the manifest if any drawing breaks these rules,
  and names the file. CI runs `npm run build:svg-catalog -- --check` and fails when the manifest is
  out of date.
