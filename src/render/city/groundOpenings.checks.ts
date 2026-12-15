// Where the street opens to something below it (#1306): no two surfaces
// fight. Shared by groundOpenings.test.ts (a sample of seeds, in ci:fast) and
// groundOpenings.sweep.test.ts (every bunker and mouth of forty cities), as
// #472 asks.
//
// The city has two openings in its ground: each depot bunker's stair well
// (#1074, core/city/bunker), inside its blockhouse, and the road tunnel's two
// mouths (#671, core/city/tunnel). The tram's stations stand up on pylons
// (#932) and nothing has a basement, so these are all of them.
//
// What fought: the paving was cut flush with the bunker's well, so its kerb
// (0 to 0.25 m) lay in the plane of the well's lip, the blockhouse floor's
// edge the inside draws from the street up to the landing (render/city/interior
// holeRim), facing the same way over the same ground. Each opening's edge has
// one owner now (core/city/bunker PIT_LIP); these checks hold every face drawn
// round it, the city's tiles and the bunker's inside merged, to that.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { bunkersOf, type Bunker } from '../../core/city/bunker';
import { interiorFor } from '../../core/city/interior';
import type { CityLayout, Rect } from '../../core/city/layout';
import { macrossCity } from '../../core/city/levels';
import { withDepots } from '../../core/depot/depots';
import { buildCity } from './build';
import { coplanarOverlaps } from './coplanar';
import type { Geo } from './geometry';
import { buildInterior } from './interior';

type Mesh = Pick<Geo, 'positions' | 'indices'>;

/** A city as the game lays it with Repair on: its tunnel, its bunkers. */
export function openingsCity(seed: number): CityLayout {
	return withDepots(macrossCity(seed, { tunnel: true }));
}

/** The triangles of `meshes` with a corner inside `near`, merged into one list. */
function gather(meshes: readonly Mesh[], near: (x: number, y: number, z: number) => boolean) {
	const pos: number[] = [];
	const idx: number[] = [];
	for (const m of meshes) {
		const p = m.positions;
		for (let t = 0; t < m.indices.length / 3; t++) {
			const v = [0, 1, 2].map((k) => m.indices[t * 3 + k]! * 3);
			if (!v.some((i) => near(p[i]!, p[i + 1]!, p[i + 2]!))) continue;
			for (const i of v) {
				idx.push(pos.length / 3);
				pos.push(p[i]!, p[i + 1]!, p[i + 2]!);
			}
		}
	}
	return { pos, idx };
}

const box = (r: Rect, pad: number, y0: number, y1: number) => (x: number, y: number, z: number) =>
	x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad && y > y0 && y < y1;

const round = (v: readonly number[]) => v.map((x) => Math.round(x * 100) / 100).join(', ');

/** Which way a bunker faces the street, for the record of which were checked. */
const facing = (b: Bunker) =>
	b.out[0] < 0 ? 'x0' : b.out[0] > 0 ? 'x1' : b.out[1] < 0 ? 'z0' : 'z1';

/**
 * Every bunker's well in `layout`: the city's tiles and its inside, from a
 * metre round the blockhouse and from under the room's ceiling to over the
 * landing, in one list; the overlaps found, and which way each one faced.
 */
export function bunkerOpeningFights(
	layout: CityLayout,
	tiles: readonly Mesh[],
	limit = Infinity
): { found: string[]; fronts: string[] } {
	const found: string[] = [];
	const fronts: string[] = [];
	for (const { building, bunker: b } of bunkersOf(layout).slice(0, limit)) {
		fronts.push(facing(b));
		const inside = buildInterior(interiorFor(layout, building), layout.buildings[building]!);
		const { pos, idx } = gather(
			[...tiles, inside.solid, inside.glass],
			box(b.house, 1, b.ground - 1, b.floor + 1)
		);
		for (const f of coplanarOverlaps(pos, idx, { limit: 5 }))
			found.push(
				`bunker ${building} (front ${facing(b)}) at ${round(f.at)}: ${f.area.toFixed(3)} m², ${(f.apart * 1000).toFixed(1)} mm apart, facing ${f.normal.map(Math.round).join(', ')}`
			);
	}
	return { found, fronts };
}

/** Each tunnel mouth in `layout`: the tiles round its trench, from its road up past the street. */
export function mouthFights(layout: CityLayout, tiles: readonly Mesh[]): string[] {
	const t = layout.tunnel;
	if (!t) return [];
	const found: string[] = [];
	for (const m of t.mouths) {
		const r = { x0: m.x0, x1: m.x1, z0: t.z0, z1: t.z1 };
		const { pos, idx } = gather(tiles, box(r, 2, t.road - 1, 2));
		for (const f of coplanarOverlaps(pos, idx, { limit: 5 }))
			found.push(
				`tunnel mouth at ${round(f.at)}: ${f.area.toFixed(3)} m², ${(f.apart * 1000).toFixed(1)} mm apart, facing ${f.normal.map(Math.round).join(', ')}`
			);
	}
	return found;
}

/**
 * Registers the checks over `seeds`, each seed's first `limit` bunkers (all
 * of them by default). With `allFronts`, also that the seeds between them put
 * a bunker's front on each of the four sides, so every way a well is turned
 * was checked.
 */
export function groundOpeningChecks(
	seeds: readonly number[],
	{ limit = Infinity, allFronts = false }: { limit?: number; allFronts?: boolean } = {}
) {
	const fronts = new Set<string>();
	for (const seed of seeds)
		it(`seed ${seed}: no two faces fight at a bunker's well or a tunnel mouth`, () => {
			const layout = openingsCity(seed);
			const city = buildCity({ ...layout, props: [], highway: null }, { lowPower: false });
			const bunkers = bunkerOpeningFights(layout, city.tiles, limit);
			expect(bunkers.fronts.length).toBeGreaterThan(0);
			expect(layout.tunnel).toBeTruthy();
			for (const f of bunkers.fronts) fronts.add(f);
			expect([...bunkers.found, ...mouthFights(layout, city.tiles)]).toEqual([]);
		});
	if (allFronts)
		it('checked a bunker turned to each side of its lot', () => {
			expect([...fronts].sort()).toEqual(['x0', 'x1', 'z0', 'z1']);
		});
}
