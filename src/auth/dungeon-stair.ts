import { requireReader } from '../server/auth';
import check, { TOKEN } from '../server/validate';
import { readStairBoard as readBoardOnServer } from '../server/dungeon-stair';
import type { StairBoard } from '../data/overworld/dungeon-stair';
import { readOnly } from './server-calls';
import getIdToken from './session';

/**
 * The Endless Stair's leaderboard as the browser reads it: the best
 * floors of every player, which any signed-in player may see, and the
 * reader's own line
 */
export default async function readStairBoard(): Promise<StairBoard> {
  return readStairBoardOnServer(await getIdToken());
}

async function readStairBoardOnServer(token: string): Promise<StairBoard> {
  'use server';
  check(TOKEN, token);
  return readBoardOnServer(await requireReader(token));
}
readOnly(readStairBoardOnServer);
