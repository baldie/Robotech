import { describe, expect, it } from 'vitest';
import { buildCity, triangleCounts } from './build';
import { RUBBLE_MIN_TRIS } from './rubble';
import { macrossCity } from '../../core/city/city.fixtures';

// Building destruction (#454): the rubble is drawn inside the building's own
// triangles, so the city's line (build.test, lobbies.checks: 449,991 of
// 450,000 at worst on a desktop) is the same with it on as with it off.
describe('ruins in the city geometry (#454)', () => {
	for (const [seed, lowPower] of [
		[29, false],
		[11, true],
		[5, false]
	] as const) {
		const layout = macrossCity(seed);
		const plain = buildCity(layout, { lowPower });
		const ruined = buildCity(layout, { lowPower, ruins: true });

		it(`adds no triangle to the city, seed ${seed}${lowPower ? ', low power' : ''}`, () => {
			expect(triangleCounts(ruined)).toEqual(triangleCounts(plain));
			ruined.tiles.forEach((t, i) => expect(t.indices).toEqual(plain.tiles[i]!.indices));
		});

		it(`draws every building's rubble in no more triangles than the building, seed ${seed}`, () => {
			const ruins = ruined.ruins!;
			expect(ruins).toHaveLength(layout.buildings.length);
			let least = Infinity;
			for (const r of ruins) {
				const body = r.ranges[0]!;
				expect(body.count).toBeGreaterThanOrEqual(RUBBLE_MIN_TRIS * 3);
				expect(r.rubble.length).toBeGreaterThan(0);
				expect(r.rubble.length).toBeLessThanOrEqual(body.count);
				least = Math.min(least, body.count / 3);
				// Its vertices are its body's tile's, past what any triangle drew.
				const tile = ruined.tiles[body.tile]!;
				for (const k of r.rubble) expect(k).toBeLessThan(tile.vertexCount);
			}
			expect(least).toBeGreaterThanOrEqual(RUBBLE_MIN_TRIS);
		});

		it(`gives every range to a building that drew it, seed ${seed}`, () => {
			for (const r of ruined.ruins!)
				for (const range of r.ranges) {
					expect(range.count % 3).toBe(0);
					expect(range.start + range.count).toBeLessThanOrEqual(
						ruined.tiles[range.tile]!.indices.length
					);
				}
			expect(ruined.signOwners).toHaveLength(layout.signs.length);
			expect(ruined.beaconOwners).toHaveLength(ruined.beacons.length);
		});
	}
});
