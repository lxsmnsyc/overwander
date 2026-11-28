import { createIconEmblem } from './emblems';
import {
  GateStyle,
  createCrystalCap,
  createPointCap,
  hasGateStyle,
  registerGateStyle,
} from './registry';

/**
 * The first two styles as the approved mockup draws them, for
 * `/demo/board` while their dungeons are not built. A kind that registers
 * its own style first keeps it: this only fills in the ones still missing,
 * and the game itself never calls it.
 */
export default function registerDemoGateStyles(): void {
  const looks = [
    {
      style: GateStyle.LeagueGate,
      trim: '#c79a2c',
      cap: createPointCap('#e0b03a'),
      emblem: createIconEmblem('league'),
    },
    {
      style: GateStyle.LegendaryLair,
      trim: '#7b4fc0',
      cap: createCrystalCap('#9a6ee0'),
      emblem: createIconEmblem('lair'),
    },
  ];

  for (const { style, trim, cap, emblem } of looks) {
    if (!hasGateStyle(style)) {
      registerGateStyle(style, { trim, caps: cap, emblem });
    }
  }
}
