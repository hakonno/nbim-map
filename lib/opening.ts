// From zoom 2 the provider needs nine tiles of about 500 KB each for a wide
// window. One level down, four tiles of about 100 KB hold the same world.
const WIDEST = 1.99;
// A phone needs most of the world in frame to see both continents at once.
const NARROWEST = 0.5;

/**
 * Open mid-Atlantic so the portfolio's two cores (US, Europe) share the first
 * frame, with the surrounding world as context.
 */
export const openingView = (width: number) => ({
  center: { lng: -47, lat: 43 },
  zoom: Math.max(NARROWEST, Math.min(WIDEST, Math.log2(width / 245))),
});
