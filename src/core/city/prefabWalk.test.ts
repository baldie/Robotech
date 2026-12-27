// Pre-built buildings are walked as they look (#1406): the parking garage's ramps
// carry the pilot up and down between its decks, sloped where the model is, and
// a car up them; its decks are stood on, its columns and parapets stop him. The
// other prefabs the same way: the warehouse's steps onto its dock, the bank's
// and the city hall's porticos open between their columns. Walked as a player
// does, on the fixed tick, through the game's own foot world.
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../collision/graze';
import { floorBelow } from '../collision/floor';
import { DRIVE, stepDrive, type Drive } from '../drive/drive';
import { driveFence, fenceWorld } from '../drive/fence';
import { STEP_MS } from '../loop';
import { createPilot, PILOT, type Pilot } from '../onfoot/pilot';
import { walkTo, type Waypoint } from '../onfoot/walk';
import type { FootWorld } from '../onfoot/world';
import type { Building } from './layout';
import type { PrefabKind } from './prefabs';
import { placeRect } from './prefabs';
import { citySim, type CitySim } from './simCity';
import { simFootWorld } from './simFoot';
import { GAS } from '../drive/gasButton.checks';

interface City {
	readonly sim: CitySim;
	readonly world: FootWorld;
}
const cities = new Map<number, City>();
function cityOf(seed: number): City {
	let c = cities.get(seed);
	if (!c) {
		const sim = citySim('', seed, { lowPower: false, graze: defaultGrazeTuning });
		cities.set(seed, (c = { sim, world: simFootWorld(sim, '', false) }));
	}
	return c;
}

/** A prefab of `kind` in seed `seed`'s city, and points of its own frame (the pack's, as PREFABS reads it) on its lot. */
function prefab(seed: number, kind: PrefabKind) {
	const { sim, world } = cityOf(seed);
	const b: Building = sim.layout.buildings.find((q) => q.prefab?.id === kind)!;
	const at = (x: number, z: number, within?: number): Waypoint => {
		const { x: px, z: pz, yaw } = b.prefab!;
		const r = placeRect({ x0: x, x1: x, z0: z, z1: z }, px, pz, yaw);
		return { x: r.x0, z: r.z0, ...(within !== undefined ? { within } : {}) };
	};
	/** The ground under a point of its frame, from `y` down. */
	const groundAt = (x: number, z: number, y: number): number => {
		const w = at(x, z);
		return floorBelow(world.near(w.x, w.z, 1, y - 10, y + 2), w.x, y, w.z);
	};
	/** The pilot standing at a point of its frame, on what is under it from `y` down. */
	const standAt = (x: number, z: number, y: number): Pilot => {
		const w = at(x, z);
		return createPilot({ x: w.x, y: groundAt(x, z, y), z: w.z }, 0);
	};
	/** How far a point is from its origin on plan. */
	const fromMiddle = (p: { x: number; z: number }) =>
		Math.hypot(p.x - b.prefab!.x, p.z - b.prefab!.z);
	/** How far a point is out toward its front (its own +z, turned to (sin, cos) of its yaw). */
	const outFront = (p: { x: number; z: number }) =>
		(p.x - b.prefab!.x) * Math.sin(b.prefab!.yaw) + (p.z - b.prefab!.z) * Math.cos(b.prefab!.yaw);
	/** How high its model stands (#1500): its own heights, as PREFABS reads them, are over this. */
	const seat = b.prefab!.y;
	return { b, world, sim, at, groundAt, standAt, fromMiddle, outFront, seat };
}

// The model's ramps (measured from the pack's file): each storey's one straight run
// up the lane at x 6.4 to 9.7, from its foot at z = 11 to its head at z = -11.
const LANE = 8;
const DECK2 = 3.4;
const ROOF = 6.7;

