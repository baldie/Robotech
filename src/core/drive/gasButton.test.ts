// The Accelerate button (#3294, David): what the pilot drives goes on a held
// button, Guardian's thruster button, and pushing up drives nothing.
import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import type { Placement } from '../city/dressing';
import { pickGasButton } from '../city/pick';
import { footStick } from '../input/foot';
import { STEP_MS } from '../loop';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import type { FootIntent } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { code, deathless, hands, start, use } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput } from '../run';
import { citySim } from '../city/simCity';
import { ARMOUR, inArmour, standsArmoured } from './armour';
import {
	boardCar,
	boosted,
	DRIVE,
	drivableCars,
	forwardSpeed,
	STILL,
	stepDrive,
	takesGas,
	type Drive,
	type DriveEvent
} from './drive';
import { GAS } from './gasButton.checks';

const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 4000, y: 1, z: 4000 });
const open = { near: () => [street] };
const place = (item: Placement['item']): Placement => ({
	item,
	x: 0,
	y: 0,
	z: 0,
	yaw: 0,
	scale: 1,
	prop: 0
});
const parked = drivableCars([
	place('rivercars/hatch'),
	place('rivercars/sedan'),
	place('rivercars/van')
]);
/** Every car, the roof car and the Cyclone. */
const VEHICLES = {
	hatch: parked[0]!,
	sedan: parked[1]!,
	van: parked[2]!,
	'roof car': { ...parked[1]!, topScale: 1.25 },
	Cyclone: { ...parked[0]!, cls: 'cyclone' as const, hw: 0.25, hd: 1.2, h: 1.2 }
};
type Car = (typeof VEHICLES)[keyof typeof VEHICLES];

function drive(car: Car, d: Drive, intent: FootIntent, seconds: number) {
	const events: DriveEvent[] = [];
	const speeds: number[] = [];
	for (let t = 0; t < Math.round(seconds * 60); t++) {
		const s = stepDrive(d, car, intent, open, STEP_MS);
		d = s.drive;
		events.push(s.event);
		speeds.push(forwardSpeed(d));
	}
	return { d, events, speeds };
}
const board = (car: Car) => boardCar({ car, runs: true }, []);

