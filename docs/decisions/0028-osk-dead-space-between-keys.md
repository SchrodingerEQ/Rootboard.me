# 0028 — On-screen keyboard: the space between keys is dead
Date: 2026-12-06
Status: accepted

## Decision

- **A key's touch target is its visible shape.** The gap between keys is
  the cells' margin (`m-[6px]`), which belongs to no cell.
- **The gap is 12 px**, twice what it was. Keys keep their 56 px height
  and lose 6 px of width each. The panel's own padding went from 6 px to
  2 px, so the space outside the outermost keys is about what it was
  (8 px, was 9). The keyboard is 16 px taller overall and still fits the
  ~300 px the dialog-lift CSS in `index.css` assumes, with about 4 px to
  spare: a wider gap needs that figure raised too.
- **A tap in the gap does nothing, and goes nowhere.** `keyAtTap`
  (`lib/osk.ts`) returns null when no cell is under the tap. The panel's
  existing handlers still swallow the tap (pointer-down and mouse-down
  `preventDefault` and `stopPropagation`, non-passive `touchstart`), and
  the panel is opaque and above the app, so the tap cannot reach the
  screen behind, move focus off the field, or close a dialog.

## Context and alternatives

The keyboard was built with no dead zones: each key's touch target was
its whole cell, 3 px of padding on every side included, so the 6 px gap
between two keys still pressed whichever key was nearer. Every tap
landed somewhere, and every near miss was a wrong key. The one that
hurt: ⌫ is the last key of row 3 and Done sits directly under it, so
reaching for ⌫ sometimes pressed Done and closed the keyboard (user
report, 2026-12-04). The founder asked on 2026-12-06 for more space
between the keys, and for that space to be dead.

- **Widen the gap only around ⌫ and Done, or move Done.** Fixes the
  reported pair and leaves every other pair of neighbours as it was.
  The request was for the whole keyboard.
- **Keep the cell as the target and test the tap against the key's
  rectangle.** Same result with more code, and the pressed-key highlight
  would still show for a tap in the gap.

## Consequences

- Each key's touch target is smaller than before (56 px tall, was 62;
  about 12 px narrower), so a near miss now types nothing instead of the
  neighbouring key, and some taps that used to land will be misses.
- 12 px is a first value, checked in a desktop browser only. It is one
  class to tune after the founder tries it on the kiosk at full size.
