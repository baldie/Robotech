// A burning car still steers and brakes (#4575, David): once a car's engine
// dies under the driver, only the engine is gone. Steering and braking still
// work (no gas, no reverse), so the driver can stop it in about the same
// distance as with the engine running, steer round obstacles, get out, and run
// clear of the blast with several seconds to spare. `?deadbrake=off` (sim)
// brings back the old straight coast.
import { describe, expect, it } from 'vitest';
import type { Placement } from '../city/dressing';
import { pickDeadBrake } from '../city/pick';
import { citySim } from '../city/simCity';
import { box, type Box } from '../collision/proxy';
import { DEATH } from '../death/death';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { STEP_MS } from '../loop';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { drawnCars } from '../net/mp/cars';
import { createHarness } from '../net/mp/harness';
import { coopRules, worldData } from '../net/mp/hostedWorld';
import { line, record } from '../net/mp/script.checks';
import { seatPose, type SeatSource } from '../net/mp/seat';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import type { FootSurroundings } from '../onfoot/exit';
import type { FootIntent, Pilot } from '../onfoot/pilot';
import { stepRun, type Run, type RunInput } from '../run';
import {
	boardCar,
	boosted,
	DRIVE,
	drivableCars,
	forwardSpeed,
	rideNow,
	slowEnoughToLeave,
	STILL,
	stepDrive,
	type Drive,
	type DriveTuning,
	type MovedCar,
	type ParkedCar
} from './drive';
import { CAR_FUSE } from './fuse';
import { GAS } from './gasButton.checks';

const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 4000, y: 1, z: 4000 });
const open: FootSurroundings = { near: () => [street] };
const place = (item: Placement['item'], x = 0, z = 0): Placement => ({
	item,
	x,
	y: 0,
	z,
	yaw: 0,
	scale: 1,
	prop: 0
});
const stock = drivableCars([place('rivercars/hatch'), place('rivercars/van')]);
const [hatch, van] = [stock[0]!, stock[1]!];

/** `car` rolling flat out (+z) at its boosted top speed, alive or dead. */
function flatOut(car: ParkedCar, dead: boolean, seat: 'driver' | 'passenger' = 'driver'): Drive {
	const top = boosted(DRIVE.classes[car.cls], 1).top;
	return { ...boardCar({ car, runs: true, seat }, []), vz: top, dead };
}

/** Steps `d` under `intent` until it stops (`vf <= 0.05`) or `limit` steps pass. */
function stopDistance(
	car: ParkedCar,
	start: Drive,
	intent: FootIntent,
	t: DriveTuning = DRIVE,
	limit = 900
) {
	let d = start;
	let steps = 0;
	let maxBrake = 0;
	for (; steps < limit; steps++) {
		const s = stepDrive(d, car, intent, open, STEP_MS, t);
		d = s.drive;
		maxBrake = Math.max(maxBrake, s.event.brake ?? 0);
		if (forwardSpeed(d) <= 0.05) break;
	}
	return { d, dist: d.z - start.z, steps, maxBrake };
}

const BRAKE: FootIntent = { ...STILL, forward: -1 };
const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };

let cached: ReturnType<typeof makeCity> | null = null;
function makeCity() {
	const data = cityRulesData('?cityseed=5', { seed: 5, lowPower: true, arrival: true });
	const sim = citySim('?cityseed=5', 5, { lowPower: true, graze: data.graze });
	const rulesOf = (search: string) =>
		buildCityRules(cityRulesData(search, { seed: 5, lowPower: true, arrival: true }), code, {
			sim
		});
	return { sim, rules: rulesOf('?cityseed=5'), rulesOf };
}
const city = () => (cached ??= makeCity());

