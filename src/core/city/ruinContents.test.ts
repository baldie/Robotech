import { describe, expect, it } from 'vitest';
import { createProtoculture } from '../onfoot/protoculture';
import { createFootWorld } from '../onfoot/world';
import { bayCandidates } from '../spare/bays';
import { cityProxies } from './biome';
import { interiorFor } from './interior';
import { macrossCity } from './levels';
import { pickupGuess, type Pickup } from './protoculture';
import { placeSupplies } from './supplies';
import { footprintOf, rubbleShape, terraceBoxes } from './ruin';
import { CONTENTS, pileTop, ruinPickups, scatterPickups } from './ruinContents';
import { ceilingSpots, HAZE } from './wreck';
import { seeded } from '../breach/random';

const layout = macrossCity(5, { hull: false });
/** Buildings that hold protoculture, by the roll. */
const hiding = layout.buildings
	.map((_, id) => id)
	.filter((id) => pickupGuess(layout, id).length > 0)
	.slice(0, 12);
const own = (id: number) =>
	pickupGuess(layout, id).map((f) => ({
		id: `${id}.${f.floor}`,
		kind: 'crystal' as const,
		floor: f.floor
	}));

describe('a fallen building’s protoculture (#531)', () => {
	it('is partly thrown onto its rubble, at least one, the rest buried; the same every time', () => {
		let thrown = 0,
			had = 0;
		for (const id of hiding) {
			const shape = rubbleShape(layout, id);
			const out = scatterPickups(layout, id, shape, own(id));
			expect(out.length).toBeGreaterThanOrEqual(1);
			expect(out.length).toBeLessThanOrEqual(own(id).length);
			expect(scatterPickups(layout, id, shape, own(id))).toEqual(out);
			thrown += out.length;
			had += own(id).length;
		}
		expect(thrown).toBeLessThan(had);
		expect(scatterPickups(layout, hiding[0]!, rubbleShape(layout, hiding[0]!), [])).toEqual([]);
		expect(CONTENTS.scatter).toBeGreaterThan(0);
	});

	it('lies on the pile, inside its footprint, on the terrace under it', () => {
		for (const id of hiding) {
			const shape = rubbleShape(layout, id);
			const f = footprintOf(layout.buildings[id]!);
			const terraces = terraceBoxes(shape);
			for (const p of scatterPickups(layout, id, shape, own(id))) {
				expect(p.x).toBeGreaterThan(f.x0);
				expect(p.x).toBeLessThan(f.x1);
				expect(p.z).toBeGreaterThan(f.z0);
				expect(p.z).toBeLessThan(f.z1);
				expect(p.building).toBe(id);
				expect(p.y).toBe(pileTop(terraces, shape.ground, p.x, p.z));
				expect(p.y).toBeLessThanOrEqual(shape.ground + shape.height + 1e-6);
			}
		}
	});

	it('is shown on the pile as the run has it (#2425), and is gone with the run', () => {
		const world = {
			at: () => [] as number[],
			interior: (id: number) => interiorFor(layout, id),
			layout
		};
		const p = createProtoculture(world);
		const id = hiding[0]!;
		const [first] = scatterPickups(layout, id, rubbleShape(layout, id), own(id)) as [Pickup];
		p.mirror([], [first]);
		expect(p.loose(first.x + 30, first.z, 40)).toEqual([first]);
		expect(p.loose(first.x + 50, first.z, 40)).toEqual([]);
		// Picked up (the run's, mirrored for the views): gone from the rubble.
		p.mirror([first.id], [first]);
		expect(p.collected.has(first.id)).toBe(true);
		expect(p.loose(first.x, first.z, 40)).toEqual([]);
		p.mirror([], [first]);
		p.reset();
		expect(p.loose(first.x, first.z, 40)).toEqual([]);
	});

	it('a window doll in a building that falls lands on its pile, placed or not (#1619)', () => {
		const city = macrossCity(3);
		const world = {
			at: () => [] as number[],
			interior: (id: number) => interiorFor(city, id),
			layout: city
		};
		const none = new Set<string>();
		const p = createProtoculture(world, { windows: true });
		const doll = p.windows()[0]!;
		const id = doll.building;
		const shape = rubbleShape(city, id);
		const kept = ruinPickups(city, id, p, none);
		expect(kept.map((q) => q.id)).toContain(doll.id);
		// Its pickups placed since by a pilot walking in: the same ones lie on the pile.
		p.in(id);
		expect(ruinPickups(city, id, p, none)).toEqual(kept);
		const thrown = scatterPickups(city, id, shape, kept).find((q) => q.id === doll.id);
		expect(thrown).toBeDefined();
		const f = footprintOf(city.buildings[id]!);
		expect(thrown!.x).toBeGreaterThan(f.x0);
		expect(thrown!.x).toBeLessThan(f.x1);
		expect(thrown!.z).toBeGreaterThan(f.z0);
		expect(thrown!.z).toBeLessThan(f.z1);
		expect(thrown!.y).toBe(pileTop(terraceBoxes(shape), shape.ground, thrown!.x, thrown!.z));
		// Taken already: not thrown again.
		expect(ruinPickups(city, id, p, new Set([doll.id])).map((q) => q.id)).not.toContain(doll.id);
		// With the dolls off, the same as before: the roll's guess.
		const off = createProtoculture({
			at: () => [] as number[],
			interior: (i: number) => interiorFor(layout, i),
			layout
		});
		expect(off.windows()).toEqual([]);
		const plain = hiding[0]!;
		expect(ruinPickups(layout, plain, off, none)).toEqual(own(plain));
	});

	it('never throws out more than are left, whatever floor one was taken from (#2425)', () => {
		const id = hiding[0]!;
		const off = { windows: () => [], roofs: () => [] };
		// A floor the guess did not name (the one it did had no clear spot): it still counts as taken.
		const taken = new Set([`${id}.99`]);
		expect(ruinPickups(layout, id, off, taken)).toHaveLength(own(id).length - 1);
	});

	it('is not found by the radar under the rubble: a fallen building is closed to the foot world', () => {
		const world = createFootWorld(layout, cityProxies(layout));
		const id = hiding[0]!;
		const l = layout.buildings[id]!.lot;
		const x = (l.x0 + l.x1) / 2,
			z = (l.z0 + l.z1) / 2;
		expect(world.at(x, z, 0)).toContain(id);
		world.interiors.close(id);
		expect(world.at(x, z, 60)).not.toContain(id);
	});
});

