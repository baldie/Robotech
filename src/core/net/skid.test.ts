// Skidding into armour (#3372) in a run's rules and its steps: what core/net wires up.
import { describe, expect, it } from 'vitest';
import {
	BOOT_DROP,
	BRAKE_SLIDE,
	CYCLONE_FLAT_OUT,
	ARM_BLADE,
	DRIVE,
	SKID,
	THROWN,
	WHEELIE,
	pickSkid,
	standsArmoured
} from '../drive';
import { EXPERIMENTS } from '../experiments';
import {
	CHANGE,
	checkSkid,
	checkTown,
	riding,
	rulesOf,
	speedOf,
	steps,
	STILL
} from '../earth/armourSkid.checks';
import { scoutAt } from '../earth/scout';
import { townOf } from '../earth/scout.checks';
import * as onFoot from '../onfoot';
import { hands } from '../players/hands.checks';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { stepRun, type Run, type RunInput } from '../run';
import { startRun } from './start';

// The main street open from end to end: no barricade (#3270).
const ON = rulesOf(5, '&saddlegun=off');
const OFF = rulesOf(5, '&skid=off&saddlegun=off');
const EAST = Math.PI / 2;
/** Down the main street. */
const street = (speed: number, rules = ON) => riding(rules, -120, 0, EAST, speed);
const stick = (forward: number, right = 0, more = {}, input: Partial<RunInput> = {}) =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, forward, right, ...more }), ...input });
/** Ticks of the change. */
const UP = 45;
/** Just stood up out of it, and skidding. */
const skidding = (speed: number) => {
	const run = steps(
		street(speed),
		[
			[1, CHANGE],
			[UP + 1, STILL]
		],
		ON
	).at(-1)!.run;
	expect(run.drive!.armour).toHaveProperty('skid');
	expect(standsArmoured(run.drive)).toBe(true);
	return run;
};

