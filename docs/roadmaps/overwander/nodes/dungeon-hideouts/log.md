# Log: dungeon-hideouts

- The entrance resolver is clock-free, so the window rule is a new optional `isOpen` on the kind's entrance (change request v17 to v18).
- The boss's roll moved from the stop's local window to a zone-free draw per cell and UTC dungeon window, so the server can check it. Same odds (1 in 64).
- Pre-existing failures in db tests, not caused here: `dungeon-victory-road` "pays each room fight once per window" and `dungeon-standings` kind 2 (the lair has a prize row and no walk in the ledger case).
