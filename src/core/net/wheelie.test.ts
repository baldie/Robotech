// The Cyclone's wheelie (#3235) in a run's rules and its steps: what core/net
// wires up. How the wheel lifts is core/drive/wheelie's tests.
import { describe, expect, it } from 'vitest';
import { citySim } from '../city/simCity';
import {
	BOOT_DROP,
	BRAKE_SLIDE,
	ARM_BLADE,
	DRIVE,
	SKID,
	THROWN,
	WHEELIE,
	pickWheelie,
	standsArmoured
} from '../drive';
import { EXPERIMENTS } from '../experiments';
import { goingOver, lies } from '../drive/wipeout';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/hands.checks';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { buildCityRules } from './cityRules';
import { cityRulesData } from './index';
import { startRun } from './start';

const BASE = '?biome=earth&cityseed=5';
const { graze } = cityRulesData(BASE, { seed: 5, lowPower: false, arrival: false });
const sim = citySim(BASE, 5, { lowPower: false, graze });
const rulesFor = (more = '') =>
	buildCityRules(cityRulesData(BASE + more, { seed: 5, lowPower: false, arrival: false }), code, {
		sim
	});
const play = (run: Run, ticks: number, input: RunInput, rules: RunRules) => {
	for (let t = 0; t < ticks; t++) run = stepRun(run, input, rules).run;
	return run;
};
/** Riding down the main street at `speed`. */
function riding(rules: RunRules, speed: number): Run {
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const left = run.cars![0]!;
	const beside = placePilot(run, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0);
	const on = play(beside, 1, use, rules);
	const heading = Math.PI / 2;
	return {
		...on,
		drive: { ...on.drive!, x: -120, z: 0, heading, vx: speed, vz: 0 },
		foot: { ...on.foot!, yaw: heading, facing: heading, pitch: 0 },
		tank: { level: 10, max: 10 },
		scouts: []
	};
}
const stick = (forward: number, more: Partial<RunInput> = {}) =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, forward, gas: true }), ...more });
const PULL = stick(-1);
const GAS = stick(0);
const STILL = hands();
const CHANGE = stick(0, { transform: () => true });
/** ...with the button held and the stick pulled back for three quarters of a second. */
const pulled = (rules: RunRules, speed: number) => play(riding(rules, speed), 45, PULL, rules);
function steps(run: Run, inputs: readonly (readonly [number, RunInput])[], rules: RunRules) {
	const out: RunStep[] = [];
	for (const [ticks, input] of inputs)
		for (let t = 0; t < ticks; t++) {
			const step = stepRun(run, input, rules);
			out.push(step);
			run = step.run;
		}
	return out;
}

describe('the Cyclone’s wheelie in a run (#3235)', () => {
	it('is on by default on Earth, off with ?wheelie=off, and off the Experimental menu', () => {
		expect(['?wheelie=on', '', '?wheelie=off'].map(pickWheelie)).toEqual([true, true, false]);
		expect(rulesFor().drive!.tuning).toEqual({
			...DRIVE,
			wheelie: WHEELIE,
			skid: SKID,
			bootDrop: BOOT_DROP,
			slide: BRAKE_SLIDE,
			thrown: THROWN,
			blade: ARM_BLADE
		});
		expect(rulesFor('&wheelie=off').drive!.tuning).not.toHaveProperty('wheelie');
		expect(EXPERIMENTS.find((e) => e.param === 'wheelie')).toBeUndefined();
	});

	it('lifts the wheel by the hands on the input record, and is plain data', () => {
		const { drive } = pulled(rulesFor(), 25);
		expect(drive!.wheelie ?? 0).toBeGreaterThan(WHEELIE.front.low);
		expect(drive!.vx).toBeGreaterThan(25);
		expect(JSON.parse(JSON.stringify(drive))).toEqual(drive);
		const off = pulled(rulesFor('&wheelie=off'), 25).drive!;
		expect(off).not.toHaveProperty('wheelie');
		expect(off.vx).toBeLessThan(15);
	});
});

const ON = rulesFor();
const speedOf = (r: Run) => Math.hypot(r.drive!.vx, r.drive!.vz);

describe('Transform with the front wheel up (#3378)', () => {
	it('throws it higher than a jump, and it comes down on its feet', () => {
		const up = pulled(ON, 25);
		const seen = steps(
			up,
			[
				[1, CHANGE],
				[240, STILL]
			],
			ON
		);
		expect(seen[0]!.armour).toMatchObject({ change: 'up', jumped: true });
		expect(seen[0]!.run.drive!.air).toBe(true);
		const top = Math.max(...seen.map((s) => s.run.drive!.y));
		expect(top).toBeGreaterThan(15.5);
		expect(top).toBeLessThan(22);
		expect(speedOf(seen[0]!.run)).toBeLessThanOrEqual(WHEELIE.launch.keeps + 1e-6);
		// Stood before it is down, with no second push on the way.
		const stood = seen.findIndex((s) => standsArmoured(s.run.drive));
		const landed = seen.findIndex((s) => s.armour?.landed);
		expect(stood).toBeGreaterThan(0);
		expect(landed).toBeGreaterThan(stood);
		expect(seen.filter((s) => s.armour?.jumped)).toHaveLength(1);
		const end = seen.at(-1)!.run;
		expect(standsArmoured(end.drive)).toBe(true);
		expect(end.foot!.grounded).toBe(true);
		expect(end.death.mia).toBeNull();
		expect(end.drive).not.toHaveProperty('wheelie');
	});

	it('with both wheels down, a run dry tank or the toggle off, it changes on the ground as ever', () => {
		const level = riding(ON, 25);
		const off = rulesFor('&wheelie=off');
		const [on, plain] = [ON, off].map((r) =>
			steps(
				level,
				[
					[1, CHANGE],
					[150, STILL]
				],
				r
			)
		);
		expect(on!.map((s) => s.run.drive!.y)).toEqual(plain!.map((s) => s.run.drive!.y));
		expect(on!.some((s) => s.armour?.jumped)).toBe(false);
		expect(standsArmoured(on!.at(-1)!.run.drive)).toBe(true);
		expect(on!.map((s) => s.run.drive!.x)).toEqual(plain!.map((s) => s.run.drive!.x));
		const dry = { ...pulled(ON, 25), tank: { level: 0, max: 10 } };
		const spent = steps(
			dry,
			[
				[2, STILL],
				[1, CHANGE],
				[30, STILL]
			],
			ON
		);
		expect(Math.max(...spent.map((s) => s.run.drive?.y ?? 0))).toBeLessThan(1);
		// The same press that throws it with the wheel up.
		expect(steps(pulled(ON, 25), [[1, CHANGE]], ON)[0]!.armour?.jumped).toBe(true);
	});
});