describe('Transform at speed (#3372)', () => {
	it('is on by default on Earth, off with ?skid=off, and off the Experimental menu', () => {
		expect(['?skid=on', '', '?skid=off'].map(pickSkid)).toEqual([true, true, false]);
		expect(ON.drive!.tuning).toEqual({
			...DRIVE,
			wheelie: WHEELIE,
			skid: SKID,
			bootDrop: BOOT_DROP,
			slide: BRAKE_SLIDE,
			thrown: THROWN,
			blade: ARM_BLADE
		});
		expect(OFF.drive!.tuning).not.toHaveProperty('skid');
		expect(EXPERIMENTS.find((e) => e.param === 'skid')).toBeUndefined();
	});

	it('has it on its feet in the change’s own time, still going, where today it brakes first', () => {
		const script = [
			[1, CHANGE],
			[UP, STILL]
		] as const;
		for (const speed of [15, 34, CYCLONE_FLAT_OUT]) {
			const seen = steps(street(speed), script, ON);
			expect(seen[0]!.armour, `${speed}`).toMatchObject({ change: 'up' });
			expect(seen[0]!.armour!.moves).toBeCloseTo(750, 0);
			expect(standsArmoured(seen.at(-1)!.run.drive), `${speed}`).toBe(true);
			expect(speedOf(seen.at(-1)!.run)).toBeGreaterThan(speed - 5);
		}
		const today = steps(street(CYCLONE_FLAT_OUT, OFF), script, OFF).at(-1)!.run;
		expect(today.drive!.armour!.k).toBe(0);
	});

	it('skids to a stop over a few metres on its boots, taking no steps, its gun firing', () => {
		const from = skidding(CYCLONE_FLAT_OUT);
		const seen = steps(from, [[90, hands({ fire: () => true })]], ON);
		expect(seen.slice(0, 3).some((s) => s.armour?.shot)).toBe(true);
		const over = seen.findIndex((s) => !s.run.drive!.armour!.skid);
		expect(over).toBeGreaterThan(30);
		expect(over).toBeLessThan(70);
		for (const s of seen.slice(0, over)) {
			expect(s.drive!.step).toMatchObject({ skid: true, scrape: { nx: 0, nz: 0 } });
			expect(s.armour?.footfall).toBeUndefined();
		}
		expect(seen.at(-1)!.drive).toBeUndefined();
		const end = seen.at(-1)!.run;
		expect(speedOf(end)).toBeLessThan(0.1);
		expect(end.drive!.x - from.drive!.x).toBeGreaterThan(15);
		expect(end.drive!.x - from.drive!.x).toBeLessThan(30);
		expect(JSON.parse(JSON.stringify(from.drive))).toEqual(from.drive);
	});

	it('leaves the change from a crawl as it is today', () => {
		const slow = (rules: typeof ON) =>
			steps(
				street(7, rules),
				[
					[1, CHANGE],
					[120, stick(1)]
				],
				rules
			).map((s) => s.run.drive);
		expect(slow(ON)).toEqual(slow(OFF));
		expect(skidding(15).drive!.vx).toBeGreaterThan(SKID.until);
	});

	it('steers a little, both ways', () => {
		const aside = (right: number) => {
			const from = skidding(34);
			return steps(from, [[90, stick(0, right)]], ON).at(-1)!.run.drive!.z - from.drive!.z;
		};
		// Along +x, its right is -z.
		expect(aside(1)).toBeLessThan(-0.8);
		expect(aside(-1)).toBeGreaterThan(0.8);
		expect(Math.abs(aside(0))).toBeLessThan(0.1);
	});

	it('runs out of it with the stick ahead, never dropping under its sprint', () => {
		const seen = steps(skidding(34), [[120, stick(1, 0, { sprint: true })]], ON);
		expect(Math.min(...seen.map((s) => speedOf(s.run)))).toBeGreaterThan(14);
		// Into its glide (#3393), not onto its feet.
		expect(seen.at(-1)!.run.drive!.armour!.hover).toBe(true);
		expect(seen.at(-1)!.run.drive!.armour).not.toHaveProperty('skid');
	});

	it('keeps a jump pressed in it until it is slow enough for one', () => {
		const seen = steps(
			skidding(CYCLONE_FLAT_OUT),
			[
				[1, stick(0, 0, { jump: true })],
				[90, STILL]
			],
			ON
		);
		const jumps = seen.flatMap((s, t) => (s.armour?.jumped ? [t] : []));
		expect(jumps).toHaveLength(1);
		expect(jumps[0]).toBeGreaterThan(20);
		expect(speedOf(seen[jumps[0]!]!.run)).toBeLessThanOrEqual(16.5);
	});

	it('folds back into a motorcycle that rolls on', () => {
		const seen = steps(
			skidding(CYCLONE_FLAT_OUT),
			[
				[1, CHANGE],
				[60, STILL]
			],
			ON
		);
		expect(seen[0]!.armour).toMatchObject({ change: 'down' });
		expect(seen[0]!.run.drive!.armour).not.toHaveProperty('skid');
		expect(seen.at(-1)!.run.drive!.armour!.k).toBe(0);
	});
});

