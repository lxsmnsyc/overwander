---
id: sprite-audit
title: Audit every pokemon sheet
status: todo
priority: should
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
added: 2026-12-02
risk: low
verify: pnpm exec vitest run test/canvas
owns:
  - scripts/sprites/audit.ts docs/sprites/audit.md test/canvas/sprite-audit*
shared: []
provides: []
depends_on: []
---

# Audit every pokemon sheet

## Goal

Check every shipped species and form sheet under `public/sprites/pokemon/` and list what is wrong with each, so the art can be fixed or reported upstream.

## Context

- Source: the maintainer, 2026-12-02. Scope is pokemon sheets only (not charsets, NPCs or tiles).
- The `sprite-sheet-layout` skill holds the format and its rules; `../SpriteCollab/compact/README.md` is the authority on `sheet.json` and `frames.bin`; `src/canvas/sprites/sheet.ts` is the reader.

## Acceptance

- [ ] `scripts/sprites/audit.ts` reads every sheet and reports, per species and form:
  - a missing clip of the bare six (`MINIMUM_CAST`), and of the other four (`COMMON_CAST`) as a lesser note;
  - a clip missing a direction, or with frames of zero size;
  - coats packed to a different layout than the regular one, or a missing shiny, or a female listed but not shipped;
  - anchors absent where the clip needs them (shadow on every clip, hands and head on `Attack`), or far outside the box;
  - frame boxes far larger than the pokemon's own size, which draw it small or offset;
  - frame durations that play far faster or slower than the clip's peers (see the `sprite-fps` skill);
  - a species or form the game registers with no sheet, and a sheet no species uses.
- [ ] `docs/sprites/audit.md` lists the findings grouped by kind, with counts, worst cases first.
- [ ] A contact sheet render of the worst twenty, shown to the maintainer.
- [ ] Fixes that are this game's (a wrong path, a form pointed at the wrong sheet, a bad fps entry) are made; art gaps are listed for upstream and not patched.
- [ ] A test runs the audit's hard checks (missing bare six, missing sheet, layout mismatch) so they cannot come back.
- [ ] Typecheck and oxlint on touched files pass.
