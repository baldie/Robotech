// The Invid Shock Trooper (#3425, #3732): mostly walks the town like a Scout, flies longer distances,
// stays above ground while the player is nearby, and makes brief underground burrows only when far away.
import { describe, expect, it } from 'vitest';
import { clearLine } from '../guide/alert';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { BLEED } from './bleed';
import { DISCS } from './invidDiscs';
import { call, give, RANK } from './invidOrders';
import { buried, scoutAt, scoutBodiesNear, scoutsApart, scoutShapes, type Scout } from './scout';
import { apart, at, townOf } from './scout.checks';
import { RINGS } from './land';
import { softGround } from './softGround';
import { enforcerAt } from './enforcer';
import { pickBigger, soldierAt } from './soldier';
import { stepTrooper, toldToRise, TROOPER, trooperAt } from './trooper';
import { hardBy, surfacings, watch, type Watched } from './trooper.checks';
import { SHAKES } from './trooperStep';

const { world } = townOf(5, '&saddlegun=off');
const soft = softGround(world.layout, world.world);
/** Out on the open sand, north of the town. */
const SAND = at(0, RINGS.sand[1] + 50);
const under = (dx: number, dz: number, id = 7) =>
	trooperAt(world, { x: SAND.x + dx, z: SAND.z + dz }, 0, id);
const surfaced = (dx: number, dz: number, id = 7, restMs = 0): Scout => {
	const s = under(dx, dz, id);
	return {
		...s,
		trooper: {
			...s.trooper!,
			phase: 'up',
			sunk: 0,
			sunkBefore: 0,
			restMs
		}
	};
};
const there = () => SAND;
/** Its quarry felt at `p` for the first `ms`, and no more. */
const felt =
	(p: Vec3, ms = 200) =>
	(t: number) => ({ shakes: t < ms ? [{ at: p, reach: 200 }] : [] });
const far = at(0, -900);
/** One on its feet that heard somebody by a hiding place, in plain view inside the range it fires from. */
function clearLead(): { s: Scout; at: Vec3 } {
	for (const { x, z } of world.places.hiding)
		for (let k = 0; k < 16; k++) {
			const a = (k / 16) * 2 * Math.PI;
			const from = { x: x + Math.sin(a) * 15, z: z + Math.cos(a) * 15 };
			const eye = at(from.x, from.z, TROOPER.eye);
			if (!soft.at(from, 2.4) || !clearLine(world.sight, eye, at(x, z, TROOPER.at))) continue;
			const s = trooperAt(world, from, a + Math.PI, 7);
			const lead = at(x, z);
			return {
				at: lead,
				s: {
					...s,
					alert: { ...s.alert, state: 'heard', at: lead },
					trooper: { ...s.trooper!, phase: 'up', sunk: 0, sunkBefore: 0 }
				}
			};
		}
	throw new Error('no hiding place in plain view');
}
/** The longest it stood in one place once up on its feet (s). */
function longestStill(steps: readonly Watched[]): number {
	let still = 0;
	let most = 0;
	for (const { scout: s } of steps) {
		const stood = s.trooper!.phase === 'up' && apart(s.position, s.before.position) < 1e-6;
		still = stood ? still + STEP_MS / 1000 : 0;
		most = Math.max(most, still);
	}
	return most;
}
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

	it('along catches a sliver of hard ground narrower than a coarse stride (#3776)', () => {
		const { world: w8 } = townOf(8);
		const soft8 = softGround(w8.layout, w8.world);
		const from = { x: -86.5, z: 38.9 };
		const to = { x: -95.8, z: 35.0 };
		expect(soft8.at({ x: -91.18, z: 36.95 }, 0.6)).toBe(false);
		expect(soft8.along(from, to, 0.6)).toBe(false);
	});
});

