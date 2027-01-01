// The Invid Soldier (#3424): it walks, it goes by its own eyes and ears, and it warns before everything it does.
import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { STEP_MS } from '../loop';
import type { Noise } from '../guide/alert';
import type { Vec3 } from '../math';
import { give, RANK, toldOn } from './invidOrders';
import { scoutAt, scoutsApart, scoutShapes, type Scout, type ScoutQuarry } from './scout';
import { apart, at, townOf } from './scout.checks';
import {
	SOLDIER,
	pickBigger,
	soldierAt,
	soldierGround,
	stepSoldier,
	type SoldierSenses,
	type SoldierStep
} from './soldier';

const { world } = townOf(5, '&saddlegun=off');
const EAST = Math.PI / 2;
const WALK = (SOLDIER.walk * STEP_MS) / 1000 + 1e-6;
type Where = (ms: number, s: Scout) => Vec3 | null;
/** `s` for `seconds`, its quarry where `where` says. */
function watch(
	s: Scout,
	seconds: number,
	where: Where,
	senses: (s: Scout) => SoldierSenses = () => ({})
) {
	const steps: (SoldierStep & { readonly ms: number; readonly quarry: Vec3 | null })[] = [];
	for (let t = 0; t < (seconds * 1000) / STEP_MS; t++) {
		const ms = t * STEP_MS;
		const quarry = where(ms, s);
		const q: ScoutQuarry | null = quarry && { position: quarry, afoot: true };
		const step = stepSoldier(toldOn(s, STEP_MS), q, world, STEP_MS, senses(s));
		steps.push({ ...step, ms, quarry });
		s = step.scout;
	}
	return { s, steps };
}
/** `s`, never rested enough to fly (#4163, ./bigFly.test). */
const grounded = (s: Scout): Scout => ({ ...s, flyMs: 1e9 });
const stood = (x = -60) => soldierAt(world, { x, z: 0 }, EAST, 7);
/** Two Scouts ahead of it that have seen nothing. */
const pair = [
	scoutAt(world, { x: -40, z: 4 }, EAST, 1),
	scoutAt(world, { x: -40, z: -4 }, EAST, 2)
];
const led = () => ({ others: pair });
const fastest = (steps: readonly SoldierStep[]) =>
	Math.max(...steps.map(({ scout: s }) => apart(s.position, s.before.position)));