describe('the Accelerate button drives (#3294)', () => {
	for (const [name, car] of Object.entries(VEHICLES)) {
		const own = DRIVE.classes[car.cls].top * (car.topScale ?? 1);
		const flatOut = boosted(DRIVE.classes[car.cls], 1).top * (car.topScale ?? 1);

		it(`held, takes the ${name} through its normal top speed to its flat-out speed`, () => {
			const { d, speeds } = drive(car, board(car), GAS, 20);
			expect(forwardSpeed(d)).toBeCloseTo(flatOut, 1);
			// In one pull: always gaining till it is there, its own top no stop on the way.
			const there = speeds.findIndex((v) => v > flatOut - 0.3);
			expect(speeds.findIndex((v) => v > own)).toBeGreaterThan(0);
			for (let i = 1; i < there; i++) expect(speeds[i]!).toBeGreaterThan(speeds[i - 1]!);
		});

		it(`pushing up does nothing to the ${name}, at rest or rolling, and the button does`, () => {
			for (const up of [
				{ ...STILL, forward: 1 },
				{ ...STILL, forward: 1, sprint: true }
			]) {
				expect(forwardSpeed(drive(car, board(car), up, 2).d)).toBe(0);
				const rolling = drive(car, board(car), GAS, 2).d;
				expect(forwardSpeed(rolling)).toBeGreaterThan(5);
				const pushed = drive(car, rolling, up, 1).d;
				expect(pushed).toEqual(drive(car, rolling, STILL, 1).d);
			}
		});
	}

	it('let go, it coasts: slower by its drag, not its brake', () => {
		const car = VEHICLES.hatch;
		const fast = drive(car, board(car), GAS, 3).d;
		const coast = drive(car, fast, STILL, 1).d;
		const lost = forwardSpeed(fast) - forwardSpeed(coast);
		expect(lost).toBeCloseTo(DRIVE.classes.car.drag, 1);
	});

	it('with the brake held too, the brake wins, down to a stop and into reverse', () => {
		const car = VEHICLES.hatch;
		const both = { ...GAS, forward: -1 };
		const fast = drive(car, board(car), GAS, 3).d;
		expect(forwardSpeed(fast)).toBeGreaterThan(20);
		expect(drive(car, fast, both, 1).d).toEqual(drive(car, fast, { ...STILL, forward: -1 }, 1).d);
		expect(forwardSpeed(drive(car, fast, both, 5).d)).toBeCloseTo(-DRIVE.classes.car.reverse, 1);
	});

	it('a thumb steering, a little low, does not brake it off the button', () => {
		const car = VEHICLES.hatch;
		const steering = { ...GAS, forward: -0.25, right: 0.9 };
		const level = { ...GAS, right: 0.9 };
		expect(drive(car, board(car), steering, 2).d).toEqual(drive(car, board(car), level, 2).d);
		expect(forwardSpeed(drive(car, board(car), steering, 2).d)).toBeGreaterThan(10);
		// Off the button the same thumb brakes, as ever.
		const fast = drive(car, board(car), GAS, 3).d;
		const low = { ...STILL, forward: -0.25 };
		expect(forwardSpeed(drive(car, fast, low, 1).d)).toBeLessThan(
			forwardSpeed(drive(car, fast, STILL, 1).d) - 1
		);
	});

	it('is no throttle from the passenger’s seat, dry, dead, seized or in the air', () => {
		const car = VEHICLES.hatch;
		const d = board(car);
		expect(forwardSpeed(drive(car, d, GAS, 1).d)).toBeGreaterThan(5);
		expect(takesGas(d)).toBe(true);
		expect(takesGas(d, { gasButton: false })).toBe(false);
		for (const off of [
			{ seat: 'passenger' as const },
			{ dry: true as const },
			{ dead: true },
			{ seized: true as const }
		]) {
			// The phone shows no button that would do nothing.
			expect(takesGas({ ...d, ...off })).toBe(false);
			const now = drive(car, { ...d, ...off }, GAS, 1).d;
			expect([now.x, now.z, now.gas, now.boost], JSON.stringify(off)).toEqual([0, 0, 0, 0]);
		}
		// Dry, its brake still works, and a low thumb with the button held never finds an engine.
		const rolling = { ...drive(car, d, GAS, 3).d, dry: true as const };
		const low = drive(car, rolling, { ...GAS, forward: -0.25 }, 1).d;
		expect(forwardSpeed(low)).toBeLessThan(forwardSpeed(drive(car, rolling, STILL, 1).d));
		const flying = { ...d, y: 30, vz: 10, air: true as const };
		const flown = drive(car, flying, GAS, 0.5).d;
		expect([flown.vz, flown.gas]).toEqual([10, 0]);
	});

	it('what reads the throttle follows it: the exhaust, the red, the pitch, and one rev pulling away', () => {
		for (const car of [VEHICLES.van, VEHICLES.Cyclone]) {
			const { d, events } = drive(car, board(car), GAS, 0.5);
			expect(d.gas).toBe(1);
			expect(d.boost).toBe(1);
			// Its nose up.
			expect(d.pitch).toBeLessThan(0);
			expect(events.filter((e) => e.rev)).toHaveLength(1);
			// Rolling on, the button pressed again revs it again.
			const coast = drive(car, drive(car, d, GAS, 1).d, STILL, 1).d;
			expect(coast.boost).toBe(0);
			expect(drive(car, coast, GAS, 0.5).events.filter((e) => e.rev)).toHaveLength(1);
		}
	});

	it('`?gasbutton=off` brings the stick back, on every page, and the button drives nothing', () => {
		expect(pickGasButton('')).toBe(true);
		expect(pickGasButton('?gasbutton=off')).toBe(false);
		const rulesOf = (search: string) =>
			buildCityRules(cityRulesData(search, { seed: 5, lowPower: true, arrival: true }), code);
		expect(rulesOf('?cityseed=5').drive!.tuning.gasButton).toBe(true);
		const { tuning } = rulesOf('?cityseed=5&gasbutton=off&carair=off').drive!;
		expect(tuning).toEqual({ ...DRIVE, air: false, gasButton: false });
		const car = VEHICLES.hatch;
		const old = (intent: FootIntent) => {
			let d = board(car);
			for (let i = 0; i < 60; i++) d = stepDrive(d, car, intent, open, STEP_MS, tuning).drive;
			return d;
		};
		expect(forwardSpeed(old(GAS))).toBe(0);
		expect(forwardSpeed(old({ ...STILL, forward: 1 }))).toBeGreaterThan(5);
		expect(old({ ...STILL, forward: 1 }).boost).toBe(0);
		expect(old({ ...STILL, forward: 1, sprint: true }).boost).toBe(1);
	});
});

const foot = (over: Partial<FootIntent>, more: Partial<RunInput> = {}) =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, ...over }), ...more });
const play = (run: Run, ticks: number, input: RunInput, r = deathless) => {
	for (let t = 0; t < ticks; t++) run = stepRun(run, input, r).run;
	return run;
};

