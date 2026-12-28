// The Invid Shock Trooper (#3425): it comes up out of soft ground, warned of twice, where its quarry was last felt or seen.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../math';
import { BLEED } from './bleed';
import { DISCS } from './invidDiscs';
import { call, give, RANK } from './invidOrders';
import { buried, scoutAt, scoutBodiesNear, scoutsApart, scoutShapes, type Scout } from './scout';
import { apart, at, townOf } from './scout.checks';
import { softGround } from './softGround';
import { pickBigger } from './soldier';
import { TROOPER, trooperAt } from './trooper';
import { hardBy, surfacings, watch } from './trooper.checks';

const { world } = townOf(5, '&saddlegun=off');
const soft = softGround(world.layout, world.world);
/** Out on the open sand, north of the town. */
const SAND = at(0, 420);
const under = (dx: number, dz: number, id = 7) =>
	trooperAt(world, { x: SAND.x + dx, z: SAND.z + dz }, 0, id);
const there = () => SAND;
/** Its quarry felt at `p` for the first `ms`, and no more. */
const felt =
	(p: Vec3, ms = 200) =>
	(t: number) => ({ shakes: t < ms ? [{ at: p, reach: 200 }] : [] });
const far = at(0, -900);
const nobody = () => null;

describe('soft ground (#3425)', () => {
	it('is grass and sand; not a road, its pavements, a house, the concrete, a garage’s drive or a truck', () => {
		let tried = 0;
		let grass = 0;
		for (let x = -330; x <= 330; x += 7)
			for (let z = -330; z <= 330; z += 7) {
				const hard = hardBy(world, { x, z });
				if (soft.at({ x, z }, 1.7)) {
					expect(hard, `${x}, ${z}`).toBeNull();
					if (Math.abs(z) < 125) grass++;
				}
				tried++;
			}
		expect(tried).toBeGreaterThan(8000);
		// The yards are its country.
		expect(grass).toBeGreaterThan(400);
		expect(soft.at(SAND, 2.4)).toBe(true);
		expect(soft.at({ x: 0, z: 0 })).toBe(false);
		expect(soft.at({ x: 60, z: 9 })).toBe(false);
	});

	it('is hard where a house has come down', () => {
		const { lot } = world.layout.buildings[0]!;
		const middle = { x: (lot.x0 + lot.x1) / 2, z: (lot.z0 + lot.z1) / 2 };
		const down = softGround(world.layout, world.world, (id) => id === 0);
		expect(down.at(middle)).toBe(false);
		expect(down.at(SAND)).toBe(true);
	});
});

