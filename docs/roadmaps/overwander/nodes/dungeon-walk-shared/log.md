# Log: dungeon-walk-shared

## Symptoms reproduced before the change (real game, Lair floor 0, dev build, synthetic key events on window, cell sampled with timestamps)

- Tap mid-slide: three taps of Down at 0, 100 and 160 ms moved the walker (38,2) to (38,5) by 237 ms. Overworld rule is one cell per 250 ms; the dungeon stepped on every press, mid-slide.
- Key switch: Down held, Right pressed at 90 ms: stepped to (39,6) at 106 ms, before the slide in progress landed. The pace timer restarts from the press, not from the slide.
- Two keys held (Up then Left, Up blocked by wall): only the newest key counts; no fallback to the older way, no diagonal attempt, so the walker never slides along a wall the way the overworld does.
- Far press: a click on a far corridor cell moved one cell in 1.4 s sampling window (the route is read once from the press and walked from a fixed STEP_PACE timer; a step that goes nowhere ends it, nothing re-plans).
- A held key stepped every 250 ms from the press (fine), but any press resets that clock.

## After the change (same probes, same floor)

- Taps at 0/100/160 ms: one cell (36,3); the two mid-slide taps are refused.
- Down held, Right pressed at 90 ms: no step mid-slide; Right steps at 253 ms once the slide landed (newest key wins).
- Up then Left held: Up steps, Left waits for the slide then walks; fallback ways and turning as on the overworld.
- Far press: cells at 13, 645, 875, 1132 ... ms, one cell about every 250 ms, re-planned each step (it bent around the corridor corner).
- The browser window could not be resized below 1200x819 by the tool (innerWidth stayed 1200), so no 390x844 capture.

## Phone pass (Playwright 390x844, touch)

Floor far tap: ~250 ms per cell, 19 cells. Cells beside step or turn; faced wall tapped again calls reach. World far tap and held key: pace timers 249 to 250 ms apart. Nothing to fix.