describe('the Shock Trooper digs (#3425)', () => {
	it('is behind the same switch: Meet one now has one for it', () => {
		expect(pickBigger('?bigger=trooper')).toBe('trooper');
	});

	it('goes under the ground nearly as fast as a sprint, and pushes up a ridge all the way over grass or sand', () => {
		const { steps } = watch(under(60, 0), world, 3.75, there, felt(SAND));
		const speeds = steps.map(({ scout: s }) => apart(s.position, s.before.position) * 60);
		expect(Math.max(...speeds)).toBeGreaterThan(8.2);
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

	it('is not there to be seen, hit or walked into till it breaks out, and rises to full height as it climbs', () => {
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
		expect(tall).toBeLessThan(TROOPER.size.y + 0.01);
		expect(body!.center.y - body!.half.y).toBeCloseTo(half!.scout.position.y);
		const up = steps.find((s) => s.scout.trooper!.phase === 'up')!;
		expect(up.scout.trooper!.sunk).toBe(0);
		expect(scoutShapes(up.scout)[0]!.half.y * 2).toBeCloseTo(TROOPER.size.y);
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

describe('two of the bigger ones in one place (#3967)', () => {
	/** `all` after `seconds` of being kept apart, and nothing else. */
	const settled = (all: readonly Scout[], seconds = 2) => {
		for (let t = 0; t < (seconds * 1000) / STEP_MS; t++) all = scoutsApart(all, world, STEP_MS);
		return all;
	};
	const gap = ([a, b]: readonly Scout[]) => apart(a!.position, b!.position);
	const soldier = (dx: number, id: number) =>
		soldierAt(world, { x: SAND.x + dx, z: SAND.z }, 0, id);

	it.each([1, 0])('two Shock Troopers on foot %d m apart come apart', (off) => {
		expect(gap(settled([surfaced(0, 0, 7), surfaced(off, 0, 8)]))).toBeGreaterThan(3.5);
	});

	it.each([1, 0])('so do two Soldiers, and a Soldier and a Shock Trooper, %d m apart', (off) => {
		expect(gap(settled([soldier(0, 7), soldier(off, 8)]))).toBeGreaterThan(3.5);
		expect(gap(settled([soldier(0, 7), surfaced(off, 0, 8)]))).toBeGreaterThan(3.5);
	});

	it('never stand in each other on the way to one quarry', () => {
		const quarry = at(SAND.x, SAND.z + 60);
		const after = (dx: number, id: number): Scout => {
			const s = surfaced(dx, 0, id);
			return { ...s, flyMs: 60_000, alert: { ...s.alert, state: 'heard', at: quarry } };
		};
		let pair: readonly Scout[] = [after(-2, 7), after(2, 8)];
		let least = Infinity;
		for (let t = 0; t < 10_000 / STEP_MS; t++) {
			const went = pair.map(
				(s, k) =>
					stepTrooper(s, { position: quarry, afoot: true }, world, STEP_MS, {
						others: [pair[1 - k]!]
					}).scout
			);
			pair = scoutsApart(went, world, STEP_MS);
			least = Math.min(least, gap(pair));
		}
		expect(pair.every((s) => s.walked > 20)).toBe(true);
		expect(least).toBeGreaterThan(3.4);
	});

	it('one climbing out or digging in stays over its hole, and the other goes', () => {
		for (const phase of ['climb', 'dig'] as const) {
			const up = surfaced(0, 0, 7);
			const holed = { ...up, trooper: { ...up.trooper!, phase, sunk: 2, sunkBefore: 2 } };
			for (const other of [surfaced(1, 0, 8), soldier(1, 8)]) {
				const [a, b] = settled([holed, other]);
				expect(a!.position, phase).toEqual(holed.position);
				expect(gap([a!, b!]), phase).toBeGreaterThan(3.5);
			}
		}
	});

	it('a Scout beside one still does all the giving way, and an Enforcer still moves both', () => {
		const two = [surfaced(0, 0, 7), scoutAt(world, { x: SAND.x + 1, z: SAND.z }, 0, 8)];
		const [trooper] = settled(two);
		expect(trooper!.position).toEqual(two[0]!.position);
		expect(gap(settled(two))).toBeGreaterThan(3.5);
		const big = enforcerAt(world, SAND, 0, 9);
		const all = settled([surfaced(-1, 0, 7), big, surfaced(1, 0, 8)], 3);
		expect(all[1]!.position).toEqual(big.position);
		expect(gap([all[0]!, big])).toBeGreaterThan(6);
		expect(gap([all[2]!, big])).toBeGreaterThan(6);
	});
});

describe('where it comes up (#3425, #3732)', () => {
	it('always after a ridge and a second of swelling, climbs onto its feet in two seconds, and stays above ground near its quarry', () => {
		const { steps } = watch(under(60, 0), world, 14, there, felt(SAND));
		const ms = (is: (s: (typeof steps)[number]) => boolean) => steps.find(is)?.ms ?? NaN;
		const [swell, out, up] = [
			ms((s) => !!s.swells),
			ms((s) => !!s.breaks),
			ms((s) => s.scout.trooper!.phase === 'up')
		];
		expect(out - swell).toBeGreaterThanOrEqual(1000);
		expect(up - out).toBeGreaterThan(1900);
		expect(up - out).toBeLessThan(2100);
		// Once surfaced near the player, it stays above ground rather than diving back in.
		expect(steps.some((s) => s.digs)).toBe(false);
		expect(steps.at(-1)!.scout.trooper!.phase).toBe('up');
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
		// Two seconds' running, then a quiet walk far away north, which it cannot feel or see.
		const walk = (t: number) => at(SAND.x, SAND.z + 180 + Math.max(0, t - 1000) * 0.0022);
		const { s, steps } = watch(
			under(70, 0),
			world,
			35,
			(t) => (t < 1000 ? SAND : walk(t)),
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

	it('never breaks out through hard concrete, surfacing on soft ground instead and walking in', () => {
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
		// Every surfacing is on soft ground, never on concrete.
		expect(surfacings(world, steps).wrong).toEqual([]);
		expect(steps.some((s) => s.breaks)).toBe(true);
		expect(steps.at(-1)!.scout.walked).toBeGreaterThan(40);
	});

	it('surfaces cleanly at a stationary running engine instead of shuttling underground over a hard sliver (#3776)', () => {
		const { world: w8 } = townOf(8);
		const soft8 = softGround(w8.layout, w8.world);
		// Pick a soft starting spot across a paved downtown street from a stationary engine.
		let start = { x: -45, z: 32 };
		for (let z = 14; z < 78; z += 3)
			for (let x = -80; x < 80; x += 3)
				if (soft8.at({ x, z }, TROOPER.room)) {
					start = { x, z };
					break;
				}
		const q = at(start.x - 45, -24);
		expect(soft8.at(start, TROOPER.room)).toBe(true);
		const { steps } = watch(
			trooperAt(w8, start, 0),
			w8,
			60,
			() => q,
			() => ({ shakes: [{ at: q, reach: SHAKES.engine }] }),
			(st) => !!st.breaks
		);
		expect(steps.some((s) => s.breaks)).toBe(true);
		expect(surfacings(w8, steps).wrong).toEqual([]);
	});

	it('drops a committed ambush spot if hard ground blocks its run-in mid-approach (#3776)', () => {
		const { world: w8 } = townOf(8);
		const q = at(-117.9, 25.8);
		const spot = { at: at(-95.8, 35.0), from: { x: -86.5, z: 38.9 } };
		const base = trooperAt(w8, { x: -91.02, z: 37.02 }, 0);
		const committed: Scout = {
			...base,
			alert: { ...base.alert, state: 'heard', at: q },
			mind: { ...base.mind, way: [spot.at], thinkMs: 200 },
			trooper: { ...base.trooper!, ridge: true, run: 6.76, spot }
		};
		const { steps } = watch(
			committed,
			w8,
			30,
			() => q,
			() => ({ shakes: [{ at: q, reach: SHAKES.engine }] }),
			(st) => !!st.breaks
		);
		expect(steps.some((s) => s.breaks)).toBe(true);
		expect(surfacings(w8, steps).wrong).toEqual([]);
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

describe('its burst (#3425, #3732)', () => {
	const up = (quarry = SAND) =>
		watch(
			under(60, 0),
			world,
			20,
			() => quarry,
			felt(SAND),
			(s) => s.scout.trooper!.gun.heldMs !== null
		);

	it('fires bursts of four pairs from its two standing barrels, never without the ball first', () => {
		const { steps } = watch(under(60, 0), world, 11, there, felt(SAND));
		const pulled = steps.find((s) => s.scout.trooper!.gun.heldMs !== null)!;
		const shots = steps.filter((s) => s.fires);
		expect(shots.length).toBeGreaterThanOrEqual(DISCS.pairs);
		expect(shots[0]!.ms - pulled.ms).toBeGreaterThan(DISCS.warnMs - 40);
		for (const { fires, scout } of shots.slice(0, DISCS.pairs)) {
			expect(fires!.barrels).toHaveLength(2);
			expect(apart(fires!.at, SAND)).toBeLessThan(0.1);
			expect(fires!.barrels[0]!.y).toBeCloseTo(scout.position.y + TROOPER.barrels.up);
		}
		expect(new Set(shots.slice(0, DISCS.pairs).map((s) => s.fires!.shot)).size).toBe(DISCS.pairs);
	});

	it('plants its feet to face and fire, then stays above ground after the burst', () => {
		const { s } = up();
		const facing = Math.atan2(SAND.x - s.position.x, SAND.z - s.position.z);
		expect(Math.cos(facing - s.heading)).toBeGreaterThan(0.95);
		const during = watch(
			s,
			world,
			3,
			there,
			() => ({}),
			(step) => step.scout.trooper!.gun.heldMs === null
		).steps;
		expect(during.length).toBeGreaterThan(40);
		for (const x of during.slice(0, -1))
			expect(apart(x.scout.position, s.position)).toBeLessThan(1e-6);
		expect(during.at(-1)!.scout.trooper!.phase).toBe('up');
	});

	it('cancels the current wind-up if hurt or killed while the ball swells, staying above ground when hurt nearby', () => {
		for (const left of [TROOPER.health - 0.1, 0]) {
			const { s } = up();
			const mid = watch(s, world, 0.5, there).s;
			expect(mid.trooper!.gun.heldMs ?? 0).toBeGreaterThan(400);
			const hurt = { ...mid, health: { ...mid.health, left } };
			const { steps } = watch(hurt, world, 1, there);
			expect(steps.some((x) => x.fires)).toBe(false);
			if (left) {
				expect(steps.some((x) => x.digs)).toBe(false);
				expect(steps.at(-1)!.scout.trooper!.phase).toBe('up');
			} else expect(steps[0]!.down).toBeDefined();
		}
	});

	it('fires at nobody when nobody is there, and searches on foot above ground', () => {
		const { steps } = watch(under(60, 0), world, 16, nobody, felt(SAND));
		expect(steps.some((s) => s.breaks)).toBe(true);
		expect(steps.some((s) => s.fires)).toBe(false);
		expect(steps.some((s) => s.digs)).toBe(false);
		expect(steps.at(-1)!.scout.trooper!.phase).toBe('up');
		// Nobody where it felt them: it goes and looks, and does not stand there.
		expect(longestStill(steps)).toBeLessThan(4);
	});

	it('goes round the hiding places from a spot it can see is empty', () => {
		const lead = clearLead();
		const { steps } = watch(lead.s, world, 14, nobody);
		// At its most, not at the end: once it has been round them all it forgets them and goes back to its rounds.
		expect(Math.max(...steps.map((x) => x.scout.mind.looked.length))).toBeGreaterThan(1);
		expect(longestStill(steps)).toBeLessThan(4);
	});

	it('walks to a spot it can see is empty when there is nowhere near it to hide', () => {
		const bare = { ...world, places: { ...world.places, hiding: [] } };
		const { s, at: lead } = clearLead();
		const { steps } = watch(s, bare, 14, nobody);
		expect(Math.min(...steps.map((x) => apart(x.scout.position, lead)))).toBeLessThan(
			TROOPER.there
		);
		expect(longestStill(steps)).toBeLessThan(4);
	});

	it('walks clear on foot when a house by it starts to come down rather than burrowing nearby', () => {
		const { s } = up();
		const { x, z } = s.position;
		const plan = { x0: x + 2, x1: x + 14, z0: z - 6, z1: z + 6 };
		const { s: after, steps } = watch(s, world, 1.5, there, () => ({
			rumbles: [{ building: 0, plan, ms: 700 }]
		}));
		expect(after.trooper!.phase).toBe('up');
		expect(steps.some((st) => st.digs)).toBe(false);
		expect(after.position.x).toBeLessThan(x - 1);
	});
});

describe('mostly walking, flying long distances, and far-only burrowing (#3732)', () => {
	it('feels nothing out of reach, and sees nobody from under the ground', () => {
		const near = (reach: number) =>
			watch(under(20, 0), world, 0.5, there, () => ({
				shakes: [{ at: at(SAND.x, SAND.z + 150), reach }]
			})).s.alert.state;
		expect(near(100)).toBe('unaware');
		expect(near(200)).toBe('heard');
	});

	it('surfaces briefly and patrols the town on foot like a Scout when unaware', () => {
		const s = trooperAt(world, { x: 60, z: 40 }, 0);
		const { steps } = watch(s, world, 50, nobody);
		const upSteps = steps.filter((x) => x.scout.trooper!.phase === 'up');
		expect(steps.some((x) => x.breaks)).toBe(true);
		expect(upSteps.length / steps.length).toBeGreaterThan(0.75);
		expect(steps.at(-1)!.scout.walked).toBeGreaterThan(100);
		expect(new Set(steps.map((x) => x.scout.mind.next)).size).toBeGreaterThan(2);
		expect(steps.some((x) => x.step)).toBe(true);
	});

	it('stays above ground the entire time while the player remains nearby', () => {
		const base = surfaced(25, 0);
		const first = at(SAND.x + 25, SAND.z + 28);
		const start: Scout = {
			...base,
			alert: { ...base.alert, state: 'spotted', sees: true, at: first, seeMs: 500 }
		};
		// Player stays nearby (28 m away, circling the Trooper) for 60 seconds.
		const nearby = (ms: number, s: Scout) => {
			const a = (ms / 1000) * 0.25;
			return at(s.position.x + Math.sin(a) * 28, s.position.z + Math.cos(a) * 28);
		};
		const { steps } = watch(start, world, 60, nearby);
		expect(steps.some((x) => x.digs)).toBe(false);
		expect(steps.every((x) => x.scout.trooper!.phase === 'up')).toBe(true);
		// Walks on foot to keep pursuing.
		const walked = steps.at(-1)!.scout.walked;
		expect(walked).toBeGreaterThan(40);
		// Does not take flight at short range (< fly.minDist).
		expect(steps.some((x) => x.scout.flight?.phase === 'air')).toBe(false);
	});

	it('takes flight to close a long gap, lands cleanly, and resumes walking', () => {
		// Surfaced Trooper at SAND; player moves 85 m away (above fly.minDist, below burrow.far).
		const target = at(SAND.x + 85, SAND.z);
		const start: Scout = {
			...surfaced(0, 0),
			alert: { ...surfaced(0, 0).alert, state: 'heard', at: target }
		};
		const { steps } = watch(start, world, 18, () => target);
		const airSteps = steps.filter((x) => x.scout.flight?.phase === 'air');
		const landed = steps.find((x) => x.landed);
		expect(airSteps.length).toBeGreaterThan(60);
		expect(Math.max(...airSteps.map((x) => x.scout.position.y))).toBeGreaterThan(2);
		expect(landed).toBeDefined();
		// Never burrowed at 85 m (< burrow.far).
		expect(steps.some((x) => x.digs)).toBe(false);
		// After landing, resumes walking on foot.
		const afterLand = steps.filter((x) => x.ms > landed!.ms + 500);
		expect(afterLand.some((x) => x.scout.trooper!.phase === 'up' && !x.scout.flight)).toBe(true);
		expect(apart(steps.at(-1)!.scout.position, target)).toBeLessThan(35);
	});

	it('only burrows again when the player is far away, and keeps the underground trip brief', () => {
		// Surfaced Trooper on soft ground with restMs expired and flight cooling down; player is far away (150 m).
		const farQuarry = at(SAND.x + 150, SAND.z);
		const start: Scout = { ...surfaced(0, 0, 7, 0), flyMs: TROOPER.fly.restMs };
		const { steps } = watch(start, world, 35, () => farQuarry);
		const dig = steps.find((x) => x.digs);
		expect(dig).toBeDefined();
		// Waited for sustained far hold time before digging.
		expect(dig!.ms).toBeGreaterThanOrEqual(TROOPER.burrow.holdMs - 50);
		// Brief underground trip: surfaces again soon after going under.
		const underStart = steps.find((x) => x.ms > dig!.ms && x.scout.trooper!.phase === 'under')!;
		const broke = steps.find((x) => x.ms > underStart.ms && x.breaks)!;
		expect(broke).toBeDefined();
		expect(broke.ms - underStart.ms).toBeLessThan(TROOPER.burrow.underMaxMs + 3000);
		// And stays above ground for at least burrow.upMs afterward.
		const secondDig = steps.find((x) => x.ms > broke.ms && x.digs);
		expect(secondDig).toBeUndefined();
		expect(surfacings(world, steps).wrong).toEqual([]);
	});

	it('does not repeatedly surface and dive when distance oscillates near the burrow threshold', () => {
		const start = surfaced(0, 0, 7, 0);
		// Oscillate player distance around burrow.far (95 m): 88 m <-> 102 m every 2 seconds.
		const jitter = (ms: number, s: Scout) => {
			const dist = TROOPER.burrow.far + 7 * Math.sin((ms / 2000) * 2 * Math.PI);
			return at(s.position.x + dist, s.position.z);
		};
		const { steps } = watch(start, world, 60, jitter);
		// Rapid jitter across the threshold never triggers a single dive.
		expect(steps.filter((x) => x.digs)).toHaveLength(0);

		// Even slower oscillations (staying > far for 4 s, then dipping to 88 m) never cause repeated dives.
		const slow = (ms: number, s: Scout) => {
			const dist = TROOPER.burrow.far + 8 * Math.sin((ms / 10_000) * 2 * Math.PI);
			return at(s.position.x + dist, s.position.z);
		};
		const { steps: slowSteps } = watch(start, world, 45, slow);
		expect(slowSteps.filter((x) => x.digs).length).toBeLessThanOrEqual(1);
		expect(slowSteps.filter((x) => x.breaks).length).toBeLessThanOrEqual(1);
	});

	it('falls cleanly to the ground when killed in mid-flight', () => {
		const target = at(SAND.x + 85, SAND.z);
		const start: Scout = {
			...surfaced(0, 0),
			alert: { ...surfaced(0, 0).alert, state: 'heard', at: target }
		};
		const { s: flying } = watch(
			start,
			world,
			10,
			() => target,
			() => ({}),
			(step) => step.scout.flight?.phase === 'air' && step.scout.position.y > 2
		);
		expect(flying.flight?.phase).toBe('air');
		const shot = { ...flying, health: { ...flying.health, left: 0 } };
		const { s: end, steps } = watch(shot, world, 4, () => target);
		expect(steps[0]!.down).toBeDefined();
		expect(steps.some((x) => x.landed)).toBe(true);
		expect(end.position.y).toBeCloseTo(soft.ground.height(end.position.x, end.position.z), 2);
		expect(end.flight ?? end.drop).toBeUndefined();
	});
});

describe('told to rise (#4338)', () => {
	const phaseOf = (s: Scout) => s.trooper!.phase;
	const msTo = (steps: readonly Watched[], is: (s: Watched) => boolean) =>
		steps.find(is)?.ms ?? Infinity;

	it('swells at once where it lies, knowing of nobody, with no ridge first, and breaks out a second later', () => {
		const { steps } = watch(toldToRise(under(0, 0)), world, 4, () => null);
		expect(steps[0]!.swells).toBeTruthy();
		const out = msTo(steps, (s) => !!s.breaks);
		expect(out).toBeGreaterThanOrEqual(1000);
		expect(out).toBeLessThan(1300);
		expect(phaseOf(steps.at(-1)!.scout)).toBe('up');
		// Untold, it is still down there by then.
		expect(phaseOf(watch(under(0, 0), world, 4, () => null).s)).toBe('under');
	});

	it('whatever it is at: just dug in, or stopped by a Soldier’s call', () => {
		const s = under(0, 0);
		const dug = { ...s, trooper: { ...s.trooper!, restMs: TROOPER.burrow.digRestMs } };
		const called: Scout = {
			...s,
			told: { by: 9, rank: 1, phase: 'call', ms: 0, at: SAND, look: SAND, leave: [] }
		};
		for (const one of [dug, called])
			expect(stepTrooper(toldToRise(one), null, world, STEP_MS).swells).toBeTruthy();
	});

	it('under a road it makes for the nearest soft ground, and comes up there within seconds', () => {
		const [main] = world.layout.streets;
		let tried = 0;
		for (let x = main!.from + 20; x < main!.to - 20; x += 23) {
			const s = trooperAt(world, { x, z: main!.at }, 0, 7);
			const { steps } = watch(
				toldToRise(s),
				world,
				12,
				() => null,
				undefined,
				(w) => !!w.breaks
			);
			const last = steps.at(-1)!;
			expect(last.breaks, `from ${x}`).toBeTruthy();
			expect(hardBy(world, last.breaks!), `from ${x}`).toBeNull();
			tried++;
		}
		expect(tried).toBeGreaterThan(5);
	});

	it('from anywhere on its rounds: at once on soft ground, and under walls from where no open way leads', () => {
		const starts = world.places.rounds.filter((p) => p.plant === undefined);
		expect(starts.length).toBeGreaterThan(40);
		for (const p of starts.filter((_, k) => k % 3 === 0)) {
			const s = toldToRise(trooperAt(world, p, 0, 7));
			const { steps } = watch(
				s,
				world,
				15,
				() => null,
				undefined,
				(w) => !!w.swells
			);
			const last = steps.at(-1)!;
			expect(last.swells, `from ${p.x}, ${p.z}`).toBeTruthy();
			expect(hardBy(world, last.swells!)).toBeNull();
			if (soft.at(p, TROOPER.room)) expect(steps).toHaveLength(1);
		}
	});

	it('never nearer its quarry than ever: right under them it comes up further off', () => {
		const crowded = (p: { x: number; z: number }) => apart(p, SAND) < TROOPER.spot.near;
		const { steps } = watch(toldToRise(under(3, 0)), world, 12, there, () => ({ crowded }));
		const out = steps.find((s) => s.breaks)!;
		expect(apart(out.breaks!, SAND)).toBeGreaterThanOrEqual(TROOPER.spot.near);
	});

	it('still comes up when they walk over the swell, and not again once it is out', () => {
		let s = toldToRise(under(0, 0));
		s = stepTrooper(s, null, world, STEP_MS).scout;
		expect(phaseOf(s)).toBe('swell');
		const from = s.position;
		const crowded = (p: { x: number; z: number }) => apart(p, from) < 5;
		s = stepTrooper(s, null, world, STEP_MS, { crowded }).scout;
		expect(phaseOf(s)).toBe('under');
		const { s: end, steps } = watch(
			s,
			world,
			8,
			() => null,
			() => ({ crowded })
		);
		expect(steps.filter((w) => w.breaks)).toHaveLength(1);
		expect(end.trooper).not.toHaveProperty('ordered');
	});

	it('is nothing to one above the ground, climbing out, digging in or dead', () => {
		const up = surfaced(0, 0);
		const as = (phase: 'climb' | 'dig') => ({ ...up, trooper: { ...up.trooper!, phase, sunk: 2 } });
		const dead = { ...under(0, 0), health: { max: 4, left: 0 }, fell: true as const };
		const others = [up, as('climb'), as('dig'), dead, soldierAt(world, SAND, 0)];
		for (const s of others) expect(toldToRise(s)).toBe(s);
	});
});