describe('the Shock Trooper digs (#3425)', () => {
	it('is behind the same switch: Meet one now has one for it', () => {
		expect(pickBigger('?bigger=trooper')).toBe('trooper');
	});

	it('goes under the ground faster than a sprint, and pushes up a ridge all the way over grass or sand', () => {
		const { steps } = watch(under(60, 0), world, 3, there, felt(SAND));
		const speeds = steps.map(({ scout: s }) => apart(s.position, s.before.position) * 60);
		expect(Math.max(...speeds)).toBeGreaterThan(8.5);
		expect(Math.max(...speeds)).toBeLessThan(TROOPER.speed.hunt + 0.1);
		expect(steps.at(-1)!.scout.trooper!.ridge).toBe(true);
		expect(steps.filter((s) => s.ridged).length).toBeGreaterThan(5);
	});

	it('leaves no ridge on hard ground, and has one again on the far side of a road', () => {
		// From one side of the main street to the other, between the houses.
		const spots = Array.from({ length: 60 }, (_, k) => -180 + k * 6).filter((x) =>
			[-22, 22].every((z) => soft.at({ x, z }, 2.4))
		);
		expect(spots.length).toBeGreaterThan(0);
		const x = spots[0]!;
		const s = trooperAt(world, { x, z: -22 }, 0);
		const { steps } = watch(s, world, 12, () => far, felt(at(x, 40)));
		for (const { scout } of steps)
			if (hardBy(world, scout.position)) expect(scout.trooper!.ridge).toBe(false);
		expect(steps.some(({ scout }) => Math.abs(scout.position.z) < 8)).toBe(true);
		expect(steps.some(({ scout }) => scout.position.z > 14 && scout.trooper!.ridge)).toBe(true);
	});

	it('is not there to be seen, hit or walked into till it breaks out, and is as it climbs', () => {
		const deep = under(30, 0);
		expect(buried(deep)).toBe(true);
		expect(scoutShapes(deep)).toEqual([]);
		expect(scoutBodiesNear([deep], deep.position.x, deep.position.z, 5)).toEqual([]);
		const { steps } = watch(under(40, 0), world, 20, there, felt(SAND));
		const half = steps.find(
			(s) => s.scout.trooper!.phase === 'climb' && s.scout.trooper!.ms > 1000
		);
		expect(half).toBeDefined();
		const [body] = scoutShapes(half!.scout);
		expect(body).toBeDefined();
		const tall = body!.half.y * 2;
		expect(tall).toBeGreaterThan(0.8);
		expect(tall).toBeLessThan(TROOPER.size.y - TROOPER.sunk.sits + 0.01);
		expect(body!.center.y - body!.half.y).toBeCloseTo(half!.scout.position.y);
	});

	it('drips nothing on the ground over it, however badly hurt', () => {
		const deep = under(60, 0);
		const hurt = { ...deep, health: { ...deep.health, left: 1 } };
		const { s, steps } = watch(hurt, { ...world, bleeds: true }, 3, there, felt(SAND));
		expect(s.trooper!.phase).toBe('under');
		expect(s.walked).toBeGreaterThan(4 * BLEED.drip);
		expect(steps.flatMap((x) => x.bled ?? []).filter((b) => b.kind === 'drip')).toEqual([]);
	});

	it('is never shoved along, and shoves nobody while it is under them', () => {
		const deep = under(0, 0);
		const over = scoutAt(world, SAND, 0, 2);
		expect(scoutsApart([deep, over], world, 16)).toEqual([deep, over]);
	});
});

