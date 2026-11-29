---
id: garden-ui
title: Garden screen
status: todo
priority:
type: feature
story: garden
outline: false
milestone:
size: M
spike: false
gate: false
verify: pnpm exec vitest run test/components/garden
owns:
  - src/components/garden/**
  - test/components/garden*
shared:
  - src/components/app/**
  - src/i18n/**
depends_on:
  - on: garden-core
    kind: hard
    why: the screen calls garden-core's server functions and reads its plot rules; there is no frozen contract for them to stub
---

# Garden screen

## Goal

The garden dialog, opened from the shell's menu: four plots, each showing its berry and stage with a countdown to the next, and the actions the stage allows (plant from the bag, water, mulch, pick, clear). Every label in en, ja and es.

## Context

- Story brief: [garden](../garden/brief.md). The rules and server functions are garden-core's outcome.
- UI rules: [src/components/CLAUDE.md](../../../../../src/components/CLAUDE.md) and the `dialog-layout`, `dialog-transitions`, `async-reads`, `grid-cards` and `app-logic` skills. The approved redesign boards are on the Field Kit canvas; a garden board is added there before building.
- Berry sprites already exist for the bag; reuse them for planted berries rather than drawing new art.

## Acceptance

- [ ] Component tests under `test/components/garden` cover each plot stage's actions and an empty patch.
- [ ] The dialog opens from the menu in `pnpm dev`, and planting, watering and picking work end to end against `pnpm db`.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: one dialog and its tests, known patterns in this repo; translations add files, not uncertainty.

## Notes for the worker

- Board first: add a Garden board to the Field Kit canvas and build to it (an approved board is the spec).
- A countdown is display only; the server decides the stage when a pick arrives.
