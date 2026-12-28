import { afterEach, describe, expect, it } from 'vitest';
import { createInteriors, type StreetDoor } from '../city/interior';
import { citySim } from '../city/simCity';
import type { Vec3 } from '../math';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { SHOULDER } from '../onfoot/camera';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run } from '../run';
import { homesOf, type Home } from './homes.checks';
import { firing } from './soldierStep';
import type { SoldierStep } from './soldier';

// The homes' doorways (#3498) are open, front and back, and a shot goes in at one
// from however far off, as it does from beside it. Any town has every kind of home, once.
const SEARCH = '?biome=earth&cityseed=5';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const sim = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
const rules = buildCityRules(data, code, { sim });
const homes = homesOf(sim.layout.buildings);
const insides = createInteriors(sim.layout, sim.layout.buildings.length);
const base: Run = { ...startRun(rules, { from: 'deck', speed: 0, stages: [] }), scouts: [] };
const SHOOT = hands({ shoot: () => true });

const doorsOf = (building: number) => insides.interiorFor(building).doors;
const HOME_DOORS = homes.flatMap((h) =>
	doorsOf(h.building).map((d) => ({ h, d, name: `${h.id} ${d.back ? 'back' : 'front'}` }))
);
/** `off` metres out from the middle of the doorway, `left` of straight before it, at height `y`. */
const spot = (d: StreetDoor, off: number, left = 0, y = 0): Vec3 => ({
	x: (d.a[0] + d.b[0]) / 2 + d.out[0] * off + d.out[1] * left,
	y,
	z: (d.a[1] + d.b[1]) / 2 + d.out[1] * off - d.out[0] * left
});
const facing = (d: StreetDoor) => Math.atan2(-d.out[0], -d.out[1]);
/** How far in past the doorway (m) `at` is. */
const past = (d: StreetDoor, at: Vec3) => {
	const m = spot(d, 0);
	return -((at.x - m.x) * d.out[0] + (at.z - m.z) * d.out[1]);
};

/** How far in the hand blaster's round gets, fired level from `off` m before the doorway, the reticle on its middle. */
function shoots(d: StreetDoor, off: number, from: Run = base): number {
	const at = spot(d, off, SHOULDER.right);
	const run = placePilot(from, rules, at, facing(d));
	const pitch = Math.atan2(1.4 - (onFoot.PILOT.height - 0.12 + SHOULDER.up), off);
	const aimed: Run = { ...run, scouts: [], foot: { ...run.foot!, pitch } };
	return past(d, stepRun(aimed, SHOOT, rules).blaster!.shot!.to);
}
/** A run in which the home has long been rubble. */
const fallen = (h: Home): Run => ({
	...base,
	clock: 100_000,
	ruins: {
		buildings: {
			hurt: {
				[h.building]: {
					hp: 0,
					level: 4,
					wound: true,
					hits: [],
					lastLegAt: 1,
					rumbleAt: 5,
					fallAt: 10,
					settled: true
				}
			},
			pending: []
		},
		tears: base.ruins?.tears ?? {},
		thrown: []
	} as unknown as NonNullable<Run['ruins']>
});

/** The home doorways a laser gets through the wall right beside: none. */
function besideDoors(): string[] {
	return HOME_DOORS.filter(({ d }) => {
		const width = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
		const [ux, uz] = [(d.b[0] - d.a[0]) / width, (d.b[1] - d.a[1]) / width];
		// A hand past its frame: the round's own line, nobody's eye to bring it back in.
		const from = {
			x: d.b[0] + ux * 0.15 + d.out[0] * 7,
			y: 1.4,
			z: d.b[1] + uz * 0.15 + d.out[1] * 7
		};
		const { world } = rules.foot!;
		const dir = { x: -d.out[0], y: 0, z: -d.out[1] };
		const met = onFoot.traceBeam(from, dir, 40, world, rules.windows ?? null, null, []);
		return past(d, met.at) > 0.5;
	}).map((x) => x.name);
}
/** The fallen homes whose rubble a laser gets further into at an old doorway than the heap itself lets it: none. */
function throughRubble(): string[] {
	return homes.flatMap((h) => {
		const down = fallen(h);
		rules.ruins!.stand(down.ruins, down.clock);
		const { world } = rules.foot!;
		return doorsOf(h.building).flatMap((d) => {
			// Low, into the heap, at whatever of it lies across the doorway.
			const from = spot(d, 7, 0, 0.45);
			const dir = { x: -d.out[0], y: 0, z: -d.out[1] };
			const args = [from, dir, 9, world] as const;
			const wall = onFoot.traceBeam(...args, null, null, []);
			const met = onFoot.traceBeam(...args, rules.windows ?? null, null, []);
			return past(d, met.at) > past(d, wall.at) + 1e-3
				? [`${h.id}: ${past(d, wall.at)} ${past(d, met.at)}`]
				: [];
		});
	});
}