describe('the parking garage is walked as it looks (#1406)', () => {
	// Seed 5's turned half round, seed 7's a quarter: the slant turns with the lot.
	for (const seed of [5, 7])
		it(`seed ${seed}: walks up the ramp from the ground floor to deck 2`, () => {
			const { at, standAt, seat } = prefab(seed, 'parking_garage');
			// On the pavement every lot stands on (0.25 m), level with the model's ground floor (#1500).
			const pilot = standAt(LANE, 13.5, 1);
			expect(pilot.position.y).toBeLessThan(0.3);
			const path = [at(LANE, 11.5), at(LANE, 0), at(LANE, -10.5), at(LANE, -13.5)];
			const up = walkTo(pilot, path, cityOf(seed).world, PILOT, { seconds: 20 });
			expect(up.reached).toBe(path.length);
			expect(up.pilot.position.y).toBeCloseTo(seat + DECK2, 2);
			expect(up.pilot.grounded).toBe(true);
		});

	it('the ramp is a slope where the model is: half way up is half the storey', () => {
		const { groundAt, seat } = prefab(5, 'parking_garage');
		expect(groundAt(LANE, 0, 2.5) - seat).toBeCloseTo((0.1 + DECK2) / 2, 2);
		expect(groundAt(LANE, 5.5, 1.5) - seat).toBeCloseTo(0.1 + (DECK2 - 0.1) / 4, 2);
		// And the storey's run over it the same, a storey up.
		expect(groundAt(LANE, 0, 5.8) - seat).toBeCloseTo((DECK2 + ROOF) / 2, 2);
	});

	it('walks on round deck 2 and up the second ramp to the roof deck, then all the way back down', () => {
		const { at, standAt, world, seat } = prefab(5, 'parking_garage');
		const pilot = standAt(LANE, -13.5, seat + DECK2 + 0.5);
		expect(pilot.position.y).toBeCloseTo(seat + DECK2, 2);
		// Along deck 2 beside the lane to its far end, into the lane and up.
		const path = [
			at(4, -13.5),
			at(4, 13.5),
			at(LANE, 13.5),
			at(LANE, 11.5),
			at(LANE, -10.5),
			at(LANE, -13.5)
		];
		const up = walkTo(pilot, path, world, PILOT, { seconds: 30 });
		expect(up.reached).toBe(path.length);
		expect(up.pilot.position.y).toBeCloseTo(seat + ROOF, 2);
		// Back down both ramps to the ground floor.
		const down = [
			at(LANE, 11.5),
			at(LANE, 13.5),
			at(4, 13.5),
			at(4, -13.5),
			at(LANE, -13.5),
			at(LANE, -10.5),
			at(LANE, 11.5),
			at(LANE, 13.5)
		];
		const back = walkTo(up.pilot, down, world, PILOT, { seconds: 40 });
		expect(back.reached).toBe(down.length);
		expect(back.pilot.position.y).toBeLessThan(0.3);
	});

	// The stair core in its front left corner (#1858), as the model draws it: two flights a storey,
	// 0.18 m risers on 0.28 m treads. Each storey's first flight (x -9.6..-8.35) climbs toward -z from
	// z 14.3 to a landing over z 10.48..12.06 half a storey up; its second (x -8.15..-6.9) climbs back
	// toward +z to the deck above at z 14.3. The way in and out on the ground floor is its side's
	// opening, at z 14.35..15.6.
	it('walks down the stairs from the roof deck to the ground floor, and back up (#1858)', () => {
		const { at, standAt, world, seat } = prefab(5, 'parking_garage');
		const [first, second] = [-8.97, -7.52];
		const pilot = standAt(second, 15, seat + ROOF + 0.5);
		expect(pilot.position.y).toBeCloseTo(seat + ROOF, 2);
		// One storey down: the second flight down to the landing, across it, the first flight down.
		const storey = [at(second, 14.5), at(second, 11.2), at(first, 11.2), at(first, 15)];
		const down = walkTo(pilot, [...storey, at(second, 15)], world, PILOT, { seconds: 30 });
		expect(down.reached, 'roof deck down to deck 2').toBe(5);
		expect(down.pilot.position.y).toBeCloseTo(seat + DECK2, 2);
		const ground = walkTo(down.pilot, storey, world, PILOT, { seconds: 30 });
		expect(ground.reached, 'deck 2 down to the ground floor').toBe(4);
		expect(ground.pilot.position.y).toBeLessThan(0.3);
		// Out through its side's opening onto the ground floor, and back up both storeys.
		const out = walkTo(ground.pilot, [at(-5, 15)], world, PILOT, { seconds: 8 });
		expect(out.reached).toBe(1);
		const upStorey = [at(first, 14.5), at(first, 11.2), at(second, 11.2), at(second, 15)];
		const up = walkTo(
			out.pilot,
			[at(first, 15), ...upStorey, at(first, 15), ...upStorey],
			world,
			PILOT,
			{ seconds: 60 }
		);
		expect(up.reached, 'the ground floor back up to the roof deck').toBe(10);
		expect(up.pilot.position.y).toBeCloseTo(seat + ROOF, 2);
		// From the stairs' head out across the roof deck, and across it past the ramp lane's head
		// (z 11), where the stairwell's opening changes how the slab is baked: level all the way.
		for (const [y, path] of [
			[ROOF, [at(-5, 15), at(0, 0), at(0, 13)]],
			[DECK2, [at(-5, 15), at(2, 13), at(2, 5), at(5, 13)]]
		] as const) {
			const from = standAt(second, 15, seat + y + 0.5);
			const across = walkTo(from, [...path], world, PILOT, { seconds: 20 });
			expect(across.reached, `across the deck at ${y}`).toBe(path.length);
			expect(across.pilot.position.y).toBeCloseTo(seat + y, 2);
		}
	});

	it('its parapets keep the pilot on the decks, and its columns stand in his way', () => {
		const { at, standAt, world, outFront, seat } = prefab(5, 'parking_garage');
		for (const y of [seat + DECK2, seat + ROOF]) {
			// Straight out over its front edge, over the street, between two columns: stopped at the parapet.
			const pilot = standAt(4.8, 12, y + 0.5);
			expect(pilot.position.y).toBeCloseTo(y, 2);
			const out = walkTo(pilot, [at(4.8, 30)], world, PILOT, { seconds: 6 });
			expect(out.pilot.position.y, `deck at ${y}`).toBeCloseTo(y, 2);
			// At the parapet's inner face (15.76 m out), his radius off it: not at the slab's edge,
			// where the ledge guard alone would hold him (PILOT.ledge).
			expect(outFront(out.pilot.position)).toBeCloseTo(15.76 - PILOT.radius, 1);
		}
		// The handrail along the ramp's opening: from deck 2 at the lane's middle, walked across
		// into the lane, stopped on the deck at the rail, never down onto the ramp below.
		const rail = walkTo(standAt(3, 0, seat + DECK2 + 0.5), [at(LANE, 0)], world, PILOT, {
			seconds: 4
		});
		expect(rail.reached).toBe(0);
		expect(rail.pilot.position.y).toBeCloseTo(seat + DECK2, 2);
		// On the ground floor, walking at a column (x 0, z -7.8) from 3 m off: stopped short of its middle.
		const out = walkTo(standAt(0, -4.8, 1), [at(0, -7.8, 0.05)], world, PILOT, { seconds: 4 });
		expect(out.reached).toBe(0);
	});

	it('a car drives up the ramp to deck 2', () => {
		const { at, groundAt, sim, b, seat } = prefab(5, 'parking_garage');
		const fence = fenceWorld(driveFence(sim.layout));
		const foot = cityOf(5).world;
		const car = { hw: 0.9, hd: 2.2, h: 1.5 };
		// In the lane before the ramp's foot, its nose up the ramp.
		const from = at(LANE, 15),
			to = at(LANE, -14);
		const heading = Math.atan2(to.x - from.x, to.z - from.z);
		let d: Drive = {
			id: 0,
			cls: 'car',
			x: from.x,
			y: groundAt(LANE, 15, 1),
			z: from.z,
			heading,
			health: DRIVE.classes.car.health,
			dead: false,
			vx: 0,
			vz: 0,
			vy: 0,
			steer: 0,
			seat: 'driver',
			roll: 0,
			pitch: 0,
			gas: 0,
			boost: 0
		};
		const left = Math.hypot(to.x - from.x, to.z - from.z);
		for (let i = 0; i < 600; i++) {
			const gone = (d.x - from.x) * Math.sin(heading) + (d.z - from.z) * Math.cos(heading);
			if (gone >= left - 1) break;
			d = stepDrive(d, car, GAS, foot, STEP_MS, DRIVE, fence).drive;
		}
		expect(Math.hypot(d.x - to.x, d.z - to.z), `garage at ${b.prefab!.x}`).toBeLessThan(1.5);
		// On the deck, or just over it: floored, it comes off the ramp's top in a low hop (#3267).
		expect(d.y).toBeGreaterThan(seat + DECK2 - 0.05);
		expect(d.y).toBeLessThan(seat + DECK2 + (d.air ? 0.4 : 0.05));
		expect(d.health).toBe(DRIVE.classes.car.health);
	});
});