/** Held back till it goes over, then hands off. */
const wiped = () => {
	const seen = steps(riding(ON, 25), [[180, PULL]], ON);
	const at = seen.findIndex((s) => s.drive?.thrown);
	expect(at, 'thrown off').toBeGreaterThan(60);
	return { seen, at };
};

describe('pulled over backward (#3378)', () => {
	it('throws its rider off, alive, and the Cyclone goes over on its side, whole', () => {
		const { seen, at } = wiped();
		const { run, drive } = seen[at]!;
		expect(drive).toMatchObject({ out: true, bike: true });
		expect(drive!.step!.bump).toBeGreaterThan(9);
		expect(run.drive).toBeNull();
		expect(run.foot!.grounded).toBe(false);
		const id = seen[at - 1]!.run.drive!.id;
		const bike = (r: Run) => r.cars!.find((c) => c.id === id)!;
		expect(goingOver(bike(run).tilt)).toBe(true);
		const after = steps(run, [[180, STILL]], ON).at(-1)!.run;
		expect(after.death.mia).toBeNull();
		expect(after.foot!.grounded).toBe(true);
		const down = bike(after);
		expect(lies(down.tilt)).toBe(true);
		expect(goingOver(down.tilt)).toBe(false);
		expect(down).not.toHaveProperty('vx');
		expect(down).toMatchObject({ health: 3, dead: false });
		expect(Math.hypot(down.x - after.foot!.position.x, down.z)).toBeLessThan(15);
	});

	it('and the next Use gets them back on it, and it stands up', () => {
		const { seen, at } = wiped();
		const rest = steps(seen[at]!.run, [[180, STILL]], ON).at(-1)!.run;
		const c = rest.cars!.find((m) => lies(m.tilt))!;
		const beside = placePilot(rest, ON, { x: c.x, y: c.y, z: c.z - 0.9 }, 0);
		const on = steps(
			beside,
			[
				[1, use],
				[60, STILL]
			],
			ON
		).at(-1)!.run;
		expect(on.drive!.id).toBe(c.id);
		expect(Math.abs(on.drive!.tilt!.roll)).toBeLessThan(0.01);
	});
});

describe('in a shared world (#3378)', () => {
	const friend = () => startRun(ON, { from: 'deck', speed: 0, stages: [] });
	/** `script` played alone, and beside a friend with the world gone over the wire every tick. */
	function both(run: Run, ticks: number, script: (t: number) => RunInput) {
		let alone = run;
		let world = joinWorld(createWorld(run, SOLO), 'ben', friend());
		for (let t = 0; t < ticks; t++) {
			alone = stepRun(alone, script(t), ON).run;
			world = stepWorld(world, { [SOLO]: script(t), ben: STILL }, ON).world;
			world = JSON.parse(JSON.stringify(world)) as typeof world;
			const mine = seatOf(world, SOLO);
			const plain = (r: Run) => JSON.parse(JSON.stringify([r.drive ?? null, r.foot])) as unknown;
			expect(plain(mine), `tick ${t}`).toEqual(plain(alone));
		}
		return { alone, shared: seatOf(world, SOLO) };
	}

	it('balances and is thrown up the very same as alone', () => {
		let top = 0;
		const { shared } = both(riding(ON, 25), 260, (t) =>
			t < 45 ? PULL : t < 70 ? GAS : t === 70 ? CHANGE : STILL
		);
		expect(standsArmoured(shared.drive)).toBe(true);
		for (const s of steps(
			pulled(ON, 25),
			[
				[1, CHANGE],
				[90, STILL]
			],
			ON
		))
			top = Math.max(top, s.run.drive!.y);
		expect(top).toBeGreaterThan(15.5);
	});

	it('goes over the very same as alone, and lies where it fell for everybody', () => {
		const { alone, shared } = both(riding(ON, 25), 300, (t) => (t < 100 ? PULL : STILL));
		const [a, b] = [alone, shared].map((r) => r.cars?.find((c) => lies(c.tilt)));
		expect(b).toBeDefined();
		expect(b!.x).toBeCloseTo(a!.x, 6);
		expect(b!.tilt).toEqual(a!.tilt);
	});
});
