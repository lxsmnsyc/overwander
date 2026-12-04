import type { Pixel, Rgb } from './pixels';

/** The colours a stair is painted in, so it reads as part of the look it is set into */
export interface StairPalette {
  /** The doorway's dark inside, and the deeper dark under it */
  dark: Rgb;
  deep: Rgb;
  /** The doorway's frame: a lit stone on the left and top, a shaded one on the right */
  frameLit: Rgb;
  frameShade: Rgb;
  /** A step's tread and the riser under it */
  tread: Rgb;
  riser: Rgb;
}

/** The columns standing against a hall's walls: the shaft's stone and the capital's trim */
export interface ColumnPalette {
  shaft: Rgb;
  trim: Rgb;
}

/** A carpet laid along the way through a hall, drawn as the board's paving */
export interface CarpetSpec {
  field: Pixel;
  /** The trim worked along the carpet's edge: the outermost pixel and the one inside it */
  trim: Rgb;
  trimLit: Rgb;
}

/** What a kind of dungeon is drawn from: the materials of its floor and walls, and its light */
export interface SkinSpec {
  /** Names the look, so two looks never share a cached tile */
  name: string;
  /** The floor a party walks */
  floor: Pixel;
  /** A trench in the floor, a ledge room's low ground */
  low: Pixel;
  /** The top of a wall, seen over the rock */
  top: Pixel;
  /** The face of a wall, its lower ten rows */
  face: Pixel;
  /** The rim round a wall's top: its outline, and the lit edge inside it */
  lip: Rgb;
  lipLit: Rgb;
  /** A runner laid from the way in to the way on, or none */
  carpet: CarpetSpec | null;
  stair: StairPalette;
  /** What the player's lamp throws, and the colour behind the floor's rock */
  lamp: string;
  backdrop: string;
  /**
   * Whether the walls stand upright and meet at square corners, as a built place's do,
   * rather than falling away in a slope of rock as a cave's or a mountain's do
   */
  upright: boolean;
  /**
   * Whether the place is under the open sky: all its rock draws its top, as a mountain's
   * does, rather than falling away into the dark over a cave's walls
   */
  outdoors: boolean;
  /** Columns standing out of the walls as real geometry, where the look has them */
  columns?: ColumnPalette;
  /** How much light reaches the whole floor, from 0 (the cave's black) to 1: a hall is lit, a lair is not */
  ambient: number;
}
