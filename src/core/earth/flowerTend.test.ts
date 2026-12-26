// The Invid tend the Flowers of Life (#3228): a patch is a place on their
// rounds, one they care about more than the rest, and bent over it they see
// less. What that brings about is tested here, never told to them.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Run } from '../run';
import { longestStill, nearestPatch, tender, visitsIn, type Visit } from './flowerTend.checks';
import {
	away,
	begin,
	last,
	patches,
	patchOf,
	play,
	pulled,
	before,
	rulesFor,
	STAND,
	world
} from './flowers.checks';
import { SCOUT, scoutAt, scoutPlaces, startScouts, type Scout } from './scout';
import { apart, at, hunt, townOf } from './scout.checks';

const street = patchOf('street');
const PATCH = patches[street.k]!;
/** `d` m from the middle of the street's patch, `turn` round from the way `s` faces. */
const off = (s: Scout, d: number, turn: number) => {
	const a = s.heading + turn;
	return at(PATCH.x + Math.sin(a) * d, PATCH.z + Math.cos(a) * d);
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

describe('one Invid on its rounds (#3228)', () => {
	let steps: Scout[][];
	let visits: Visit[];
	beforeAll(() => {
		const { sim } = townOf(5);
		const [scout] = startScouts(world, sim.spawn.position);
		steps = hunt(scout!, world, 480, null).steps.map((s) => [s.scout]);
		visits = visitsIn(patches, steps);
	}, 30_000);

	it('comes by every patch, and more often than any other place', () => {
		for (const k of patches.keys())
			expect(visits.filter((v) => v.patch === k).length, `patch ${k}`).toBeGreaterThan(1);
		// It still walks the rest of the town between.
		const { been } = steps.at(-1)![0]!.mind;
		expect(been.filter((ms) => ms > 0).length).toBeGreaterThan(12);
	});

	it('stays about eight seconds, bent over it and facing it', () => {
		expect(visits.length).toBeGreaterThan(3);
		for (const v of visits.slice(0, -1)) {
			expect(v.to - v.from).toBeGreaterThan(7000);
			expect(v.to - v.from).toBeLessThan(9000);
		}
		for (const [s] of steps.filter(([s]) => s!.mind.tends)) {
			const p = patches[nearestPatch(patches, s!)]!;
			expect(apart(p, s!.position)).toBeLessThan(3.2);
		}
		const settled = steps.filter(([s]) => s!.mind.tends && s!.mind.dwellMs > 1000);
		expect(settled.length).toBeGreaterThan(100);
		for (const [s] of settled) {
			const p = patches[nearestPatch(patches, s!)]!;
			const to = Math.atan2(p.x - s!.position.x, p.z - s!.position.z);
			expect(Math.abs(wrap(to - s!.heading))).toBeLessThan(0.1);
		}
	});

	it('wanders off again, and leaves long enough to use', () => {
		expect(visits.length).toBeGreaterThan(3);
		for (const k of patches.keys()) {
			const mine = visits.filter((v) => v.patch === k);
			mine.slice(1).forEach((v, i) => expect(v.from - mine[i]!.to).toBeGreaterThan(30_000));
		}
		expect(longestStill(steps, 1)).toBeLessThan(11_000);
	});

	it('has a place for each patch, and none in a town with none', () => {
		const { sim, ground } = townOf(5);
		const plants = (flowers: typeof patches) =>
			scoutPlaces({ ...sim.layout, flowers }, ground).rounds.flatMap((p) => p.plant ?? []);
		expect(plants(patches)).toEqual([0, 1, 2]);
		expect(plants([])).toEqual([]);
	});
});

describe('one bent over a patch (#3228)', () => {
	it('is crept up on from behind, unseen; from in front, it sees you', () => {
		for (const turn of [0.4, 2, 4.1]) {
			const s = tender(world, PATCH, turn);
			expect(s.mind.tends, `from ${turn}`).toBe(true);
			// Five seconds, up to just out of its reach.
			const behind = hunt(s, world, 5, (t) => off(s, 20 - 2.6 * t, Math.PI));
			expect(behind.steps.some((x) => x.scout.alert.sees)).toBe(false);
			expect(behind.scout.mind.tends).toBe(true);
			const before = hunt(
				s,
				world,
				5,
				(t) => off(s, 14 - 2 * t, 0.1),
				(x) => x.raised === 'spotted'
			);
			expect(before.steps.at(-1)!.raised, `in front, from ${turn}`).toBe('spotted');
			expect(before.scout.mind.tends).toBeUndefined();
		}
	});

	it('sees less to its sides than one that is not', () => {
		const s = tender(world, PATCH, 0.4);
		expect(s.mind.tends).toBe(true);
		const { x, z } = s.position;
		const a = s.heading + (50 * Math.PI) / 180;
		const side = at(x + Math.sin(a) * 9, z + Math.cos(a) * 9);
		expect(hunt(s, world, 1, side).steps.some((n) => n.scout.alert.sees)).toBe(false);
		const idle = scoutAt(world, s.position, s.heading);
		expect(hunt(idle, world, 0.1, side).scout.alert.sees).toBe(true);
	});

	it('still feels protoculture at work, and goes', () => {
		const run: Run = { ...away(begin()), scouts: [tender(world, PATCH, 0.4)] };
		expect(run.scouts![0]!.mind.tends).toBe(true);
		const torn = pulled({ ...before('yard'), scouts: run.scouts! });
		const s = last(torn).scouts![0]!;
		expect(s.alert.state).toBe('heard');
		expect(s.mind.tends).toBeUndefined();
	});
});

describe('a torn patch (#3228)', () => {
	it('is looked at now and then, not tended, until it has grown', () => {
		const start = tender(world, PATCH, 0.4);
		const bare = { bare: [street.k], minded: [] };
		const steps = hunt(start, world, 420, null, undefined, bare).steps.map((s) => [s.scout]);
		const mine = visitsIn(patches, steps.slice(1)).filter((v) => v.patch === street.k);
		expect(mine).toEqual([]);
		// It comes back all the same, and stands there a moment.
		let times = 0;
		let there = true;
		for (const [s] of steps) {
			const d = apart(s!.position, PATCH);
			if (!there && d < SCOUT.tend.off + 0.3) times++;
			there = d < SCOUT.tend.off + 0.3 || (there && d < 20);
		}
		expect(times).toBeGreaterThan(1);
		const grown = hunt(start, world, 200, null).steps.map((s) => [s.scout]);
		expect(visitsIn(patches, grown).length).toBeGreaterThan(1);
	}, 30_000);

	it('is known to be torn by the run', () => {
		const got = last(pulled(before('street')));
		expect(got.flowers!.torn[street.k]).not.toBeNull();
		const late = { ...away(got), clock: got.clock + 60_000 };
		const s = tender(world, PATCH, 0.4);
		expect(s.mind.tends).toBe(true);
		const on = play({ ...late, scouts: [s] }, 500);
		expect(last(on).scouts![0]!.mind.tends).toBeUndefined();
		const grown = { ...late, clock: got.clock + 400_000, scouts: [s] };
		expect(last(play(grown, 500)).scouts![0]!.mind.tends).toBe(true);
	});
});

describe('several about (#3228)', () => {
	/** Six of them in from one side, as a wave comes, and nobody to hunt. */
	const pack = (): Run => ({
		...away(begin()),
		scouts: [0, 1, 2, 3, 4, 5].map((k) => scoutAt(world, { x: 150 + 6 * k, z: 60 }, 0, k + 1))
	});
	let steps: (readonly Scout[])[];
	beforeAll(() => {
		steps = play(pack(), 150_000, STAND).map((s) => s.run.scouts!);
	}, 60_000);

	it('never stand two at one patch, and none is left out', () => {
		const visits = visitsIn(patches, steps);
		expect(new Set(visits.map((v) => v.patch)).size).toBe(3);
		for (const a of visits)
			for (const b of visits)
				if (a !== b && a.patch === b.patch)
					expect(a.to < b.from || b.to < a.from, JSON.stringify([a, b])).toBe(true);
		expect(new Set(visits.map((v) => v.who)).size).toBeGreaterThan(1);
	});

	it('still leave each alone long enough to use, and none gets stuck', () => {
		const visits = visitsIn(patches, steps);
		expect(visits.length).toBeGreaterThan(3);
		for (const k of patches.keys()) {
			const mine = visits.filter((v) => v.patch === k).sort((a, b) => a.from - b.from);
			mine.slice(1).forEach((v, i) => expect(v.from - mine[i]!.to).toBeGreaterThan(20_000));
		}
		expect(longestStill(steps, 1)).toBeLessThan(12_000);
	});

	it('are the same run from the same seed and presses', () => {
		const again = play(pack(), 40_000).map((s) => s.run.scouts!);
		expect(visitsIn(patches, again).length).toBeGreaterThan(0);
		expect(again.at(-1)).toEqual(steps[again.length - 1]);
	}, 30_000);

	it('end a wave when they are down, bent over a patch or not', () => {
		const on = rulesFor('&at=yard&wave=2');
		const s = tender(world, PATCH, 0.4);
		expect(s.mind.tends).toBe(true);
		const run: Run = { ...away(begin(on), on), scouts: [s] };
		expect(last(play(run, 100, STAND, on)).waves?.phase).toBe('fighting');
		const shot = { ...run, scouts: [{ ...s, health: { ...s.health, left: 0 } }] };
		expect(last(play(shot, 100, STAND, on)).waves?.phase).toBe('quiet');
	});
});