describe('a dead car keeps its steering and brake (#4575)', () => {
	it('a small car and a van that die flat out brake to a stop in about the distance they need with the engine running', () => {
		for (const car of [hatch, van]) {
			const alive = stopDistance(car, flatOut(car, false), BRAKE);
			const dead = stopDistance(car, flatOut(car, true), BRAKE);
			// Stops in about the same distance as with the engine running, far shorter than coasting.
			expect(Math.abs(dead.dist - alive.dist), car.cls).toBeLessThan(1);
			const coast = stopDistance(car, flatOut(car, true), STILL);
			expect(dead.dist, car.cls).toBeLessThan(coast.dist * 0.35);
			// Hard braking from speed still signals tyre squeal.
			expect(dead.maxBrake, car.cls).toBeGreaterThan(9);
			// Holding brake past rest never reverses, and never pulls gas.
			let held = dead.d;
			for (let i = 0; i < 90; i++) {
				const s = stepDrive(held, car, BRAKE, open, STEP_MS);
				held = s.drive;
				expect(forwardSpeed(held), `${car.cls} no reverse`).toBeGreaterThanOrEqual(0);
				expect(held.gas, `${car.cls} no gas`).toBe(0);
			}
			// Gas (Accelerate button or old stick-up) never moves it, at speed or at rest.
			const atRest = { ...boardCar({ car, runs: true }, []), dead: true };
			for (const [intent, tuning] of [
				[GAS, DRIVE],
				[
					{ ...STILL, forward: 1 },
					{ ...DRIVE, gasButton: false }
				]
			] as const) {
				let r = atRest;
				for (let i = 0; i < 60; i++) {
					const s = stepDrive(r, car, intent, open, STEP_MS, tuning);
					r = s.drive;
					expect(s.event.rev).toBeUndefined();
				}
				expect(forwardSpeed(r), `${car.cls} no gas from rest`).toBe(0);
				expect(r.z, `${car.cls} stays put`).toBe(0);
			}
			// Rolling backward when it died, braking slows it to 0 and never accelerates in reverse.
			let rev = { ...atRest, vz: -5 };
			for (let i = 0; i < 60; i++) rev = stepDrive(rev, car, BRAKE, open, STEP_MS).drive;
			expect(forwardSpeed(rev), `${car.cls} brakes from reverse`).toBe(0);
			// From the passenger seat, nobody is at the wheel: braking does nothing.
			const pass = stopDistance(car, flatOut(car, true, 'passenger'), BRAKE);
			expect(pass.dist, `${car.cls} passenger`).toBeCloseTo(coast.dist, 2);
		}
	});

	it('a light brake on a stick never slows a dead car less than letting go', () => {
		for (const car of [hatch, van]) {
			for (const way of [1, -1]) {
				const start = flatOut(car, true);
				const rolling = { ...start, vz: start.vz * way };
				/** Steps until it is slow enough to get out. */
				const toLeave = (forward: number) => {
					let d: Drive = rolling;
					let steps = 0;
					while (!slowEnoughToLeave(d) && steps < 1200) {
						d = stepDrive(d, car, { ...STILL, forward }, open, STEP_MS).drive;
						steps++;
					}
					return steps;
				};
				const handsOff = toLeave(0);
				let last = handsOff;
				for (const pull of [0.06, 0.1, 0.2, 0.3, 0.5, 1]) {
					const steps = toLeave(-pull);
					expect(steps, `${car.cls} way ${way} pull ${pull}`).toBeLessThanOrEqual(last);
					last = steps;
				}
				// A full pull is still the full brake.
				expect(last, `${car.cls} way ${way} full`).toBeLessThan(handsOff / 2);
			}
		}
	});

	it('a small car and a van that die flat out can be steered round an obstacle', () => {
		const barrier: Box = box({ x: 0, y: 1, z: 24 }, { x: 2, y: 2, z: 2 });
		const blocked: FootSurroundings = { near: () => [street, barrier] };
		for (const car of [hatch, van]) {
			// Hands off: it rolls straight into the barrier.
			let straight = flatOut(car, true);
			let hitStraight = false;
			for (let i = 0; i < 120; i++) {
				const s = stepDrive(straight, car, STILL, blocked, STEP_MS);
				straight = s.drive;
				if (s.event.bump) hitStraight = true;
			}
			expect(hitStraight, `${car.cls} hits hands off`).toBe(true);
			// Steering right while rolling (and braking): clears the barrier cleanly.
			let steered = flatOut(car, true);
			let hitSteered = false;
			for (let i = 0; i < 120; i++) {
				const s = stepDrive(
					steered,
					car,
					{ ...STILL, right: 1, forward: i > 30 ? -1 : 0 },
					blocked,
					STEP_MS
				);
				steered = s.drive;
				if (s.event.bump) hitSteered = true;
			}
			expect(hitSteered, `${car.cls} misses barrier`).toBe(false);
			expect(steered.x, `${car.cls} steered right`).toBeGreaterThan(3);
			expect(steered.heading, `${car.cls} turned`).toBeGreaterThan(0.3);
		}
	});

	it('a driver who brakes at once, gets out and runs is clear of the blast with several seconds to spare', () => {
		const { rules } = city();
		const base = startRun(rules, {
			from: 'chase',
			speed: 150,
			stages: [{ kind: 'drive', dying: true }]
		});
		// Clear boulevard lane along +x (x = 200, z = 16 in cityseed=5 has 121+ m clear ahead), rolling flat out.
		const car = rules.drive!.cars.find((c) => c.cls === 'car')!;
		const top = boosted(DRIVE.classes.car, 1).top;
		const east = Math.PI / 2;
		const startDrive: Drive = {
			...base.drive!,
			id: car.id,
			cls: 'car',
			x: 200,
			y: 0,
			z: 16,
			heading: east,
			vx: top,
			vz: 0,
			vy: 0,
			health: 0,
			dead: false
		};
		let run: Run = {
			...base,
			drive: startDrive,
			foot: {
				...base.foot!,
				position: { x: 200, y: 0, z: 16 },
				facing: east,
				yaw: east,
				pitch: 0
			},
			waves: base.waves ? { ...base.waves, escorts: [] } : null
		};
		const makeInput = (foot: FootIntent, exit = false): RunInput => ({
			launch: () => false,
			intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
			foot: () => foot,
			exit: () => exit
		});

		// First step lights the fuse; driver hits the brakes at once.
		const first = stepRun(run, makeInput(BRAKE), rules);
		run = first.run;
		const lit = run.clock;
		const until = run.drive!.burning!.until;
		expect(until - lit).toBe(CAR_FUSE.ms);

		let leftAt: number | null = null;
		let clearAt: number | null = null;
		let blewAt: number | null = null;
		let wreck: { x: number; y: number; z: number } | null = null;

		for (let i = 0; i < 900; i++) {
			let input: RunInput;
			if (run.drive) {
				if (slowEnoughToLeave(run.drive)) {
					input = makeInput(STILL, true);
				} else {
					input = makeInput(BRAKE);
				}
			} else {
				// Sprint away along +x once out on foot.
				input = makeInput({ ...onFoot.STAND_STILL, forward: 1, sprint: true });
			}
			const out = stepRun(run, input, rules);
			run = out.run;
			if (leftAt === null && !run.drive) {
				leftAt = run.clock;
				const leftCar = run.cars?.find((c) => c.id === car.id);
				expect(leftCar).toBeDefined();
				wreck = { x: leftCar!.x, y: leftCar!.y, z: leftCar!.z };
			}
			if (wreck && clearAt === null && run.foot) {
				const dist = Math.hypot(run.foot.position.x - wreck.x, run.foot.position.z - wreck.z);
				if (dist > DEATH.footBlastRadius + 2) clearAt = run.clock;
			}
			if (out.carBlasts?.length) {
				blewAt = run.clock;
				expect(out.death).toBeUndefined();
				break;
			}
		}

		expect(leftAt, 'got out').not.toBeNull();
		expect(clearAt, 'ran clear of blast').not.toBeNull();
		expect(blewAt, 'car blew on schedule').not.toBeNull();
		// Braking stops the car in under 2.5 s so the pilot clears the blast with > 7 s to spare.
		expect(leftAt! - lit, 'stopped and got out quickly').toBeLessThan(2500);
		expect(until - clearAt!, 'several seconds to spare').toBeGreaterThan(7000);
		expect(run.death.mia).toBeNull();
	});

	it('`?deadbrake=off` (sim) brings back today’s rule; on for everyone otherwise', () => {
		expect(pickDeadBrake('')).toBe(true);
		expect(pickDeadBrake('?deadbrake=off')).toBe(false);
		expect(pickDeadBrake('?deadbrake=0')).toBe(false);
		const { rules, rulesOf } = city();
		expect(rules.drive!.tuning.deadBrake).toBe(true);
		const off = rulesOf('?cityseed=5&deadbrake=off').drive!.tuning;
		expect(off.deadBrake).toBe(false);
		// With the switch off, a dead car ignores brake and steering and coasts straight.
		const start = flatOut(hatch, true);
		const braked = stopDistance(hatch, start, { ...BRAKE, right: 1 }, off);
		const coast = stopDistance(hatch, start, STILL, off);
		expect(braked.dist).toBeCloseTo(coast.dist, 2);
		expect(braked.d.heading).toBe(0);
	});

	it('a friend in the same world sees the burning car brake and steer to a stop in the same place', () => {
		const { sim } = city();
		const shared = coopRules(buildCityRules(worldData(5, true), code, { sim }));
		expect(shared.drive!.tuning.deadBrake).toBe(true);
		// Player 0's dead car rolls flat out, steers right and brakes to a stop.
		let d = flatOut(hatch, true);
		const steps: Drive[] = [d];
		for (let i = 0; i < 150; i++) {
			d = stepDrive(d, hatch, { ...STILL, forward: -1, right: 1 }, open, STEP_MS).drive;
			steps.push(d);
		}
		const final = steps.at(-1)!;
		expect(forwardSpeed(final)).toBe(0);
		expect(final.z).toBeLessThan(35);
		expect(final.x).toBeGreaterThan(2);

		const REST = 60;
		const source = (drive: Drive) =>
			({
				craft: { position: { x: 0, y: 0, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
				foot: {
					position: { x: drive.x, y: drive.y, z: drive.z },
					facing: drive.heading,
					grounded: true
				} as unknown as Pilot,
				mode: null,
				drive
			}) as unknown as SeatSource;

		for (const passenger of [false, true]) {
			let drive: Drive | null = passenger ? { ...steps[0]!, seat: 'passenger', drivenBy: 1 } : null;
			const h = createHarness({
				players: 2,
				clock: 'host',
				seed: 5,
				pipes: { delay: 30, jitter: 10 },
				script(player, tick) {
					if (player === 1 && !drive) return { record: record(tick), pose: line(1, tick) };
					const cur =
						player === 1 ? drive! : steps[Math.min(steps.length - 1, Math.max(0, tick - REST))]!;
					return {
						record: record(tick),
						pose: seatPose(source(cur), tick, stock),
						cars: { drive: cur, cars: [], stock }
					};
				}
			});
			const client = h.clients[1]!;
			let cars: readonly MovedCar[] = [];
			let seen: Drive | MovedCar | undefined;
			for (let tick = 0; tick < REST + steps.length + 30; tick++) {
				h.run(STEP_MS);
				const remotes = client.remotes(h.clock.now);
				const act = client.carsAct({ drive, cars, stock });
				if (act?.kind === 'cars') {
					if (drive) drive = rideNow(drive, act.cars[0]!, STEP_MS) ?? drive;
					else cars = act.cars;
				}
				seen = drive ?? drawnCars(cars, remotes, stock)?.[0];
			}
			expect(seen, passenger ? 'passenger' : 'watcher').toBeDefined();
			expect(Math.hypot(seen!.x - final.x, seen!.z - final.z)).toBeLessThan(0.05);
			expect(Math.abs(seen!.heading - final.heading)).toBeLessThan(0.01);
		}
	});
});
