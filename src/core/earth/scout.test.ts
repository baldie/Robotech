import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { INVID_SCOUT } from '../guide/skill';
import { PILOT } from '../onfoot/pilot';
import { clearLine, sightLine } from '../guide/alert';
import { OPEN_GROUND } from './openGround';
import { FLY } from './scoutFly';
import { SCOUT, scoutAt, scoutBody, startScouts, type Scout } from './scout';
import { apart, at, hunt, townOf } from './scout.checks';
import { TRUCK, truckTail } from './trucks';

const EAST = Math.PI / 2;
const SPRINT = 8.5;
/** Down the middle of the main street, 40 m off. */
const facing = (seed = 5) => scoutAt(townOf(seed).world, { x: -60, z: 0 }, EAST);
/** A house of the town with a clear yard east of it, and the Scout having just seen its quarry go behind it. */
function lost(seed = 5) {
	const { world, ground } = townOf(seed);
	const found = hunt(facing(seed), world, 4, at(-20, 0), (s) => s.raised === 'spotted');
	expect(found.scout.alert.state).toBe('spotted');
	return { world, ground, scout: found.scout };
}

describe('the Invid Scout on its rounds (#2895)', () => {
	it.each([5, 1, 42])(
		'walks the whole town and the open ground round it, and is never stuck (seed %i)',
		(seed) => {
			const { sim, world, ground } = townOf(seed);
			let [scout] = startScouts(world, sim.spawn.position);
			expect(scout, 'one to start with').toBeDefined();
			const been = new Set<number>();
			let still = 0;
			let furthest = 0;
			// (Fourteen minutes across the expanded 2.5x town, #3815, at its slower walk, #3417.)
			for (let minute = 0; minute < 14; minute++) {
				const { scout: after, steps } = hunt(scout!, world, 60, null);
				for (const { scout: s } of steps) {
					been.add(s.mind.next);
					const moved = apart(s.position, s.before.position);
					// (Bent over a Flower of Life it stands a while, #3228.)
					still = moved < 0.002 && !s.mind.tends ? still + STEP_MS : 0;
					expect(still, `stood still at ${s.position.x}, ${s.position.z}`).toBeLessThan(2500);
					expect(moved, 'at a walk').toBeLessThan((SCOUT.speed.rounds * STEP_MS) / 1000 + 0.04);
					furthest = Math.max(furthest, Math.abs(s.position.x), Math.abs(s.position.z) * 1.5);
				}
				const { x, z } = after.position;
				for (const r of ground.standing)
					expect(
						Math.max(r.x0 - x, x - r.x1, r.z0 - z, z - r.z1),
						'out of every house'
					).toBeGreaterThan(OPEN_GROUND.body - 0.01);
				scout = after;
			}
			// (It keeps coming back to its three Flowers of Life in between, #3228.)
			expect(been.size).toBeGreaterThan(8);
			// Out past the last house, on the open ground.
			expect(furthest).toBeGreaterThan(220);
		}
	);

	it('starts a good way off from where the pilot does, out of sight', () => {
		for (const seed of [5, 1, 42]) {
			const { sim, world } = townOf(seed);
			const scouts = startScouts(world, sim.spawn.position);
			expect(scouts).toHaveLength(1);
			const { position } = scouts[0]!;
			expect(apart(position, sim.spawn.position)).toBeGreaterThan(110);
			const eye = { ...sim.spawn.position, y: 1.6 };
			expect(clearLine(world.sight, eye, { ...position, y: 1.6 }), 'in sight').toBe(false);
		}
	});

	it("is its canon size: 2.5 m high, 3.75 wide, 3.25 deep, and slower than canon's 64 km/h (#3417)", () => {
		const { half, center } = scoutBody(facing());
		expect([half.x * 2, half.y * 2, half.z * 2]).toEqual([3.75, 2.5, 3.25]);
		expect(center.y).toBeCloseTo(1.25);
		expect(Math.max(...Object.values(SCOUT.speed)) * 3.6).toBeLessThan(64 / 2);
	});
});

