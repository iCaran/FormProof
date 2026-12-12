const weekMs = 7 * 24 * 60 * 60 * 1000;

export function mutationThreshold(score, startedAt, now) {
  const weeks = Math.max(0, Math.floor((now - Date.parse(startedAt)) / weekMs));
  return Math.max(score, Math.min(80, score + 5 * weeks));
}
