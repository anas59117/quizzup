// A departed opponent may be absent from the final server roster. Keep the
// identity already confirmed for this match so results can still open the DM.
export function mergeResultOpponents(known, updates) {
  const players = new Map((known || []).map(player => [player.id, { ...player }]));
  for (const player of Array.isArray(updates) ? updates : []) {
    if (player?.id) players.set(player.id, { ...players.get(player.id), ...player });
  }
  return [...players.values()];
}
