/**
 * Which biome a page opens in. `?biome=city` (#216) drops the fighter into
 * Macross City in today's flight model, to fly over and look at; everything
 * else is the space run a friend's link opens. The arrival that will join
 * them is #215. Its own small module: main.ts reads it on every boot, and the
 * city itself (layout, collision, rendering) loads only when asked for.
 */
export type Biome = 'space' | 'city';

export function pickBiome(search: string): Biome {
	const value = new URLSearchParams(search).get('biome')?.trim().toLowerCase();
	return value === 'city' ? 'city' : 'space';
}

/**
 * The city's seed: `?cityseed=<n>` pins one, for a screenshot or a bug report;
 * otherwise `fallback` (each visit a new city).
 */
export function pickCitySeed(search: string, fallback: () => number): number {
	const value = new URLSearchParams(search).get('cityseed')?.trim();
	const n = value ? Number(value) : NaN;
	return Number.isInteger(n) ? n : fallback();
}
