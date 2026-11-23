---
id: effect-shape-lint
title: Lint the Solid 2.0 effect shape
status: todo
priority: could
type: chore
outline: false
milestone: later
size: S
spike: false
gate: false
verify: pnpm exec vitest run test/lint/effect-shape.test.ts
owns:
  - test/lint/**
shared:
  - oxlint.config.ts
  - package.json
provides: []
depends_on:
  - on: solid-2
    kind: hard
    why: The rules check 2.0 code
---

# Lint the Solid 2.0 effect shape

## Goal

Catch two Solid 2.0 mistakes before they run: an expression-body arrow as `createEffect`'s second argument (a returned non-function stops reactivity app-wide) and `onCleanup` called directly inside `onSettled` (it throws). A third, optional check pairs a default-less `createContext` with a null check after `useContext`.

## Context

- Source: the `solid-2-conventions` outcome, follow-ups (see git history, `95823e3bc^`). The rules are written in `.claude/skills/effect-props/SKILL.md` and [src/components/CLAUDE.md](../../../../../src/components/CLAUDE.md).
- A scan with a parser at `deb76973a` found 83 `createEffect` and `createRenderEffect` calls, and no violation of either rule, so this node prevents a regression and fixes nothing.
- oxlint (1.89, [oxlint.config.ts](../../../../../oxlint.config.ts)) has no built-in rule for either. TypeScript here is 7.x, so the `typescript` package has no JS compiler API. Two routes: an oxlint JS plugin if this version supports `jsPlugins`, or a test under `test/lint/` that parses `src` with `oxc-parser` (present in the lockfile through oxlint's tooling; add it as a dev dependency). Try the plugin first (15 minutes); fall back to the test.
- There is a precedent for a repo-wide source test: [test/server/ledger-coverage.test.ts](../../../../../test/server/ledger-coverage.test.ts).

## Acceptance

- [ ] `pnpm exec vitest run test/lint/effect-shape.test.ts` (or `rtk proxy pnpm exec oxlint src test`, if done as a plugin) fails on a fixture with each mistake and passes on the real tree.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

S: one small checker and a fixture file; uncertainty only in whether oxlint's JS plugins work at this version.

## Notes for the worker

- A fixture with a violation must not sit under `src` or the real run would fail; keep fixtures as strings in the test.
- A concise arrow is fine as the first argument (the compute); only the second is checked.