describe('the Invid Soldier walks (#3424)', () => {
	it('is standard on Earth in their waves, off the Experimental menu, with ?bigger=off and Meet one now links (#3745)', () => {
		expect(EXPERIMENTS.find((e) => e.param === 'bigger')).toBeUndefined();
		expect(['', '?bigger=waves', '?bigger=x'].map(pickBigger)).toEqual(['waves', 'waves', 'waves']);
		expect(
			[
				'?bigger=off',
				'?bigger=soldier',
				'?bigger=trooper',
				'?bigger=enforcer',
				'?bigger=pink',
				'?bigger=green'
			].map(pickBigger)
		).toEqual(['off', 'soldier', 'trooper', 'enforcer', 'pink', 'green']);
	});

	it.each([5, 1, 42])('goes the rounds of the streets at a walk, never stuck (seed %i)', (seed) => {
		const town = townOf(seed).world;
		let s = grounded(soldierAt(town, { x: 0, z: 0 }, EAST));
		const been = new Set<number>();
		let still = 0;
		for (let t = 0; t < (8 * 60_000) / STEP_MS; t++) {
			s = stepSoldier(s, null, town, STEP_MS).scout;
			been.add(s.mind.next);
			const moved = apart(s.position, s.before.position);
			expect(moved).toBeLessThanOrEqual(WALK);
			still = moved < 0.002 ? still + STEP_MS : 0;
			if (still > 6000) expect(still, `stuck at ${s.position.x}, ${s.position.z}`).toBe(0);
		}
		expect(been.size).toBeGreaterThan(5);
		expect(s.walked).toBeGreaterThan(400);
	});

	it('never goes faster, whatever happens: seen, shot at, sent, or its quarry right by it', () => {
		const sent = give(
			[grounded(stood())],
			{ id: 1, rank: RANK.royalCommand, position: at(-90, 0) },
			{
				by: 1,
				rank: RANK.royalCommand,
				at: at(30, 0),
				leave: []
			}
		);
		const runs = [
			watch(grounded(stood()), 20, (ms) => at(ms < 9000 ? 20 : -45, ms < 9000 ? 0 : 3)),
			watch(
				{ ...grounded(stood()), alert: { ...stood().alert, state: 'heard', at: at(60, 0) } },
				20,
				() => null
			),
			watch(sent[0]!, 20, () => null)
		];
		for (const { steps, s } of runs) {
			expect(fastest(steps)).toBeLessThanOrEqual(WALK);
			expect(s.walked, 'it did walk').toBeGreaterThan(8);
		}
	});

	it('is heard at every step, slow and even', () => {
		const { steps } = watch(grounded(stood()), 20, () => at(70, 0));
		const feet = steps.filter((s) => s.step).map((s) => s.ms);
		expect(feet.length).toBeGreaterThan(10);
		const gaps = feet.slice(3, 10).map((ms, k) => ms - feet[k + 2]!);
		expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(60);
	});

	it('walks after its own when it sees them run at something, and stays behind', () => {
		const chasing = pair.map((s) => ({
			...s,
			position: { ...s.position, x: 0 },
			alert: { ...s.alert, state: 'spotted' as const, at: at(20, 0) }
		}));
		const { s, steps } = watch(
			stood(),
			20,
			() => null,
			() => ({ others: chasing })
		);
		expect(s.position.x).toBeGreaterThan(-60 + 15);
		expect(s.position.x).toBeLessThan(0);
		expect(
			steps.some((x) => x.calls),
			'it was told nothing'
		).toBe(false);
	});

	it('walks round what stands there now, whatever the last run blew up', () => {
		const { layout, world: whole } = townOf(5).world;
		const props = whole.boxes.filter((e) => e.placement && e.box.center.y + e.box.half.y > 0.8);
		const gone = new Set<NonNullable<(typeof props)[number]['placement']>>();
		const mine = { ...whole, gone };
		const spots = props.map(({ box }) => ({ x: box.center.x, z: box.center.z }));
		const held = () => {
			const ground = soldierGround(layout, mine);
			return spots.filter((p) => apart(ground.out(p), p) > 1e-6).length;
		};
		for (const p of props) gone.add(p.placement!);
		const after = held();
		// The next run fills the one set afresh.
		gone.clear();
		const before = held();
		expect(before).toBeGreaterThan(after);
		// ...and as many gone, but not the same ones, is another street.
		const standing = props.filter(
			({ box }, k) => apart(soldierGround(layout, mine).out(spots[k]!), spots[k]!) > 1e-6 && box
		);
		const [a, b] = [standing[0]!, standing.at(-1)!];
		const at = ({ box }: typeof a) => ({ x: box.center.x, z: box.center.z });
		gone.add(a.placement!);
		expect(apart(soldierGround(layout, mine).out(at(a)), at(a))).toBeLessThan(1e-6);
		gone.clear();
		gone.add(b.placement!);
		expect(apart(soldierGround(layout, mine).out(at(a)), at(a))).toBeGreaterThan(1e-6);
	});

	it('is never shoved along by a Scout that walks into it', () => {
		const s = stood();
		const by = { ...pair[0]!, position: { ...s.position, x: s.position.x + 0.5 } };
		const [scout, soldier] = scoutsApart([by, s], world, STEP_MS);
		expect(soldier!.position).toEqual(s.position);
		expect(scout!.position.x).toBeGreaterThan(by.position.x);
	});

	it('is not shoved into a car by another (#3967)', () => {
		const ground = soldierGround(world.layout, world.world);
		const free = (p: { x: number; z: number }) => apart(ground.out(p), p) < 1e-6;
		const cars = world.world.boxes.filter((b) => b.placement?.item.startsWith('rivercars/'));
		let beside = 0;
		for (const { box } of cars)
			for (let k = 0; k < 8; k++) {
				const a = (k / 8) * 2 * Math.PI;
				const { x, z } = box.center;
				const p = ground.free({ x: x + Math.sin(a) * 3, z: z + Math.cos(a) * 3 });
				const by = { x: p.x + Math.sin(a), z: p.z + Math.cos(a) };
				if (!free(p) || !free(by)) continue;
				beside++;
				let two: readonly Scout[] = [soldierAt(world, p, 0, 7), soldierAt(world, by, 0, 8)];
				for (let t = 0; t < 60; t++) {
					two = scoutsApart(two, world, STEP_MS);
					for (const s of two) expect(free(s.position), `${x}, ${z} from ${k}`).toBe(true);
				}
			}
		expect(beside).toBeGreaterThan(20);
	});

	it('is a person’s size: what a shot has to hit', () => {
		const [box, ...rest] = scoutShapes(stood());
		expect(rest).toEqual([]);
		expect(box!.half).toEqual({ x: 0.63, y: 1.14, z: 0.4 });
	});
});

