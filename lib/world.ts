// On zoom 0 to 3 most of each tile of the provider is place names that the map
// never draws, so this site serves its own copies (scripts/world-tiles.mjs).
// The addresses have no version: old and new tiles fit together. If the
// provider changes its addresses, nothing matches and the map simply uses the
// provider's tiles again.
const WORLD =
  /^https:\/\/tiles\.openfreemap\.org\/planet\/[^/]+\/([0-3]\/\d+\/\d+\.pbf)$/;

/** Where to load a tile from. The map still knows it by the provider's address. */
export const worldTile = (url: string) =>
  // Absolute, because MapLibre loads tiles in a worker.
  url.replace(WORLD, (_, tile) => `${location.origin}/world/${tile}`);
