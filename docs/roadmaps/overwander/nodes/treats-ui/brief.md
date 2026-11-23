---
id: treats-ui
title: Cooking and feeding screens
status: todo
priority: later
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-11-23
verify: pnpm exec vitest run test/components/cooking
owns:
  - src/components/cooking/**
  - test/components/cooking/**
shared:
  - src/components/app/GameMenu.tsx
  - src/components/items/**
  - src/i18n/messages/*.json
provides: []
depends_on:
  - on: treats
    kind: hard
    why: Calls its server functions and reads its cooking rules
---

# Cooking and feeding screens

## Goal

A cooking dialog (pick two to four berries from the bag, see the treat they make and its grade before cooking) opened from the shell's menu, and a feed action on a treat in the bag that picks a pokemon and shows the liked-flavour bonus before it is given.

## Context

- Rules and server: [treats](../treats/brief.md) and its outcome (`cook`, `feed`, the flavour table).
- Item tray conventions: `grid-cards`, `paged-lists`; dialogs: `dialog-layout`, `dialog-transitions`; state: `app-logic`, `async-reads`, `effect-props`; also `ui-style`. Every label in en, ja and es.

## Acceptance

- [ ] `pnpm exec vitest run test/components/cooking` covers: choosing 2 to 4 berries, the previewed treat updating, cook disabled outside that range, and the feed preview showing the bonus for a matching nature.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code), with `flush()` after each write in component tests.

## Sizing

M: two dialogs on existing primitives and three locales; the rules are in the server node.

## Notes for the worker

- Show each fact once, fit the dialog's tray, and stop any `pnpm dev` you start.
