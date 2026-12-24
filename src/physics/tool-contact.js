// The input loop and the solver must agree on the first load-bearing tick.
// A hard surface takes longer, but the chain never idles against it.
export function motorThreshold(tool, kind, study, role) {
  if(role==='winter-carving'||role==='winter-produce'||role==='winter-cookie')return tool==='saw'?1:2;
  if (tool === 'saw') {
    if (kind === 'metal') return 5;
    if (kind === 'ceramic') return 4;
    if (kind === 'wood') return study === 'shoe-rack' || study === 'bed' ? 2 : 3;
    return 2;
  }
  return kind === 'metal' ? 6 : 5;
}

// Keep motor pressure local to the start of the current cut.
export function advanceContact(state, hit, tool) {
  const prev = state.last,
    reach = tool === 'saw' ? 0.12 : 0.024;
  if (
    !prev ||
    prev.piece !== hit.piece ||
    prev.shard !== hit.shard ||
    (hit.localPoint ?? hit.point).distanceToSquared(prev.localPoint ?? prev.point) > reach * reach ||
    (hit.localNormal && prev.localNormal && hit.localNormal.dot(prev.localNormal) < 0.72)
  ) {
    state.last = hit;
    state.pressure = 0;
    state.threshold = motorThreshold(tool, hit.kind, hit.study, hit.role);
  }
  hit.pressure = ++state.pressure;
  hit.scoring = hit.pressure < state.threshold;
  if (!hit.scoring) state.pressure = 0;
}
