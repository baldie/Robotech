// Every interior piece the inside views would build has something to draw
// (#1384), shared by two test files (#472):
//
//   interiorMesh.test.ts         a sample of one city, two of every special
//                                kind (prefabs and landmark towers, depots,
//                                bunkers, tall lobbies) and a spread of the rest;
//   interiorMesh.sweep.test.ts   every building of several cities.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { hasFloors, interiorFor } from '../../core/city/interior';
import type { Building, CityLayout } from '../../core/city/layout';
import { cityLayout } from '../../core/city/simCity';
import { hasGeometry } from './index';
import { buildInterior, type InteriorOptions } from './interior';

/** What insideViews lays out for a building: the whole inside, and a lobby through its door. */
export const VIEW_KINDS: readonly (readonly [string, InteriorOptions])[] = [
	['full', { leaves: false }],
	['lobby', { leaves: false, floors: [0], lite: true }]
];

/** The kinds of building there are few of, which a sample must always hold. */
const KINDS: readonly ((b: Building) => boolean)[] = [
	(b) => !!b.prefab,
	(b) => !!b.depot,
	(b) => !!b.bunker,
	(b) => !!b.tallLobby
];

export const special = (b: Building): boolean => KINDS.some((k) => k(b));

/** A sample of a city: the first `each` of every special kind, and every `every`th building. */
export function sampleIds(city: CityLayout, each = 2, every = 60): number[] {
	const ids = new Set<number>();
	for (const kind of KINDS) {
		let n = 0;
		city.buildings.forEach((b, id) => {
			if (n < each && kind(b)) {
				ids.add(id);
				n++;
			}
		});
	}
	city.buildings.forEach((_, id) => id % every === 0 && ids.add(id));
	return [...ids].sort((a, b) => a - b);
}

/** The pieces of a city's buildings that would reach toMesh with nothing in them. */
export function emptyPieces(city: CityLayout, ids: readonly number[]): string[] {
	const out: string[] = [];
	for (const id of ids) {
		const b = city.buildings[id]!;
		const inside = interiorFor(city, id);
		// A sealed building gets no inside view at all (#1380, insideViews).
		if (!hasFloors(inside)) continue;
		for (const [kind, options] of VIEW_KINDS) {
			const g = buildInterior(inside, b, options);
			if (!hasGeometry(g.solid)) out.push(`building ${id} ${kind}: no solid`);
			if (g.glass.indices.length && !hasGeometry(g.glass))
				out.push(`building ${id} ${kind}: glass`);
		}
	}
	return out;
}

export function interiorMeshChecks(seeds: readonly number[], pick: (city: CityLayout) => number[]) {
	for (const seed of seeds) {
		it(`city ${seed}: every interior piece a view would build has positions`, () => {
			const city = cityLayout('', seed);
			const ids = pick(city);
			expect(ids.length).toBeGreaterThan(0);
			expect(emptyPieces(city, ids)).toEqual([]);
		});
	}
}