describe('the spare’s bay (#451) and the rubble (#531)', () => {
	it('opens only on the street: never in a building’s lot, so rubble never covers it', () => {
		for (const seed of [1, 5, 12]) {
			const c = macrossCity(seed);
			for (const b of bayCandidates(c))
				for (const building of c.buildings) {
					const l = building.lot;
					expect(b.x > l.x0 && b.x < l.x1 && b.z > l.z0 && b.z < l.z1).toBe(false);
				}
		}
	});
});

describe('the run’s supplies (#443) and the rubble (#531)', () => {
	it('lie at the kerb, outside every building’s footprint, so no rubble ever buries one', () => {
		for (const seed of [1, 5]) {
			const c = macrossCity(seed);
			for (const s of placeSupplies(c, () => false, seed))
				for (const b of c.buildings) {
					const f = footprintOf(b);
					expect(s.x > f.x0 && s.x < f.x1 && s.z > f.z0 && s.z < f.z1).toBe(false);
				}
		}
	});
});

describe('the smoke under a hurt building’s ceiling (#531)', () => {
	it('lies under the ceiling of the pilot’s storey, round them, inside the part', () => {
		const id = layout.buildings.findIndex((b) => b.parts[0]!.y1 > 20);
		const p = layout.buildings[id]!.parts[0]!;
		const feet = { x: (p.x0 + p.x1) / 2, y: 4.05, z: (p.z0 + p.z1) / 2 };
		const spots = ceilingSpots(layout, id, feet, seeded(1));
		expect(spots).toHaveLength(HAZE.spots);
		for (const s of spots) {
			expect(s.y).toBeGreaterThan(feet.y + 1.5);
			expect(s.y).toBeLessThan(8.05);
			expect(s.x).toBeGreaterThanOrEqual(p.x0);
			expect(s.x).toBeLessThanOrEqual(p.x1);
			expect(Math.hypot(s.x - feet.x, s.z - feet.z)).toBeLessThanOrEqual(HAZE.far + 1e-6);
		}
		// Outside the building: none.
		expect(ceilingSpots(layout, id, { x: p.x0 - 5, y: 0.3, z: p.z0 - 5 }, seeded(1))).toEqual([]);
	});
});
