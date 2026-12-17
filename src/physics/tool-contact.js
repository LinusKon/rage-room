// Both the game history and the rigid-body solver must agree on exactly
// which motor sample commits damage. Unsupported surfaces never accumulate it.
export function motorThreshold(tool, kind) {
  if (tool === 'saw') return kind === 'wood' || kind === 'plastic' ? 3 : Infinity;
  return kind === 'metal' ? 6 : 5;
}
