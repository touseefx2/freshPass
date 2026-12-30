/** Whose order it is: one login can be a business, staff or customer. */
export function tileOrderOwner(
  userRole: string | null | undefined,
  id: number | null | undefined,
): string | null {
  return userRole && id != null ? `${userRole}:${id}` : null;
}

/** Put each key of `extra` right after the one before it in `reference`. */
function insertMissing(
  base: string[],
  reference: readonly string[],
): string[] {
  const result = [...base];
  reference.forEach((key, index) => {
    if (result.includes(key)) return;
    const previous = index > 0 ? result.indexOf(reference[index - 1]) : -1;
    result.splice(previous + 1, 0, key);
  });
  return result;
}

/**
 * Tiles in the saved order. A tile the saved order doesn't know (new in the
 * app, or its feature was just turned on) goes to its default place.
 */
export function applyTileOrder<T extends { key: string }>(
  tiles: T[],
  saved: readonly string[] | null | undefined,
): T[] {
  if (!saved?.length) return tiles;
  const order = insertMissing(
    [...new Set(saved)],
    tiles.map((tile) => tile.key),
  );
  const byKey = new Map(tiles.map((tile) => [tile.key, tile]));
  return order.flatMap((key) => byKey.get(key) ?? []);
}

/**
 * The order to save after a drag. Tiles not on screen now (another plan, a
 * switched-off feature) keep their place next to the same neighbour.
 */
export function mergeTileOrder(
  visible: string[],
  saved: readonly string[] | null | undefined,
): string[] {
  return insertMissing(visible, saved ?? []);
}