describe('two on their rounds (#4119)', () => {
	const { rounds } = world.places;
	// At 97 one going by nudges the other as it stands there.
	const mine = [5, 25, 45, 65, 85, 97, 105];
	/** Two, `off` m either side of round `k`, making for it and for round `other`, for `seconds`. */
	function patrol(k: number, off: number, other = k, seconds = 120) {
		const p = rounds[k]!;
		const put = (dx: number, id: number, next: number): Scout => {
			const s = soldierAt(world, { x: p.x + dx, z: p.z }, 0, id);
			return grounded({ ...s, mind: { ...s.mind, next } });
		};
		let two: readonly Scout[] = [put(-off, 7, k), put(off, 8, other)];
		/** How often each has stood its time at a stop and gone on. */
		const left = [0, 0];
		let least = Infinity;
		for (let t = 0; t < (seconds * 1000) / STEP_MS; t++) {
			// One after the other, each going by what the rest do now, as in a run.
			const now = [...two];
			now.forEach((s, i) => {
				const { scout } = stepSoldier(s, null, world, STEP_MS, { others: [now[1 - i]!] });
				if (scout.mind.next !== s.mind.next && s.mind.dwellMs >= SOLDIER.dwellMs) left[i]!++;
				now[i] = scout;
			});
			two = scoutsApart(now, world, STEP_MS);
			least = Math.min(least, apart(two[0]!.position, two[1]!.position));
		}
		return { left, least };
	}

	it.each(mine)('both stand at a stop and walk on, that began beside one (round %i)', (k) => {
		const { left, least } = patrol(k, 2);
		expect(Math.min(...left)).toBeGreaterThanOrEqual(2);
		expect(least).toBeGreaterThan(3.5);
	});

	it('neither holds the other up when they come to it from either side', () => {
		const { left, least } = patrol(mine[1]!, 12);
		expect(Math.min(...left)).toBeGreaterThanOrEqual(2);
		expect(least).toBeGreaterThan(3.5);
	});

	it('nor when their two stops are the one spot', () => {
		const twins = rounds.flatMap((p, k) => {
			const j = rounds.findIndex((q, i) => i > k && q.plant === undefined && apart(p, q) < 0.01);
			return p.plant === undefined && j > 0 ? [[k, j] as const] : [];
		});
		expect(twins.length).toBeGreaterThan(0);
		const [k, j] = twins[0]!;
		const { left, least } = patrol(k, 2, j);
		expect(Math.min(...left)).toBeGreaterThanOrEqual(2);
		expect(least).toBeGreaterThan(3.5);
	});
});

