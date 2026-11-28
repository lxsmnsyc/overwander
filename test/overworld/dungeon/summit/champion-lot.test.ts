import { beforeAll, describe, expect, it } from 'vitest';
import registerGameData from '../../../../src/data/index';
import { LEGENDS, LEGEND_NAMES } from '../../../../src/data/overworld/experts';
import Landmark from '../../../../src/data/overworld/landmark';
import { favorsEverything } from '../../../../src/data/overworld/weather';
import challengerOf from '../../../../src/game/overworld/challengers';
import { DUNGEON_WINDOW } from '../../../../src/model/dungeon-record';
import { chunkOfCell } from '../../../../src/overworld/chunk';
import ChunkSnapshot from '../../../../src/overworld/chunk-snapshot';
import getWorld from '../../../../src/overworld/current';
import { CHUNK_CELLS } from '../../../../src/overworld/grid';
import { type Lot as TownLot, getTownLots, townOfRegion } from '../../../../src/overworld/town';

beforeAll(() => {
  registerGameData();
});

/** How many three-hour windows each town is read over */
const WINDOWS = 240;

/** The name of every legend, as a challenger would carry it */
function listLegendNames(): Set<string> {
  const names = new Set<string>();

  for (const legend of LEGENDS) {
    names.add(LEGEND_NAMES[legend]);
  }
  return names;
}

/**
 * Read one town lot over every window: nobody named a legend stands
 * there, and a stored Champion row stages nobody. Answers how many of
 * the windows had the sky that once seated a legend every time
 */
function checkLot(lot: TownLot, names: Set<string>): number {
  const chunkX = chunkOfCell(lot.x);
  const chunkY = chunkOfCell(lot.y);
  const chunk = getWorld().getChunk(chunkX, chunkY);
  const cell = (lot.y - chunkY * CHUNK_CELLS) * CHUNK_CELLS + (lot.x - chunkX * CHUNK_CELLS);
  let kindSkies = 0;

  for (let window = 0; window < WINDOWS; window++) {
    const snapshot = new ChunkSnapshot(chunk, window * DUNGEON_WINDOW);

    if (favorsEverything(snapshot.npcWeather)) {
      kindSkies += 1;
    }
    expect(challengerOf(snapshot, Landmark.Champion, cell)).toBeNull();
    expect(names.has(challengerOf(snapshot, lot.landmark, cell)?.name ?? '')).toBe(false);
  }
  return kindSkies;
}

describe('the Champion lot', () => {
  it('seats no legend in any town, over many windows and every sky', () => {
    const world = getWorld();
    const names = listLegendNames();
    let towns = 0;
    let kindSkies = 0;

    for (let regionY = -2; regionY < 2; regionY++) {
      for (let regionX = -2; regionX < 2; regionX++) {
        const town = townOfRegion(world, regionX, regionY);

        for (const lot of town == null ? [] : getTownLots(world, town)) {
          expect(lot.landmark).not.toBe(Landmark.Champion);
          kindSkies += checkLot(lot, names);
        }
        towns += town == null ? 0 : 1;
      }
    }
    expect(towns).toBeGreaterThan(0);
    expect(kindSkies).toBeGreaterThan(0);
    // The seat roll is gone from the snapshot altogether
    expect('getLegend' in ChunkSnapshot.prototype).toBe(false);
  });
});