describe('where it comes up (#3425)', () => {
	it('always after a ridge and a second of swelling, then half out in two seconds, and back in after one burst', () => {
		const { steps } = watch(under(60, 0), world, 14, there, felt(SAND));
		const ms = (is: (s: (typeof steps)[number]) => boolean) => steps.find(is)?.ms ?? NaN;
		const [swell, out, up, dig] = [
			ms((s) => !!s.swells),
			ms((s) => !!s.breaks),
			ms((s) => s.scout.trooper!.phase === 'up'),
			ms((s) => !!s.digs)
		];
		expect(out - swell).toBeGreaterThanOrEqual(1000);
		expect(up - out).toBeGreaterThan(1900);
		expect(up - out).toBeLessThan(2100);
		expect(dig).toBeGreaterThan(up);
		const gone = steps.find((s) => s.ms > dig && s.scout.trooper!.phase === 'under');
		expect(gone!.ms - dig).toBeGreaterThan(1900);
		expect(surfacings(world, steps)).toEqual({ came: 1, wrong: [] });
	});

	it('15 to 25 m from where it felt them, never ahead of the way they were going', () => {
		for (const way of [0, 1, 2, 3]) {
			const a = (way * Math.PI) / 2;
			const dir = { x: Math.sin(a), z: Math.cos(a) };
			const run = (t: number) =>
				at(SAND.x + dir.x * 6 * (t / 1000), SAND.z + dir.z * 6 * (t / 1000));
			const { steps } = watch(
				under(50, 10),
				world,
				15,
				// Gone from there, unfelt, before it comes up.
				(t) => (t < 1000 ? run(t) : far),
				(t) => ({ shakes: t < 1000 ? [{ at: run(t), reach: 200 }] : [] })
			);
			const up = steps.find((s) => s.breaks);
			expect(up, `way ${way}`).toBeDefined();
			const lost = run(1000);
			const off = apart(up!.breaks!, lost);
			expect(off).toBeGreaterThan(TROOPER.spot.near - 0.3);
			expect(off).toBeLessThan(TROOPER.spot.far + 0.3);
			const ahead =
				((up!.breaks!.x - lost.x) * dir.x + (up!.breaks!.z - lost.z) * dir.z) / Math.max(1e-6, off);
			expect(ahead).toBeLessThan(0.35);
		}
	});

	it('goes to where it last felt them: one who stops and walks off is lost to it, and it gives up', () => {
		// Two seconds' running, then a walk away, which it cannot feel.
		const walk = (t: number) => at(SAND.x, SAND.z - 5 - Math.max(0, t - 1000) * 0.0022);
		const { s, steps } = watch(
			under(70, 0),
			world,
			60,
			(t) => (t < 1000 ? SAND : walk(t + 60_000)),
			felt(SAND, 1000)
		);
		const ups = steps.filter((x) => x.breaks);
		expect(ups.length).toBe(1);
		expect(apart(ups[0]!.breaks!, SAND)).toBeLessThan(TROOPER.spot.far + 0.3);
		expect(steps.some((x) => x.fires)).toBe(false);
		expect(s.alert.state).toBe('unaware');
	});

	it('never nearer its quarry than that, though they walk right over to where the ground swells', () => {
		let swelling: Vec3 | null = null;
		const { steps } = watch(
			under(60, 0),
			world,
			40,
			// Unfelt, they make for the swell as soon as there is one, faster than anybody walks.
			(_, s) => {
				if (s.trooper!.phase === 'swell') swelling = s.position;
				return swelling && s.trooper!.phase === 'swell'
					? at(swelling.x + Math.max(0, 18 - s.trooper!.ms / 100), swelling.z)
					: SAND;
			},
			felt(SAND, 40_000)
		);
		expect(steps.filter((s) => s.swells).length).toBeGreaterThan(1);
		expect(surfacings(world, steps).wrong).toEqual([]);
	});

	it('nor at all where all round them is hard', () => {
		// The middle of the bare concrete, off any road.
		const p = at(-20, 200);
		expect(hardBy(world, p)).toBe('concrete');
		const { steps } = watch(
			trooperAt(world, { x: 0, z: 330 }, 0),
			world,
			20,
			() => p,
			felt(p, 20_000)
		);
		expect(steps.some((s) => s.breaks)).toBe(false);
		// It did come for them, as far as it could.
		expect(steps.at(-1)!.scout.walked).toBeGreaterThan(40);
	});

	it('to where a Soldier points, or a Royal Command Battloid', () => {
		for (const rank of [RANK.soldier, RANK.royalCommand]) {
			const by = { id: 1, rank, position: at(SAND.x + 40, SAND.z) };
			const called = call([under(60, 0)], by);
			const [sent] = give(called, by, { by: 1, rank, at: SAND, leave: [] });
			const { steps } = watch(sent!, world, 16, () => far);
			const up = steps.find((s) => s.breaks);
			expect(up).toBeDefined();
			expect(apart(up!.breaks!, SAND)).toBeLessThan(TROOPER.spot.far + 0.3);
		}
	});

	it('two after the same quarry come up well apart', () => {
		let all: Scout[] = [under(60, 0, 1), under(60, 6, 2)];
		const ups: Vec3[] = [];
		for (let t = 0; t < 60 * 12; t++) {
			const now = [...all];
			now.forEach((s, k) => {
				const step = watch(s, world, 0.01, there, () => ({
					...felt(SAND)(t * 16),
					others: now.filter((_, i) => i !== k)
				}));
				if (step.steps[0]!.breaks) ups.push(step.s.position);
				now[k] = step.s;
			});
			all = now;
		}
		expect(ups.length).toBeGreaterThan(1);
		expect(apart(ups[0]!, ups[1]!)).toBeGreaterThan(TROOPER.apart - 0.5);
	});
});

