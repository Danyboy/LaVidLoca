# Design system — Journal

The interface follows an iOS Journal-inspired visual language: large bold
headlines, generous rounded cards, grouped surfaces, compact circular controls
and smooth sheet transitions. The shared layer lives in `web/assets/journal.css`
and is loaded last on every page. The home screen has its own clean-slate layer
in `web/assets/home.css`; page scripts and API contracts do not change.

## Layout

- **Main screen (Journal Map)**:
  - Full-screen map behind minimal glass controls
  (Rooms on the left; Search and the accent Play button on the right).
  - A selected-day photo pin sits on the map, shows the photo count, pops in
    with a spring curve and toggles the day sheet on tap.
  - One draggable bottom sheet has two detents: a 50 dVH peek card and an
    expanded 91 dVH day view. The peek shows the date, era icon, money line,
    photo collage/hero and a four-column summary; dragging the header (or
    tapping it) snaps between detents with a 560 ms spring curve.
  - Timeline is a second bottom sheet opened by the clock button in the day
    header; it contains the zoom pills, range navigation, horizontal bars and
    year/month rows. Selecting a row closes the timeline sheet and updates the
    day card (or opens the month/year overview when a period is selected).
  - On the desktop the map stays full-bleed, the day sheet is a 400 px floating
    card on the right, and the timeline is a 208 px glass dock at the bottom.
- **Other rooms**: keep their top chrome and bottom navigation; only the main
  screen uses the new Journal Map layout.

## Type and touch targets

- System SF Pro stack, tight tracking for titles (`-0.02em` to `-0.035em`).
- 10–11 px uppercase labels, 13–15 px body copy, 19–29 px section/day titles.
- Primary mobile controls are 40–44 px; timeline rows are 54 px high on mobile; room cards
  are at least 44 px tall. Hover, active scale and focus-visible rings are
  defined once in `journal.css`.

## Bars

Bars have deliberate, consistent proportions in every orientation:

- **Desktop timeline (vertical stacked bars)**: bar width is
  `clamp(4px, 46% of the bucket, 16px)`, with a 4 px rounded top, 2 px minimum
  segment, and 3.5% minimum segment share so tiny categories stay visible.
- **Mobile timeline (horizontal stacked bars)**: 11 px tall, fully rounded
  track, 3 px minimum segment width, 2 px knocks between segments, 54 px row
  hit target.
- **Scrubbers / progress**: desktop scrubber 5 px tall with an 18 px thumb;
  mobile scrubber 5 px wide and up to 160 px tall; media and story progress
  bars 3–4 px tall.
- **Book progress** is a 3–5 px capsule; calendar/photo tiles keep square
  corners only when the source image is square.

## Themes

Shared tokens cover dark (`#000` grouped background), light (`#f2f2f7`),
coffee (warm paper) and skeuo. Page palettes (`--ib-*`, `--au-*`, `--lc-*`,
`--cal-*`) resolve to the same tokens so every room follows the theme and the
existing size scale (`--ui-scale`).

## Motion

Sheet openings use `cubic-bezier(.22, 1, .36, 1)` at 560 ms (day sheet height
and timeline sheet transform); map focus uses a 900 ms cubic ease, photo pins
pop in 480 ms and page/photo changes use 380–540 ms. Cards, buttons and tiles
use shorter 180–320 ms transitions. All motion collapses under
`prefers-reduced-motion: reduce`.

## Journal Map details

- **Map**: full-bleed custom palette (deep navy/teal in dark, cool light in
  light/coffee), clustered day source with count bubbles, selected-day photo pin
  with count badge and spring pop, 900 ms cubic map focus with padding that
  accounts for the day sheet.
- **Day sheet**: peek/expanded/hidden detents; drag header with velocity
  snapping, tap or keyboard (Enter/Space/ArrowUp/ArrowDown) to toggle, swipe
  left/right on the header to step between days. A floating date pill brings a
  hidden sheet back; a fixed photo-flight clone animates the pin photo into the
  hero photo on expansion.
- **Empty day**: gradient date card with large day number, month/year and place
  instead of a plain text placeholder.
- **Insights**: the Statistics modal now leads with gradient Insights and Places
  cards (mini map dots + top places), a Journals row, four key metrics and the
  yearly table.
- **Accessibility & performance**: `prefers-reduced-motion`,
  `prefers-reduced-transparency`, `prefers-contrast` support; keyboard sheet
  controls; responsive `srcset` for photo endpoints; neighbour-day prefetch;
  subtle vibration where the browser exposes `navigator.vibrate`.
