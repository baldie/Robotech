// The city's triangle budget at its heaviest seeds (#297), shared by two test
// files (#472): build.test.ts checks seed 29, the heaviest on both lines, in
// ci:fast; build.sweep.test.ts the three heaviest, in `npm test`, `npm run ci`
// and CI's `ci` job.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { HEAVIEST_CITY } from '../../core/city/fxBudget';
import { cityLayout } from '../../core/city/layout';
import { macrossCity } from '../../core/city/levels';
import { buildCity, triangleCounts } from './build';

const total = (g: ReturnType<typeof buildCity>) =>
	Object.values(triangleCounts(g)).reduce((a, b) => a + b, 0);

/** Registers the budget test over `seeds`. */
export function budgetChecks(seeds: readonly number[]) {
	it('holds the budget at the worst of seeds 0-39, levels on, and the city at 16 draw calls', () => {
		let worstFull = 0,
			worstLite = 0;
		// Measured over seeds 0-39 with the levels on (#297), the varied roofs (#337) and the
		// cornices (#419, 8 triangles a box part) and the headhouses and roof rails of #409,
		// which only add: 29 is the heaviest city on both (436,079 full, 231,343 low power);
		// with the hold's dressing (#670), 436,175 and 232,561, 11 next (434,766 and 231,450);
		// 11 the next (434,259 and 230,069), then 2 full (429,309) and 27 low power (229,538).
		// With #664's avenue and superblocks (the standard) and the hold's dressing, 11 is the
		// heaviest (428,208 full, 223,102 low power), then 29 (425,334 full) and 30 (222,586 low):
		// lighter, the buildings it clears outweighing its paint and trees. The figures above
		// stay the budget, the grid city's; the grid itself was retired in #717.
		// With #672's hull (the standard: rounded corners, bulges, the bent street), lighter
		// again, the hull's faces and the bent street's paint outweighed by the lots it clears:
		// 11 the heaviest (420,544 full, 220,328 low power). With `?hulledge=off`, each
		// figure above to the triangle. Re-measure if a round adds geometry.
		for (const seed of seeds)
			for (const l of [macrossCity(seed), macrossCity(seed, { hull: false })]) {
				const f = buildCity(l, { lowPower: false });
				const w = buildCity(l, { lowPower: true });
				worstFull = Math.max(worstFull, total(f));
				worstLite = Math.max(worstLite, total(w));
				// One draw call per tile, the hold (the tram's train rides in it), the lane paint, the window glass and the signs.
				expect(f.tiles.filter((t) => t.indices.length).length + 3 + (f.signs.length ? 1 : 0)).toBe(
					16
				);
			}
		expect(worstFull).toBeLessThan(450_000);
		expect(worstLite).toBeLessThan(300_000);
		// The figure the whole line is summed from (core/city/fxBudget, #519): a
		// heavier city eats the glass's, the lobbies' or the effects' room.
		expect(worstFull).toBeLessThanOrEqual(HEAVIEST_CITY.desktop);
		expect(worstLite).toBeLessThanOrEqual(HEAVIEST_CITY.lowPower);
		// Three cities a seed since #672 (the straight-walled grid city is still the budget's).
	}, 90_000);
}

export const layout = cityLayout(5);
export const full = buildCity(layout, { lowPower: false });
export const lite = buildCity(layout, { lowPower: true });
export const drawn = (g: typeof full) =>
	Object.values(triangleCounts(g)).reduce((a, b) => a + b, 0);