describe('what it orders (#3424)', () => {
	it('puts its arm up and calls, holds it for about a second, and only then sends them where it sees you', () => {
		const { steps } = watch(stood(), 6, () => at(-20, 0), led);
		const calls = steps.filter((s) => s.calls);
		const orders = steps.filter((s) => s.order);
		expect(calls.length).toBeGreaterThan(0);
		expect(orders.length).toBeGreaterThan(0);
		const held = orders[0]!.ms - calls[0]!.ms;
		expect(held).toBeGreaterThan(900);
		expect(held).toBeLessThan(1400);
		expect(orders[0]!.order).toMatchObject({ by: 7, rank: RANK.soldier, at: at(-20, 0) });
		// It stands while it does, facing them.
		for (const s of steps.filter((x) => x.ms > calls[0]!.ms + 500 && x.ms < orders[0]!.ms))
			expect(s.scout.speed).toBeLessThan(0.05);
	});

	it('sends them to the wrong place if you are out of its sight before the arm drops', () => {
		let up: number | null = null;
		const seen = at(-20, 0);
		const gone = at(-20, 400);
		const s0 = stood();
		let s = s0;
		const orders: Vec3[] = [];
		for (let t = 0; t < 6 * 60; t++) {
			const q = up !== null && t * STEP_MS > up + 400 ? gone : seen;
			const step = stepSoldier(s, { position: q, afoot: true }, world, STEP_MS, led());
			if (step.calls) up ??= t * STEP_MS;
			if (step.order) orders.push(step.order.at);
			s = step.scout;
		}
		expect(orders.length).toBeGreaterThan(0);
		orders.forEach((o) => expect(o).toEqual(seen));
	});

	it('never says where a hidden quarry really is, however they dodge about', () => {
		// In and out from behind the houses, quiet, all over the town: never the same spot twice.
		let s = stood(-30);
		let last: Vec3 | null = null;
		let given = 0;
		let blind = 0;
		for (let t = 0; t < 120 * 60; t++) {
			const k = t / 60;
			const q = at(40 * Math.sin(k / 7) + k / 100, 70 * Math.sin(k / 3));
			const step = stepSoldier(s, { position: q, afoot: true }, world, STEP_MS, led());
			s = step.scout;
			if (s.alert.state === 'spotted' && s.alert.sees) last = q;
			if (!step.order) continue;
			given++;
			expect(step.order.at).toEqual(last);
			if (last !== q) {
				blind++;
				expect(apart(step.order.at, q)).toBeGreaterThan(0);
			}
		}
		expect(given).toBeGreaterThan(3);
		expect(blind, 'some of them given blind').toBeGreaterThan(0);
	});

	it('has nothing to say to nobody, or having seen nobody', () => {
		const silent = (steps: readonly SoldierStep[]) =>
			steps.filter((s) => s.calls || s.order).length;
		expect(silent(watch(stood(), 10, () => at(-20, 0)).steps), 'nobody to tell').toBe(0);
		expect(silent(watch(stood(), 10, () => null, led).steps), 'nobody seen').toBe(0);
		expect(silent(watch(stood(), 10, () => at(-20, 0), led).steps)).toBeGreaterThan(0);
	});

	it('hears a shot close by, and feels no protoculture: a decoy is nothing to it but Scouts to point off it', () => {
		const shot: Noise = { at: at(-35, 30), reach: 45 };
		const heard = watch(
			stood(),
			1,
			() => null,
			() => ({ noise: [shot] })
		).s;
		expect(heard.alert).toMatchObject({ state: 'heard', at: shot.at });
		// A cracked cell beside those Scouts, in plain view: it goes on its way...
		const lures = [at(-40, 0)];
		const calm = watch(
			stood(),
			4,
			() => null,
			() => ({ others: pair, lures })
		);
		expect(calm.s.alert.state).toBe('unaware');
		// ...and once it has seen somebody, says to leave it.
		const { steps } = watch(
			stood(),
			4,
			() => at(-20, 0),
			() => ({ others: pair, lures })
		);
		expect(steps.find((x) => x.order)!.order!.leave).toEqual(lures);
	});
});

describe('its laser (#3424)', () => {
	it('is for somebody close: the other arm comes up for most of a second, then one straight shot', () => {
		const q = at(-48, 0);
		const { steps } = watch(stood(), 5, () => q);
		const aims = steps.findIndex((s) => s.scout.soldier?.laser?.phase === 'aim');
		const fires = steps.findIndex((s) => s.beam);
		expect(aims).toBeGreaterThanOrEqual(0);
		expect(steps[fires]!.ms - steps[aims]!.ms).toBeGreaterThan(800);
		const { from, dir } = steps[fires]!.beam!;
		// Right through them.
		const k = q.x - from.x;
		expect(Math.abs(from.z + (dir.z / dir.x) * k)).toBeLessThan(0.3);
		expect(from.y + (dir.y / dir.x) * k).toBeGreaterThan(0.4);
		expect(from.y + (dir.y / dir.x) * k).toBeLessThan(1.7);
		expect(
			watch(stood(), 5, () => at(-60 + SOLDIER.laser.reach + 6, 0)).steps.some((s) => s.beam)
		).toBe(false);
	});

	it('goes where they were as its arm stopped following: a late step aside is a miss', () => {
		const from = at(-48, 0);
		let aimed: number | null = null;
		const { steps } = watch(stood(), 4, (ms, s) => {
			const laser = s.soldier?.laser;
			if (laser?.phase === 'aim' && laser.ms >= SOLDIER.laser.aimMs - 200) aimed ??= ms;
			return aimed === null ? from : at(-48, Math.min(3, ((ms - aimed) / 1000) * 8));
		});
		const fired = steps.find((s) => s.beam);
		expect(fired).toBeDefined();
		const { beam, quarry } = fired!;
		const off = beam!.from.z + (beam!.dir.z / beam!.dir.x) * (-48 - beam!.from.x) - quarry!.z;
		expect(Math.abs(off)).toBeGreaterThan(1);
	});
});
