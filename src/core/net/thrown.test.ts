// Thrown off the Cyclone (#4093) in a run's rules, off the input record, and in a shared
// world: what core/net wires up. How it goes is core/earth/thrown's tests.
import { describe, expect, it } from 'vitest';
import {
	bikeOf,
	clawing,
	GAS,
	ridingAt,
	standing,
	STILL,
	thrownRules,
	wall
} from '../earth/thrown.checks';
import * as drive from '../drive';
import { pickShotBunch } from '../earth/bunchPose';
import { EXPERIMENTS } from '../experiments';
import { use } from '../players/hands.checks';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { stepRun, type Run, type RunInput, type RunRules } from '../run';
import { createLatch, latch, replayInput, sampleInput } from './input';
import { othersIn } from './mp/sharedPoses';
import { isRunStart, startRun, type RunStart } from './start';
import { viewOf } from './view';

const ON = thrownRules();
const WALLED = standing(ON, [wall(8)]);
const plain = (x: unknown) => JSON.parse(JSON.stringify(x)) as unknown;
const friend = (rules: RunRules) => startRun(rules, { from: 'deck', speed: 0, stages: [] });

/** `run` played alone and beside a friend, the world over the wire every tick: what the friend is shown. */
function watched(run: Run, rules: RunRules, ticks: number, input: RunInput) {
	let alone = run;
	let world = joinWorld(createWorld(run, SOLO), 'ben', friend(rules));
	const roster = [{ id: 1, player: SOLO }];
	const stances: (string | undefined)[] = [];
	for (let t = 0; t < ticks; t++) {
		alone = stepRun(alone, input, rules).run;
		world = stepWorld(world, { [SOLO]: input, ben: STILL }, rules).world;
		world = plain(world) as typeof world;
		const mine = seatOf(world, SOLO);
		expect(plain([mine.foot, mine.drive ?? null]), `tick ${t}`).toEqual(
			plain([alone.foot, alone.drive ?? null])
		);
		const seen = viewOf(world, 'ben', rules);
		const { pose } = othersIn(seen, roster, t, rules)[0]!;
		const { tumble, position, grounded } = alone.foot!;
		if (tumble) {
			expect(pose.stance, `tick ${t}`).toBe(grounded ? 'roll' : 'thrown');
			expect({ x: pose.x, y: pose.y, z: pose.z }).toEqual({ ...position });
		} else expect(['roll', 'thrown'], `tick ${t}`).not.toContain(pose.stance);
		// The bike as they are shown it: where it is, and how far over.
		const theirs = seen.cars?.find((c) => c.id === bikeOf(alone, rules)?.id);
		if (!alone.drive)
			expect(plain(theirs), `tick ${t}: the bike`).toEqual(plain(bikeOf(alone, rules)));
		stances.push(pose.stance);
	}
	return { stances, alone };
}

describe('thrown off the Cyclone in a run (#4093)', () => {
	it('is for everyone, with no Experimental switch, and off with ?thrown=off', () => {
		expect(ON.drive!.tuning).toMatchObject({ thrown: drive.THROWN });
		expect(thrownRules('&thrown=off').drive!.tuning).not.toHaveProperty('thrown');
		expect(EXPERIMENTS.find((e) => e.param === 'thrown')).toBeUndefined();
	});

	it.each([
		['a Scout’s claw', () => clawing(ridingAt(ON, 14), ON), ON, STILL],
		['a wall', () => ridingAt(WALLED, 30), WALLED, GAS]
	] as const)(
		'by %s: a friend in the same world sees the same roll and the same fallen bike',
		(_, from, rules, input) => {
			const { stances, alone } = watched(from(), rules, 150, input);
			expect(stances.filter((s) => s === 'thrown').length).toBeGreaterThan(8);
			expect(stances.filter((s) => s === 'roll').length).toBeGreaterThan(20);
			expect(stances.at(-1), 'up again').toBeUndefined();
			const bike = bikeOf(alone, rules)!;
			expect(drive.lies(bike.tilt), 'the bike on its side').toBe(true);
			expect(bike).not.toHaveProperty('vx');
		}
	);

	it('is seen by the first in the world too, when whoever joined second rides into a wall', () => {
		let world = joinWorld(createWorld(friend(WALLED), SOLO), 'ben', ridingAt(WALLED, 30));
		const roster = [{ id: 1, player: 'ben' }];
		const stances: (string | undefined)[] = [];
		for (let t = 0; t < 150; t++) {
			world = stepWorld(world, { [SOLO]: STILL, ben: GAS }, WALLED).world;
			world = plain(world) as typeof world;
			const seen = viewOf(world, SOLO, WALLED);
			stances.push(othersIn(seen, roster, t, WALLED)[0]!.pose.stance);
		}
		expect(stances.filter((s) => s === 'thrown').length).toBeGreaterThan(8);
		expect(stances.filter((s) => s === 'roll').length).toBeGreaterThan(20);
		expect(seatOf(world, 'ben').drive ?? null).toBeNull();
		const id = WALLED.drive!.standing![0]!.id;
		const lying = viewOf(world, SOLO, WALLED).cars!.find((c) => c.id === id)!;
		expect(drive.lies(lying.tilt)).toBe(true);
	});

	it('is staged for a capture by ?shotbunch=claw: riding along, and clawed off it at once', () => {
		const stage = pickShotBunch('?shotbunch=claw');
		expect(stage).toEqual({ kind: 'bunch', count: 1, claw: true });
		const from = { from: 'deck', speed: 0, stages: [stage] } as RunStart;
		expect(isRunStart(from)).toBe(true);
		expect(isRunStart({ ...from, stages: [{ ...stage!, claw: 'x' }] } as never)).toBe(false);
		let run = startRun(ON, from);
		let thrown = -1;
		for (let t = 0; t < 30; t++) {
			const step = stepRun(run, STILL, ON);
			if (step.drive?.thrown) thrown = t;
			run = step.run;
		}
		expect(thrown).toBeGreaterThan(2);
		expect(run.foot!.tumble).toBeDefined();
	});

	it('takes every press off the input record while they roll, and keeps none of them for after', () => {
		const pending = createLatch();
		let home = clawing(ridingAt(ON, 14), ON);
		let away = home;
		let rolled = 0;
		for (let t = 0; t < 150; t++) {
			const device: RunInput = t > 2 && home.foot!.tumble ? { ...use, shoot: () => true } : STILL;
			const record = plain(sampleInput(device, t, { stick: true, skip: false })) as ReturnType<
				typeof sampleInput
			>;
			latch(pending, record);
			const step = stepRun(away, replayInput(pending, record), ON);
			away = step.run;
			home = stepRun(home, device, ON).run;
			expect(away.foot, `tick ${t}`).toEqual(home.foot);
			expect(step.blaster?.shot, `tick ${t}: no shot`).toBeUndefined();
			expect(away.drive ?? null, `tick ${t}: not back on it`).toBeNull();
			if (home.foot!.tumble) rolled++;
		}
		expect(rolled).toBeGreaterThan(20);
	});
});
