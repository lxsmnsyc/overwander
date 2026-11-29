# Log: dungeon-lairs

- Surveyed the earlier kinds; the gate loader, `registerDungeonGate`, shade cells, the lair gate style and `LAIR_THEMES` were in already.
- First plan used `ChunkSnapshot.canHostLair` in the gate plan; the value import of `ChunkSnapshot` in a kind file moved the first generation's fingerprint through a load cycle. Dropped it: a gate beside a lair that cannot host a legendary is locked instead.
- Gates beside only 4 lairs in 10 with the two-step ring; `reach: 6` gives 6 in 10, the rest are sea lairs.
