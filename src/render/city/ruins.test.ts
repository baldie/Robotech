import { describe, expect, it } from 'vitest';
import { macrossCity } from '../../core/city/levels';
import { wearsRelief } from '../../core/city/relief';
import { DEBRIS_RESERVE } from '../../core/city/reliefRuin';
import { buildCity, triangleCounts } from './build';
import { RUBBLE_MIN_TRIS } from './rubble';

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

		// #1291: the facade relief's debris on a heap takes only what the rubble left
		// unspent of the building's own triangles (CityRuins debrisRoom), so the swap
		// still costs no more than the building, whatever stage it fell from.
		it(`leaves room for the relief's debris inside each building's triangles, seed ${seed}`, () => {
			let roomy = 0,
				wearers = 0;
			ruined.ruins!.forEach((r, id) => {
				const own = r.ranges.reduce((n, range) => n + range.count, 0) / 3;
				const room = own - r.rubble.length / 3;
				expect(room, `building ${id}`).toBeGreaterThanOrEqual(0);
				if (!wearsRelief(layout, id)) return;
				wearers++;
				// Room for a head or a sill (10) at least.
				if (room >= 10) roomy++;
			});
			// Most relief-wearing buildings have room for some debris; the smallest shops, and
			// a phone's cheaper shells, less or none (rubbleDebris leaves out what will not fit).
			expect(roomy).toBeGreaterThan(wearers / 3);
			expect(DEBRIS_RESERVE).toBeLessThanOrEqual(96);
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

		// #581: a building coming down is drawn again on a mesh of its own while
		// it sinks, and its triangles leave the tiles; the frame draws no more.
		it(`draws a sinking building whole, and no more than the tiles gave up, seed ${seed}`, () => {
			layout.buildings.forEach((b, id) => {
				const r = ruined.ruins![id]!;
				const own = r.ranges.reduce((n, range) => n + range.count, 0);
				const geo = ruined.sinking!(id);
				expect(geo.indices.length).toBeGreaterThanOrEqual(r.ranges[0]!.count);
				expect(geo.indices.length).toBeLessThanOrEqual(own);
				// In world metres, where it stands: nothing far over its top.
				const top = Math.max(...b.parts.map((p) => p.y1));
				for (let k = 1; k < geo.positions.length; k += 3)
					expect(geo.positions[k]!).toBeLessThanOrEqual(top + 25);
			});
			// Drawing one again leaves the city as it was built.
			expect(triangleCounts(ruined)).toEqual(triangleCounts(plain));
		});
	}
});