describe('the open doorways of the Earth town’s homes (#3498)', () => {
	// The buildings are the city's own: whole again for the next.
	afterEach(() => rules.ruins!.stand(undefined, 0));

	it.each([3, 5, 7])('let the hand blaster’s round in from %i m', (off) => {
		expect(HOME_DOORS.length).toBeGreaterThan(30);
		const stopped = HOME_DOORS.filter(({ d }) => shoots(d, off) < 0.5).map((x) => x.name);
		expect(stopped).toEqual([]);
		// As it always did from beside one.
		expect(HOME_DOORS.filter(({ d }) => shoots(d, 2) < 0.5)).toEqual([]);
		// A generated house's door is drawn shut, and is.
		const houses = sim.layout.buildings.flatMap((b, id) => (b.prefab ? [] : doorsOf(id)));
		expect(houses.length).toBeGreaterThan(5);
		expect(houses.filter((d) => shoots(d, off) > 0.5)).toEqual([]);
	});

	it.each([7, 10])('let a Soldier’s laser in at a pilot just inside, from %i m', (off) => {
		let fenced = 0;
		const missed = HOME_DOORS.filter(({ d }) => {
			const from = spot(d, off, 0, 2.2);
			const quarry = { position: spot(d, -1, 0, 0.3), afoot: true };
			const to = { ...quarry.position, y: 1.3 };
			const l = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
			const dir = { x: (to.x - from.x) / l, y: (to.y - from.y) / l, z: (to.z - from.z) / l };
			const went = { scout: { position: from }, beam: { from, dir } } as unknown as SoldierStep;
			const { beams } = firing(base, [went], quarry, rules);
			const { hit, to: end } = beams[0]!;
			// The yard behind one has its neighbour's fence before it, 10 m off.
			if (past(d, end) < -1) fenced++;
			return !hit && past(d, end) >= -1;
		}).map((x) => x.name);
		expect(missed).toEqual([]);
		expect(fenced).toBeLessThan(3);
		// Never through the wall beside a doorway, nor the rubble of a home that has come down.
		expect(besideDoors()).toEqual([]);
		expect(throughRubble()).toEqual([]);
	});

	it('let the Cyclone’s saddle gun in from 7 m', () => {
		const left = base.cars![0]!;
		const beside = placePilot(base, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0);
		const on = stepRun(beside, use, rules).run;
		expect(on.drive?.cls).toBe('cyclone');
		// It bears on a barricade in its arc (./saddleGun.test), which would take it wide: none here.
		const street = Object.create(rules.street!, { barricades: { value: () => [] } }) as NonNullable<
			typeof rules.street
		>;
		const plain = { ...rules, street };
		const stopped = HOME_DOORS.filter(({ d }) => {
			const { x, z } = spot(d, 7);
			const heading = facing(d);
			const run: Run = {
				...on,
				drive: { ...on.drive!, x, y: 0, z, heading, vx: 0, vz: 0 },
				foot: { ...on.foot!, yaw: heading, facing: heading, pitch: 0 },
				tank: { level: 10, max: 10 },
				scouts: []
			};
			const step = stepRun(run, SHOOT, plain);
			expect(step.blaster?.saddle).toBe(true);
			return past(d, step.blaster!.shot!.to) < 0.5;
		}).map((x) => x.name);
		expect(stopped).toEqual([]);
	});
});