describe('its burst (#3425)', () => {
	const up = (quarry = SAND) =>
		watch(
			under(60, 0),
			world,
			20,
			() => quarry,
			felt(SAND),
			(s) => s.scout.trooper!.gun.heldMs !== null
		);

	it('is one, of four pairs, at whoever it sees, from its two barrels, and never without the ball first', () => {
		const { steps } = watch(under(60, 0), world, 14, there, felt(SAND));
		const pulled = steps.find((s) => s.scout.trooper!.gun.heldMs !== null)!;
		const shots = steps.filter((s) => s.fires);
		expect(shots).toHaveLength(DISCS.pairs);
		expect(shots[0]!.ms - pulled.ms).toBeGreaterThan(DISCS.warnMs - 40);
		for (const { fires, scout } of shots) {
			expect(fires!.barrels).toHaveLength(2);
			expect(apart(fires!.at, SAND)).toBeLessThan(0.1);
			expect(fires!.barrels[0]!.y).toBeCloseTo(
				scout.position.y + TROOPER.barrels.up - TROOPER.sunk.sits
			);
		}
		expect(new Set(shots.map((s) => s.fires!.shot)).size).toBe(DISCS.pairs);
	});

	it('shuffles round to face them, and goes nowhere, till it is under again', () => {
		const { s } = up();
		const facing = Math.atan2(SAND.x - s.position.x, SAND.z - s.position.z);
		expect(Math.cos(facing - s.heading)).toBeGreaterThan(0.95);
		const after = watch(s, world, 3, there).steps.filter((x) => x.scout.trooper!.phase !== 'under');
		expect(after.length).toBeGreaterThan(60);
		for (const x of after) expect(apart(x.scout.position, s.position)).toBeLessThan(1e-6);
	});

	it('fires nothing if it is hurt or killed while the ball swells, and digs in', () => {
		for (const left of [TROOPER.health - 0.1, 0]) {
			const { s } = up();
			const mid = watch(s, world, 0.5, there).s;
			expect(mid.trooper!.gun.heldMs ?? 0).toBeGreaterThan(400);
			const hurt = { ...mid, health: { ...mid.health, left } };
			const { steps } = watch(hurt, world, 3, there);
			expect(steps.some((x) => x.fires)).toBe(false);
			if (left) expect(steps.some((x) => x.digs)).toBe(true);
			else expect(steps[0]!.down).toBeDefined();
		}
	});

	it('is fired at nobody: it looks about, and digs in again', () => {
		const { steps } = watch(under(60, 0), world, 16, nobody, felt(SAND));
		expect(steps.some((s) => s.breaks)).toBe(true);
		expect(steps.some((s) => s.fires)).toBe(false);
		expect(steps.some((s) => s.digs)).toBe(true);
	});

	it('digs in from half out when a house by it starts to come down', () => {
		const { s } = up();
		const { x, z } = s.position;
		const plan = { x0: x + 2, x1: x + 14, z0: z - 6, z1: z + 6 };
		const step = watch(s, world, 0.1, there, () => ({ rumbles: [{ building: 0, plan, ms: 700 }] }));
		expect(step.s.trooper!.phase).toBe('dig');
	});
});

describe('what it goes by (#3425)', () => {
	it('feels nothing out of reach, and sees nobody from under the ground', () => {
		const near = (reach: number) =>
			watch(under(20, 0), world, 0.5, there, () => ({
				shakes: [{ at: at(SAND.x, SAND.z + 150), reach }]
			})).s.alert.state;
		expect(near(100)).toBe('unaware');
		expect(near(200)).toBe('heard');
	});

	it('has yards to go round when it knows of nobody, under the ground all the while', () => {
		const s = trooperAt(world, { x: 60, z: 40 }, 0);
		const { steps } = watch(s, world, 90, nobody);
		expect(steps.at(-1)!.scout.walked).toBeGreaterThan(150);
		expect(new Set(steps.map((x) => x.scout.mind.next)).size).toBeGreaterThan(2);
		expect(steps.some((x) => x.breaks || x.swells)).toBe(false);
	});
});
