---
id: incubators-ui
title: Incubator screen
status: todo
priority: could
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-11-23
verify: pnpm exec vitest run test/components/incubators
owns:
  - src/components/incubators/**
  - test/components/incubators/**
shared:
  - src/components/catches/catch-dialog/sheet.tsx
  - src/components/app/GameMenu.tsx
  - src/game/session/walk.ts
  - src/i18n/messages/*.json
provides: []
depends_on:
  - on: incubators
    kind: hard
    why: Calls its server functions and reads the new `incubated` list of the walk report
---

# Incubator screen

## Goal

Let a player put eggs in their three slots and take them out, and see each incubating egg's progress move as they walk. An egg's catch sheet offers "Put in incubator" and "Take out"; a small tray (from the shell's menu, beside the buddy card) shows the three slots.

## Context

- Server side: [incubators](../incubators/brief.md) and its outcome. The report shape is `WalkReport.incubated`.
- Where eggs show today: [BuddyCard.tsx](../../../../../src/components/catches/BuddyCard.tsx), [catch-dialog/sheet.tsx](../../../../../src/components/catches/catch-dialog/sheet.tsx), [catches-list/actions.tsx](../../../../../src/components/catches/catches-list/actions.tsx).
- Skills: `ui-style`, `dialog-layout`, `grid-cards`, `app-logic` (state in `src/game`, read through `createStoreSignal`), `async-reads`, `effect-props`. Every label in en, ja and es.

## Acceptance

- [ ] `pnpm exec vitest run test/components/incubators` covers: the tray with 0 to 3 eggs, the action on an egg's sheet, a full tray disabling the action, and progress after a walk report.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code), and `flush()` after each write in component tests.

## Sizing

M: a small tray, one sheet action and three locales; the rules are in the server node.

## Notes for the worker

- No screenshots are required for a node that only adds a tray, but check the tray at the dialog's width once with `pnpm dev` and stop the server after.
- Show each fact once: the tray shows progress, the sheet shows the action.