describe('the Invid Scout, fodder (#3417)', () => {
	/** One down the street from a pilot who runs from it at `pace`, for 25 s or till its claw lands. */
	const chased = (pace: number) => {
		const from = { ...facing(), position: at(-60, 0) };
		return hunt(
			from,
			townOf(5).world,
			25,
			(t) => at(-50 + pace * t, 0),
			(s) => !!s.struck
		).steps;
	};

	it('is left behind by a pilot at a sprint, and catches one at a jog', () => {
		const ran = chased(PILOT.sprint);
		expect(ran.some((s) => s.struck)).toBe(false);
		const gap = apart(ran.at(-1)!.scout.position, at(-50 + PILOT.sprint * 25, 0));
		expect(gap).toBeGreaterThan(35);
		expect(chased(PILOT.jog).at(-1)!.struck).toBe(true);
	});

	it('is never quicker looking for you than coming for you, and always quicker walking than flying', () => {
		const { rounds, search, chase } = SCOUT.speed;
		expect(chase).toBeLessThan(PILOT.sprint);
		expect(rounds).toBeLessThanOrEqual(search);
		expect(search).toBeLessThanOrEqual(chase);
		expect(rounds).toBeGreaterThan(FLY.speed);
	});
});

describe('the Invid Scout after its quarry (#2895)', () => {
	it('spots one in plain view, comes for it, and claws it', () => {
		const { world } = townOf(5);
		const { steps } = hunt(facing(), world, 12, at(-20, 0), (s) => !!s.struck);
		expect(steps.filter((s) => s.raised === 'spotted')).toHaveLength(1);
		const end = steps.at(-1)!;
		expect(end.struck).toBe(true);
		expect(apart(end.scout.position, at(-20, 0))).toBeLessThan(SCOUT.claw.reach + 0.01);
		// Its claw goes up first, for long enough to see.
		const up = steps.filter((s) => s.scout.claw?.phase === 'raise').length;
		expect(up * STEP_MS).toBeGreaterThan(250);
	});

	it.each([5, 1, 42])('runs down a pilot who only jogs away (seed %i, #3417)', (seed) => {
		const { world } = townOf(seed);
		const { steps } = hunt(
			facing(seed),
			world,
			25,
			(t) => at(-25 + PILOT.jog * t, 0),
			(s) => !!s.struck
		);
		expect(steps.at(-1)!.struck).toBe(true);
	});

	it('misses a pilot who dives aside as its claw goes up', () => {
		const { world } = townOf(5);
		// Sprinting across it from then on.
		let z = 0;
		const { steps } = hunt(
			facing(),
			world,
			12,
			(_, s) => {
				if (s.claw) z += SPRINT * (STEP_MS / 1000);
				return at(-20, z);
			},
			(s) => s.scout.claw?.phase === 'rest'
		);
		expect(steps.at(-1)!.scout.claw?.phase).toBe('rest');
		expect(steps.some((s) => s.struck)).toBe(false);
	});

	it('follows one round and round a house, and is never held up at its corners', () => {
		for (const seed of [5, 1, 42]) {
			const { sim, world, ground } = townOf(seed);
			// A house with room to run all the way round it.
			const lap = (id: number) => {
				const { x0, x1, z0, z1 } = sim.layout.buildings[id]!.lot;
				return [at(x0 - 3, z0 - 3), at(x1 + 3, z0 - 3), at(x1 + 3, z1 + 3), at(x0 - 3, z1 + 3)];
			};
			const id = sim.layout.buildings.findIndex((_, k) =>
				lap(k).every((p, i, all) => ground.straight(p, all[(i + 1) % 4]!))
			);
			expect(id).toBeGreaterThanOrEqual(0);
			const corners = lap(id);
			const legs = corners.map((p, i) => apart(p, corners[(i + 1) % 4]!));
			const run = (t: number) => {
				let d = (t * PILOT.jog) % legs.reduce((a, b) => a + b);
				let i = 0;
				while (d > legs[i]!) d -= legs[i++]!;
				const [a, b, k] = [corners[i]!, corners[(i + 1) % 4]!, d / legs[i]!];
				return at(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k);
			};
			const scout = scoutAt(
				world,
				corners[0]!,
				Math.atan2(run(1).x - run(0).x, run(1).z - run(0).z)
			);
			const { steps } = hunt(
				scout,
				world,
				25,
				(t) => run(t + 1),
				(s) => !!s.struck
			);
			expect(steps.at(-1)!.struck, `seed ${seed}, house ${id}`).toBe(true);
		}
	});

	it('sees what is in front of its eyes and near enough, and nothing else', () => {
		const { world } = townOf(5);
		const looks = (p: { x: number; z: number }, scout: Scout = facing()) =>
			hunt(scout, world, 0.1, at(p.x, p.z)).scout.alert.sees;
		expect(looks({ x: -20, z: 0 }), 'in front').toBe(true);
		expect(looks({ x: -70, z: 0 }), 'behind it').toBe(false);
		expect(looks({ x: -60 + INVID_SCOUT.sight.foot + 5, z: 0 }), 'too far off').toBe(false);
		// Behind a house: one that stands between, wherever the town put it (blocked by solid wall, not seen across a shopfront).
		const eye = at(-60, 0, SCOUT.eye);
		const behind = townOf(5)
			.world.places.hiding.filter((p) => apart(p, eye) < 50 && p.x > -50)
			.filter((p) => sightLine(world.sight, eye, at(p.x, p.z, 1.4)) === 'blocked');
		expect(behind.length).toBeGreaterThan(0);
		for (const p of behind) expect(looks(p), 'behind a house').toBe(false);
	});

	it('keeps its claw off one just inside a wall, and goes round to look in instead', () => {
		const { world, ground, sim } = { ...townOf(5) };
		const { lot } = sim.layout.buildings[0]!;
		const mid = (lot.z0 + lot.z1) / 2;
		const outside = { x: lot.x0 - 3, z: mid };
		const scout: Scout = {
			...scoutAt(world, outside, EAST),
			alert: { ...facing().alert, state: 'spotted', at: at(lot.x0 + 0.3, mid), seeMs: 1000 }
		};
		const { steps } = hunt(scout, world, 6, at(lot.x0 + 0.3, mid));
		expect(steps.some((s) => s.struck)).toBe(false);
		expect(steps.some((s) => s.scout.position !== scout.position)).toBe(true);
		for (const { scout: s } of steps)
			expect(apart(ground.out(s.position), s.position)).toBeLessThan(0.01);
	});
});

