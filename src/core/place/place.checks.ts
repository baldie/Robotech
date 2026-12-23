// What place any point of a city is in (#1763), for place.test.ts (one seed) and
// place.sweep.test.ts (the others).
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../math';
import { cityLayout } from '../city/simCity';
import { inSpacyPlace, type SpacyHangar } from '../city/spacyHangar';
import { indoorsAt } from '../city/surface';
import { nestedIn, placeAt, placeClaims, placeWorld, type PlaceWorld } from './place';

/** Points over a city that the shape tests may claim: in and round every building, the bunker rooms, the hangar. */
function samples(world: PlaceWorld): Vec3[] {
	const out: Vec3[] = [];
	for (const b of world.buildings) {
		const { lot } = b;
		const ys = new Set<number>([0.05, 1]);
		for (const p of b.parts) for (const t of [0.05, 0.5, 0.99]) ys.add(p.y0 + (p.y1 - p.y0) * t);
		if (b.bunker) {
			ys.add(b.bunker.deep + 0.05);
			ys.add((b.bunker.deep + b.bunker.ground) / 2);
		}
		for (let i = 0; i <= 4; i++)
			for (let j = 0; j <= 4; j++)
				for (const y of ys)
					out.push({
						x: lot.x0 + ((lot.x1 - lot.x0) * i) / 4,
						y,
						z: lot.z0 + ((lot.z1 - lot.z0) * j) / 4
					});
	}
	for (const h of world.hangars)
		for (const r of [h.hall, h.pad])
			for (let i = 0; i <= 10; i++)
				for (let j = 0; j <= 10; j++)
					for (const y of [h.floor + 0.05, h.floor + 3, h.ceiling - 0.5, h.ground - 2, h.ground])
						out.push({ x: r.x0 + ((r.x1 - r.x0) * i) / 10, y, z: r.z0 + ((r.z1 - r.z0) * j) / 10 });
	return out;
}

/** What place each point of city `seed` is in: place.test.ts and its sweep. */
export function placeChecks(seed: number) {
	describe(`city ${seed}: what place a point is in (#1763)`, () => {
		const layout = cityLayout('?unhangar=on', seed);
		const world = placeWorld(layout);
		const h = world.hangars[0] as SpacyHangar;

		it('no two places claim a point without a stated nesting', () => {
			const bad: string[] = [];
			for (const live of [{}, { deckDown: true }])
				for (const p of samples(world)) {
					const claims = placeClaims(world, p, live);
					for (const a of claims)
						for (const b of claims)
							if (a !== b && !nestedIn(a.kind, b.kind) && !nestedIn(b.kind, a.kind))
								bad.push(
									`${a.kind}/${b.kind} at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`
								);
				}
			expect(bad.slice(0, 5)).toEqual([]);
		});

		it('agrees with the shape tests: indoors is a building’s inside or bunker room; the hangar is the hangar', () => {
			expect(h).toBeTruthy();
			for (const p of samples(world)) {
				const place = placeAt(world, p);
				// Any depot's hangar (#1771), and the one it claims is the building it names.
				const under = world.hangars.find((k) => inSpacyPlace(k, p, false));
				expect(place.kind === 'hangar').toBe(!!under);
				if (under) expect(place.building).toBe(under.building);
				if (place.kind !== 'hangar') expect(place.rules.indoors).toBe(indoorsAt(layout, p));
			}
		});

		it('the lift’s shaft at the street is the street with the deck up, the hangar with it away', () => {
			const deck = { x: h.at.x, y: h.ground, z: h.at.z };
			expect(placeAt(world, deck).kind).toBe('street');
			expect(placeAt(world, deck, { deckDown: true }).kind).toBe('hangar');
			expect(placeAt(world, { ...deck, y: h.ground + 5 }, { deckDown: true }).kind).toBe('street');
			expect(placeAt(world, { ...deck, y: h.floor + 0.05 }).kind).toBe('hangar');
		});
	});
}
