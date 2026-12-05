/**
 * Whether a cell is split along its far right to near left diagonal. A wall's corner
 * cell has one corner apart from the other three, and is split through that corner,
 * so each half is the slope of one of the two walls that meet there. Any other cell
 * is split along the diagonal joining the two corners nearest in height
 */
export default function findCornerDiagonal(
  farLeft: number,
  farRight: number,
  nearRight: number,
  nearLeft: number,
): boolean {
  // A far left or near right corner apart from the other three: split through those two
  if (farRight === nearLeft && (farRight === nearRight) !== (farRight === farLeft)) {
    return false;
  }
  // A far right or near left corner apart from the other three: split through those two
  if (farLeft === nearRight && (farLeft === nearLeft) !== (farLeft === farRight)) {
    return true;
  }
  return Math.abs(farRight - nearLeft) < Math.abs(farLeft - nearRight);
}