describe('the Invid Scout and a pilot at a truck (#3151)', () => {
	const beside = -(TRUCK.wide / 2 + 0.45);
	it.each([
		['at its tail', 0.45, 0, 0],
		['a step back from its tail', 0.8, 0.8, 0],
		['at its side', -2.2, beside, 0],
		['at its nose', -TRUCK.long - 0.45, 0, 0],
		['up on its load', -0.6, 0, TRUCK.tall]
	])('claws one standing %s, whichever way it comes', (_, off, right, y) => {
		const { sim, world } = townOf(5);
		const stuck: string[] = [];
		let seen = 0;
		sim.layout.trucks!.forEach((truck, k) => {
			const pilot = { ...truckTail(truck, off, right), y };
			for (let b = 0; b < 12; b++) {
				const way = (b / 12) * 2 * Math.PI;
				const from = { x: pilot.x + Math.sin(way) * 14, z: pilot.z + Math.cos(way) * 14 };
				const { scout, steps } = hunt(
					scoutAt(world, from, way + Math.PI),
					world,
					20,
					pilot,
					(s) => !!s.struck
				);
				// Put down behind a house, it may never have seen them.
				if (!steps.some((s) => s.raised === 'spotted')) continue;
				seen++;
				if (!steps.at(-1)!.struck)
					stuck.push(`truck ${k}, ${b * 30}°: ${apart(scout.position, pilot).toFixed(2)} m off`);
			}
		});
		// Each truck now shares a stop beside its garage (#3435), so bearings behind the garage wall do not see the truck's side.
		expect(seen).toBeGreaterThan(12);
		expect(stuck).toEqual([]);
	});
});

