# Design system — Journal

The interface follows an iOS Journal-inspired visual language: large bold
headlines, generous rounded cards, grouped surfaces, compact circular controls
and smooth sheet transitions. The shared layer lives in `web/assets/journal.css`
and is loaded last on every page; page scripts and API contracts do not change.

## Layout

- **Desktop**: 12 px outer gutter; map card, timeline card and day sheet are
  rounded panels (28 px / 26 px / 28 px). The day sheet is 412 px wide; the
  timeline card is 230 px tall.
- **Phone / narrow tablet (≤ 860 px)**: map fills the top 41 dVH, the timeline
  is a sheet with 28 px top corners and a grabber, and the day panel is an
  88 dVH bottom sheet with a dimmed scrim. Modals become bottom sheets as well.
- **Room pages**: top chrome stays at the top; Library and Music use a floating
  glass tab bar at the bottom on phones; Notes opens the editor as a full-screen
  sheet with a back button.

## Type and touch targets

- System SF Pro stack, tight tracking for titles (`-0.02em` to `-0.035em`).
- 10–11 px uppercase labels, 13–15 px body copy, 19–29 px section/day titles.
- Primary mobile controls are 40–44 px; timeline rows are 48 px high; room cards
  are at least 44 px tall. Hover, active scale and focus-visible rings are
  defined once in `journal.css`.

## Bars

Bars have deliberate, consistent proportions in every orientation:

- **Desktop timeline (vertical stacked bars)**: bar width is
  `clamp(4px, 46% of the bucket, 16px)`, with a 4 px rounded top, 2 px minimum
  segment, and 3.5% minimum segment share so tiny categories stay visible.
- **Mobile timeline (horizontal stacked bars)**: 10 px tall, fully rounded
  track, 3 px minimum segment width, 2 px knocks between segments, 48 px row
  hit target.
- **Scrubbers / progress**: desktop scrubber 5 px tall with an 18 px thumb;
  mobile scrubber 5 px wide and up to 150 px tall; media and story progress
  bars 3–4 px tall.
- **Book progress** is a 3–5 px capsule; calendar/photo tiles keep square
  corners only when the source image is square.

## Themes

Shared tokens cover dark (`#000` grouped background), light (`#f2f2f7`),
coffee (warm paper) and skeuo. Page palettes (`--ib-*`, `--au-*`, `--lc-*`,
`--cal-*`) resolve to the same tokens so every room follows the theme and the
existing size scale (`--ui-scale`).

## Motion

Sheet openings use `cubic-bezier(.32, .72, 0, 1)` at 420–460 ms; cards,
buttons and photo grids use shorter 180–320 ms transitions. All motion collapses
under `prefers-reduced-motion: reduce`.