describe('the other prefabs are walked as they look (#1406)', () => {
	it("the warehouse's steps climb onto its loading dock", () => {
		const { at, standAt, world, seat } = prefab(5, 'warehouse');
		// From the pavement before its steps (at each end of its dock, as drawn: #1525), up them onto the dock.
		const pilot = standAt(16.3, 20.5, 1);
		const up = walkTo(pilot, [at(16.3, 18.5), at(15.5, 15)], world, PILOT, { seconds: 8 });
		expect(up.reached).toBe(2);
		expect(up.pilot.position.y).toBeCloseTo(seat + 1.2, 2);
	});

	// Each: how far its front wall stands out (its own z, the pilot's reach off it), and a column's middle.
	for (const [kind, door, cx, cz] of [
		['bank', 7.6, 2.2, 7.9],
		['city_hall', 6.6, 1.5, 9.2]
	] as const)
		it(`the ${kind}'s portico is open between its columns, to its front wall`, () => {
			const { at, standAt, world, fromMiddle } = prefab(5, kind);
			// Down its middle, under the canopy, to its front wall.
			const to = walkTo(standAt(0, 13, 1), [at(0, door)], world, PILOT, { seconds: 8 });
			expect(to.reached).toBe(1);
			// A column stands in the way: walked at, stopped short of its middle.
			const col = walkTo(standAt(cx, 12, 1), [at(cx, cz, 0.05)], world, PILOT, { seconds: 6 });
			expect(col.reached).toBe(0);
			expect(fromMiddle(col.pilot.position)).toBeGreaterThan(fromMiddle(at(cx, cz)));
		});
});