describe('the Invid Scout that has lost its quarry (#2895)', () => {
	it('goes where it last saw it, looks in the places near there, gives up and goes back to its rounds', () => {
		const { world, scout } = lost();
		// Gone: nowhere it could be seen.
		const { steps } = hunt(scout, world, 70, null, (s) => s.scout.alert.state === 'unaware');
		const looking = steps.filter((s) => s.scout.alert.state === 'heard');
		expect(looking.length).toBeGreaterThan(0);
		const near = Math.min(...steps.map((s) => apart(s.scout.position, at(-20, 0))));
		expect(near, 'where it had it').toBeLessThan(2);
		const places = looking.at(-1)!.scout.mind.looked;
		expect(places.length, 'places looked in').toBeGreaterThan(2);
		expect(new Set(places).size, 'each once').toBe(places.length);
		const end = steps.at(-1)!.scout;
		expect(end.alert.state).toBe('unaware');
		expect(end.mind.search).toBeUndefined();
		const back = hunt(end, world, 30, null).scout;
		expect(back.walked - end.walked, 'walking its rounds').toBeGreaterThan(60);
	});

	it('looks first the way its quarry was going', () => {
		const { world } = townOf(5);
		const first = (way: 1 | -1) => {
			// Seen crossing the street, then gone.
			const seen = hunt(facing(), world, 2, (t) => at(-20, way * (t * 3 - 3)));
			expect(seen.scout.alert.state).toBe('spotted');
			const { steps } = hunt(seen.scout, world, 30, null, (s) => s.scout.mind.place !== null);
			return world.places.hiding[steps.at(-1)!.scout.mind.place!]!;
		};
		expect(first(1).z).toBeGreaterThan(first(-1).z);
	});

	it('never uses where a hidden pilot is: wherever that is, it does the very same', () => {
		for (const seed of [5, 1, 42]) {
			const { world, scout } = lost(seed);
			// Nobody at all, then hidden: behind it, a street away, up on the roofs, in the yards.
			const blind = hunt(scout, world, 45, null).steps;
			expect(blind.at(-1)!.scout.walked - scout.walked, 'it goes looking').toBeGreaterThan(40);
			const spots = [
				at(180, 90),
				at(-185, -100),
				...world.places.hiding.filter((_, k) => k % 9 === 0).map((p) => at(p.x, p.z))
			];
			let hidden = 0;
			for (const p of spots) {
				let s = scout;
				for (const [k, was] of blind.entries()) {
					const { steps } = hunt(s, world, STEP_MS / 1000 / 2, p);
					s = steps[0]!.scout;
					// Found fair and square: from here on it knows.
					if (s.alert.sees) break;
					expect(s, `seed ${seed}, step ${k}, hidden at ${p.x}, ${p.z}`).toEqual(was.scout);
					hidden++;
				}
			}
			// Mostly it never finds them, so there was plenty to compare.
			expect(hidden).toBeGreaterThan(blind.length * 3);
		}
	});

	it('is the same hunt every time', () => {
		const { world } = townOf(42);
		const chase = () =>
			hunt(facing(42), world, 30, (t) => (t < 3 ? at(-25 + SPRINT * t, 2) : null)).scout;
		const once = chase();
		expect(once.walked).toBeGreaterThan(30);
		expect(chase()).toEqual(once);
	});
});
