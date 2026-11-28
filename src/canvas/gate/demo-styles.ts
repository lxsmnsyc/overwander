import { paintPlainEmblem } from './emblem';
import {
  GateStyle,
  createCrystalCap,
  createOrbCap,
  createPointCap,
  hasGateStyle,
  registerGateStyle,
} from './registry';

/**
 * The first three styles as the approved mockup draws them, for
 * `/demo/board` while their dungeons are not built. A kind that registers
 * its own style first keeps it: this only fills in the ones still missing,
 * and the game itself never calls it.
 */
export default function registerDemoGateStyles(): void {
  const looks = [
    { style: GateStyle.LeagueGate, trim: '#c79a2c', cap: createPointCap('#e0b03a') },
    { style: GateStyle.HallOfFame, trim: '#3f6fd1', cap: createOrbCap('#4f7fe0') },
    { style: GateStyle.LegendaryLair, trim: '#7b4fc0', cap: createCrystalCap('#9a6ee0') },
  ];

  for (const { style, trim, cap } of looks) {
    if (!hasGateStyle(style)) {
      registerGateStyle(style, { trim, caps: cap, emblem: paintPlainEmblem });
    }
  }
}
