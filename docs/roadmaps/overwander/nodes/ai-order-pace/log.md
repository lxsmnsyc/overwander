# Log: ai-order-pace

- Work did not exist yet: `Trainer.command` looped over every waiting unit.
- Added `ORDER_PACE` (250) and `TrainerSkill.pace` in skill.ts; `Trainer.lastOrder` in trainer.ts; `command` returns early inside the pace and casts one order otherwise.
- idle.ts passes only idle units, so a unit already casting is never in the list; tests mirror that.
- Updated trainer.test.ts (two units now take two calls), docs/engine/ai.md, and the two openings snapshots.
- ai:sim (60, level 50, size 3): average length 16.2s, 0 timed out, 2 drawn (baseline 15.9s, 0, 1).
