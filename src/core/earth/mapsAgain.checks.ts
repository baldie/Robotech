// What the Invid's maps of the town are held to as it breaks (#4470): a prop that goes is taken
// out of the map that was kept, and that has to be, to the last bit, the map made from nothing.
import { expect } from 'vitest';
import { seeded } from '../breach/random';
import type { CityLayout } from '../city/layout';
import type { World, WorldBox } from '../world/world';
import { openGroundOf, type OpenGround, type Spot } from './openGround';
import { ROYAL } from './royal';
import { townOf } from './scout.checks';
import { skyOf, type Sky } from './scoutFly';
import { softGround, type SoftGround } from './softGround';
import { soldierGround } from './soldier';
import { trooperSky, trooperSoft } from './trooperGround';

/** The town's boxes as they stand in `world`, every one new: nothing worked out before is known of them. */
export const copyOf = (world: World): World => ({
	...world,
	boxes: world.boxes.map((e) => ({ ...e, box: { ...e.box } })),
	gone: new Set(world.gone)
});

type Fallen = (building: number) => boolean;
interface Maps {
	readonly grounds: Readonly<Record<string, OpenGround>>;
	readonly skies: Readonly<Record<string, Sky>>;
	readonly softs: Readonly<Record<string, SoftGround>>;
}
export const mapsOf = (layout: CityLayout, world: World, fallen: Fallen): Maps => ({
	grounds: {
		scout: openGroundOf(layout, world, fallen),
		soldier: soldierGround(layout, world, fallen),
		trooper: trooperSky({ layout, world }, fallen).ground
	},
	skies: {
		scout: skyOf(layout, world, fallen),
		trooper: trooperSky({ layout, world }, fallen),
		royal: skyOf(layout, world, fallen, ROYAL.reach)
	},
	softs: {
		scout: softGround(layout, world, fallen),
		trooper: trooperSoft({ layout, world }, fallen)
	}
});

/** Everything asked of `m` from `a` to `b`, and on the roof of `house`. */
function answers(m: Maps, a: Spot, b: Spot, house: number): unknown {
	const held = { from: b, most: 3 };
	return [
		Object.values(m.grounds).map((g) => [
			g.height(a.x, a.z),
			g.free(a),
			g.out(a),
			g.out(a, held),
			g.straight(a, b),
			g.way(a, b),
			// Asked again, now that it has been that way.
			g.way(b, a)
		]),
		Object.values(m.skies).map((s) => {
			const roof = s.roof(house);
			return [
				s.over(a, b),
				s.over(a, a),
				s.roofUnder({ ...a, y: 30 }),
				roof && [roof.standing, roof.free(a), roof.surface(a.x, a.z), roof.way(a, b)]
			];
		}),
		Object.values(m.softs).map((s) => [s.at(a), s.at(a, 1), s.along(a, { x: a.x + 3, z: a.z })])
	];
}

/** Every map of `world` is as one of a copy of it that nothing was ever made of, all over and round each of `near`. */
export function sameAsNew(
	layout: CityLayout,
	world: World,
	fallen: Fallen,
	near: readonly WorldBox[],
	seed: number,
	many: number
): void {
	const [kept, fresh] = [mapsOf(layout, world, fallen), mapsOf(layout, copyOf(world), fallen)];
	for (const [k, g] of Object.entries(kept.grounds))
		expect(g.standing, k).toEqual(fresh.grounds[k]!.standing);
	for (const [k, s] of Object.entries(kept.skies))
		expect(s.solids, k).toEqual(fresh.skies[k]!.solids);
	const rnd = seeded(seed);
	const ways: [Spot, Spot][] = Array.from({ length: many }, () => [
		{ x: (rnd() - 0.5) * 420, z: (rnd() - 0.5) * 300 },
		{ x: (rnd() - 0.5) * 420, z: (rnd() - 0.5) * 300 }
	]);
	// Right over where each stood, from one side to the other, and from the middle of it.
	for (const { box } of near) {
		const { x, z } = box.center;
		const [dx, dz] = [(rnd() - 0.5) * 24, (rnd() - 0.5) * 24];
		ways.push(
			[
				{ x: x + dx, z: z + dz },
				{ x: x - dx, z: z - dz }
			],
			[
				{ x, z },
				{ x: x + dz, z: z + dx }
			]
		);
	}
	ways.forEach(([a, b], k) => {
		const house = (seed + k) % layout.buildings.length;
		expect(answers(kept, a, b, house), `${k}`).toEqual(answers(fresh, a, b, house));
	});
}

/**
 * The town of `seed` broken bit by bit, `rounds` times: some props at a time, every fifth time
 * a building too, with every map asked for after each, as a fight has it.
 */
export function breakUp(seed: number, rounds: number, each: number, many: number): void {
	const { layout, world: built } = townOf(seed).sim;
	const world = copyOf({ ...built, gone: new Set() });
	const rnd = seeded(seed * 31 + 7);
	const props = world.boxes.filter((e) => e.placement);
	const down = new Set<number>();
	const fallen = (id: number) => down.has(id);
	let taken = 0;
	sameAsNew(layout, world, fallen, [], seed, many);
	for (let n = 1; n <= rounds; n++) {
		const was = mapsOf(layout, world, fallen);
		const went: WorldBox[] = [];
		// One on its own as often as several at once.
		for (let k = n % 2 ? 1 : each; k > 0 && props.length; k--)
			went.push(...props.splice(Math.floor(rnd() * props.length), 1));
		for (const e of went) world.gone!.add(e.placement!);
		const falls = n % 5 === 0;
		if (falls) {
			const id = Math.floor(rnd() * layout.buildings.length);
			down.add(id);
			for (const { building, box } of world.boxes)
				if (building === id) box.center = { ...box.center, y: box.center.y - 4 };
		}
		sameAsNew(layout, world, fallen, went, seed + n, many);
		const now = mapsOf(layout, world, fallen);
		for (const k of Object.keys(was.grounds)) expect(now.grounds[k]).not.toBe(was.grounds[k]);
		if (falls) continue;
		// Taken out of what was there, and not made again: nothing in them is new.
		for (const k of Object.keys(was.grounds)) {
			const had = new Set(was.grounds[k]!.standing);
			expect(
				now.grounds[k]!.standing.every((s) => had.has(s)),
				k
			).toBe(true);
			taken += had.size - now.grounds[k]!.standing.length;
		}
		for (const k of Object.keys(was.skies)) {
			const had = new Set(was.skies[k]!.solids);
			expect(
				now.skies[k]!.solids.every((s) => had.has(s)),
				k
			).toBe(true);
		}
	}
	// Some of them stood in somebody's way.
	expect(taken).toBeGreaterThan(0);
}