describe('a fresh press (#3294), through stepRun', () => {
	const kit = deathless.drive!;
	const car = kit.cars.find((c) => kit.condition(c.id) === 'whole')!;
	/** On foot at the driver's door. */
	const beside = () => {
		const out = (car.hw + 0.6) * kit.code.DRIVER_SIDE;
		const at = {
			x: car.x + Math.cos(car.heading) * out,
			y: car.y,
			z: car.z - Math.sin(car.heading) * out
		};
		return play(start(deathless, { kind: 'pilot', at, yaw: car.heading }), 10, hands());
	};
	/** As the keys and the pad hold it: the sprint and the button are one. */
	const held = { sprint: true, gas: true };

	it('got in with the button still held, the car waits for it to be let go and pressed', () => {
		const inside = play(beside(), 1, foot(held, { exit: () => true }));
		expect(inside.drive).toMatchObject({ id: car.id });
		const waiting = play(inside, 60, foot(held));
		expect(forwardSpeed(waiting.drive!)).toBe(0);
		expect(waiting.drive!.boost).toBe(0);
		// One step let go is enough, and nothing of it is kept.
		const free = play(waiting, 1, hands());
		expect(free.drive!.gasSpent).toBeUndefined();
		expect(forwardSpeed(play(free, 60, foot(held)).drive!)).toBeGreaterThan(5);
		// Pressed again while still held elsewhere means nothing: it is the letting go.
		expect(forwardSpeed(play(waiting, 60, foot({ gas: true })).drive!)).toBe(0);
	});

	it('got in with nothing held, the first press drives', () => {
		const inside = play(beside(), 1, use);
		expect(forwardSpeed(play(inside, 60, foot(held)).drive!)).toBeGreaterThan(5);
	});

	it('a thumb pushed far up, which sprints on foot, drives nothing', () => {
		const inside = play(beside(), 1, use);
		const thumb = footStick(0, -90 * 1.8, 90);
		expect(thumb).toMatchObject({ forward: 1, sprint: true });
		expect(forwardSpeed(play(inside, 60, foot(thumb)).drive!)).toBe(0);
		// With the button down the thumb steers.
		const across = { ...footStick(90 * 1.8, 0, 90), gas: true };
		const turned = play(inside, 60, foot(across)).drive!;
		expect(forwardSpeed(turned)).toBeGreaterThan(5);
		expect(turned.steer).toBeGreaterThan(0.9);
	});
});

describe('the Cyclone’s armour and the button (#3294)', () => {
	const SEARCH = '?biome=earth&cityseed=5&saddlegun=off';
	const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
	const earth = buildCityRules(data, code, {
		sim: citySim(SEARCH, 5, { lowPower: false, graze: data.graze })
	});
	const change = { transform: () => true };
	const CHANGE = Math.ceil(ARMOUR.changeMs / STEP_MS) + 2;
	/** In the saddle on the main street, nothing else about. */
	function riding(speed = 0): Run {
		const run = startRun(earth, { from: 'deck', speed: 0, stages: [] });
		const left = run.cars![0]!;
		const beside = placePilot(run, earth, { x: left.x, y: 0, z: left.z - 0.9 }, 0);
		const on = play(beside, 1, use, earth);
		const heading = Math.PI / 2;
		return {
			...on,
			drive: { ...on.drive!, x: -120, z: 0, heading, vx: speed, vz: 0 },
			foot: { ...on.foot!, yaw: heading, facing: heading, pitch: 0 },
			tank: { level: 10, max: 10 },
			scouts: []
		};
	}
	const armoured = () => {
		const up = play(play(riding(), 1, hands(change), earth), CHANGE, hands(), earth);
		expect(standsArmoured(up.drive)).toBe(true);
		expect(takesGas(up.drive)).toBe(false);
		return up;
	};
	const held = { forward: 1, sprint: true, gas: true };

	it('folded back to wheels with the button held, it waits for a fresh press', () => {
		const folding = play(armoured(), 1, foot(held, change), earth);
		const down = play(folding, CHANGE + 60, foot(held), earth);
		expect(inArmour(down.drive)).toBe(false);
		expect(down.drive!.boost).toBe(0);
		const free = play(down, 1, foot({ forward: 1 }), earth);
		expect(free.drive!.gasSpent).toBeUndefined();
		const from = forwardSpeed(free.drive!);
		expect(forwardSpeed(play(free, 60, foot(held), earth).drive!)).toBeGreaterThan(from + 8);
	});

	it('pressed anew once it is more bike than not, it pulls away early, as before', () => {
		const folding = play(armoured(), 1, hands(change), earth);
		const half = play(folding, Math.ceil(CHANGE * 0.55), hands(), earth);
		expect(inArmour(half.drive)).toBe(true);
		expect(takesGas(half.drive)).toBe(true);
		const early = play(half, 15, foot({ gas: true }), earth);
		expect(inArmour(early.drive)).toBe(true);
		expect(forwardSpeed(early.drive!)).toBeGreaterThan(1);
	});

	it('standing up, it still brakes, forward or back, the button held or not', () => {
		for (const speed of [25, -5])
			for (const input of [foot({ gas: true }), hands()]) {
				const run = play(play(riding(speed), 1, hands(change), earth), 180, input, earth);
				expect(standsArmoured(run.drive), `${speed} m/s`).toBe(true);
				expect(run.drive!.gasSpent ?? false, `${speed} m/s`).toBe(!!input.foot!()!.gas);
			}
	});

	it('in armour the button is the sprint, as on foot, and drives nothing by itself', () => {
		const run = armoured();
		const walked = play(run, 60, foot({ forward: 1 }), earth);
		const ran = play(run, 60, foot({ forward: 1, sprint: true, gas: true }), earth);
		expect(ran.drive!.x - run.drive!.x).toBeGreaterThan(walked.drive!.x - run.drive!.x + 1);
		const stood = play(run, 60, foot({ gas: true }), earth);
		expect(stood.drive!.x).toBeCloseTo(run.drive!.x, 1);
		expect(stood.drive!.gasSpent).toBe(true);
	});
});