describe('running into something (#3372)', () => {
	it('stops against a house, half changed or skidding, in nothing', () => {
		let bumps = 0;
		for (const x of [-90, -60, -30, 0, 30])
			for (const heading of [0, Math.PI, 0.6]) {
				const run = riding(ON, x, 0, heading, 34);
				const seen = checkSkid(run, ON, `from ${x} at ${heading}`);
				if (seen.some((s) => (s.drive?.step?.bump ?? 0) > 5)) bumps++;
			}
		expect(bumps).toBeGreaterThan(3);
	});

	it('stops against a car, wherever in the change it meets it', () => {
		const car = ON.drive!.cars.find((c) => c.seized)!;
		for (const gap of [5, 15, 24, 28, 30]) {
			const run = street(34);
			const left = {
				...{ id: car.id, x: -120 + gap, y: 0, z: 0, heading: 0 },
				...{ health: 3, dead: false }
			};
			const cars = [...(run.cars ?? []).filter((c) => c.id !== car.id), left];
			const seen = checkSkid({ ...run, cars }, ON, `a car ${gap} m off`);
			expect(
				seen.some((s) => (s.drive?.step?.bump ?? 0) > SKID.bump),
				`${gap}`
			).toBe(true);
		}
	});

	it('stops at an Invid, and neither is hurt by it', () => {
		const from = skidding(34);
		const at = { x: from.drive!.x + 5, z: 0 };
		const invid = { ...scoutAt(townOf(5).world, at, EAST), id: 1 };
		const run = { ...from, scouts: [invid] };
		const seen = steps(run, [[12, STILL]], ON);
		expect(seen.some((s) => (s.drive?.step?.bump ?? 0) > SKID.bump)).toBe(true);
		const end = seen.at(-1)!.run;
		expect(end.drive!.x).toBeLessThan(at.x);
		expect(end.drive!.health).toBe(from.drive!.health);
		expect(end.scouts![0]!.health).toBe(invid.health);
	});

	it('breaks a bin or a crate in its way, and skids on', () => {
		const [box, prop] = [...ON.drive!.props!].find(([b]) => b.half.y > 0.3)!;
		const from = skidding(34);
		const at = { x: box.center.x - 3, z: box.center.z };
		const run: Run = {
			...from,
			drive: { ...from.drive!, ...at, y: 0 },
			foot: { ...from.foot!, position: { ...at, y: 0 } }
		};
		const seen = steps(run, [[20, STILL]], ON);
		const hit = seen.findIndex((s) => s.drive?.step?.smashed?.some((b) => b.id === prop.id));
		expect(hit).toBeGreaterThanOrEqual(0);
		expect(seen[hit]!.run.smashed).toContain(prop.id);
		expect(speedOf(seen[hit]!.run)).toBeGreaterThan(15);
	});

	it('ends well wherever in the town it is done', () => {
		expect(checkTown(5, 12)).toBeGreaterThan(1);
	});
});

describe('with what else the Cyclone does (#3372)', () => {
	const BOTH = ON;
	it('is thrown up by its wheelie as ever, and skids with the wheel down', () => {
		const level = street(30, BOTH);
		const up = { ...level, drive: { ...level.drive!, wheelie: 0.6 } };
		const flung = stepRun(up, CHANGE, BOTH);
		expect(flung.armour).toMatchObject({ change: 'up', jumped: true });
		expect(flung.run.drive!.vy).toBeGreaterThan(WHEELIE.launch.up - 1);
		expect(flung.run.drive!.armour).not.toHaveProperty('skid');
		const down = stepRun(level, CHANGE, BOTH);
		expect(down.armour?.jumped).toBeUndefined();
		expect(down.run.drive!.armour).toHaveProperty('skid');
	});

	it('run dry on the way, it is a motorcycle again', () => {
		const from = { ...skidding(34), tank: { level: 0, max: 10 } };
		const end = steps(from, [[80, STILL]], ON).at(-1)!.run;
		expect(end.death.mia).toBeNull();
		expect(end.drive?.armour?.k ?? 0).toBe(0);
	});

	it('goes the very same in a shared world', () => {
		const friend = startRun(ON, { from: 'deck', speed: 0, stages: [] });
		let alone = street(CYCLONE_FLAT_OUT);
		let world = joinWorld(createWorld(alone, SOLO), 'ben', friend);
		let skids = 0;
		for (let t = 0; t < 130; t++) {
			const input = t === 0 ? CHANGE : stick(0, 0.5);
			alone = stepRun(alone, input, ON).run;
			world = stepWorld(world, { [SOLO]: input, ben: STILL }, ON).world;
			world = JSON.parse(JSON.stringify(world)) as typeof world;
			const plain = (r: Run) => JSON.parse(JSON.stringify([r.drive ?? null, r.foot])) as unknown;
			expect(plain(seatOf(world, SOLO)), `tick ${t}`).toEqual(plain(alone));
			if (alone.drive!.armour?.skid) skids++;
		}
		expect(skids).toBeGreaterThan(UP + 20);
		expect(standsArmoured(alone.drive)).toBe(true);
	});
});
