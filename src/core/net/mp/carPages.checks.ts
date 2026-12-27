// Two pages in one room, each stepping its own run of the same real city by
// `stepRun`, as main.ts does: what the shared cars' tests play on (#2489, #2490).
import { expect } from 'vitest';
import * as onFoot from '../../onfoot';
import { stepGuardian } from '../../guardian/guardian';
import { gunAim } from '../../guardian/view';
import type { FootIntent } from '../../onfoot';
import { driveOffer, type Run, type RunInput, type RunRules } from '../../run';
import { STEP_MS } from '../../loop';
import { buildCityRules } from '../cityRules';
import {
	cityRulesData,
	createLoopback,
	createNetClient,
	type GuardianCode,
	type View
} from '../index';
import { createHarness } from './harness';
import { drawnCars, type CarWorld } from './cars';
import type { createMpClient } from './client';
import { seatPose } from './seat';
import type { SimOptions } from './sim';
import type { StartStage } from '../start';
import { hitCar, type CarSeat, type Drive } from '../../drive';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };

/** The city's rules, nothing hunting the players: these are about the car. */
export function quietCity(): RunRules {
	const built = buildCityRules(
		cityRulesData('?cityseed=5', { seed: 5, lowPower: false, arrival: true }),
		code
	);
	return { ...built, death: null, waves: null, raid: null } as unknown as RunRules;
}

export type Hands = { readonly foot?: Partial<FootIntent>; readonly use?: boolean };

/** The car's place in a page's own run: driven, or as its moved cars hold it. */
export const carIn = (run: Run, id: number) =>
	run.drive?.id === id ? run.drive : run.cars?.find((c) => c.id === id);
export const apart = (
	a: { x: number; z: number } | undefined,
	b: { x: number; z: number } | undefined
) => (a && b ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity);

/** Presses the Use while the pilot sits in a car. */
export const getOut = (r: { drive?: Drive | null }): Hands => ({ use: !!r.drive });

/** Steps until `done`, or fails. */
export function until(s: { run: (ticks: number) => void }, done: () => boolean, most = 900) {
	for (let i = 0; i < most && !done(); i++) s.run(1);
	expect(done()).toBe(true);
}

/** The pages of a city by its `rules` (`quietCity`). */
export function carPages(rules: RunRules) {
	const kit = rules.drive!;

	/** One player's page: its own run through its own local server, stepped once a client tick. */
	class Page {
		readonly net = createNetClient(createLoopback());
		run: View;
		hands: (run: Run, tick: number) => Hands = () => ({});
		/** Hits the car takes in its next step at the wheel. */
		hits = 0;
		/** A hit in its next step on a car nobody is in there, as this page has heard; left here when somebody is. */
		struck: { readonly id: number; readonly health: number } | null = null;
		/** This page's rules: the city's, and its `hits` on the car it drives. */
		readonly rules: RunRules = {
			...rules,
			drive: {
				...kit,
				code: {
					...kit.code,
					stepDrive: (...args) => {
						const ran = kit.code.stepDrive(...args);
						if (!this.hits) return ran;
						const { drive } = hitCar(ran.drive, this.hits);
						this.hits = 0;
						return { ...ran, drive };
					}
				}
			}
		};
		constructor(stages: readonly StartStage[]) {
			this.run = this.net.start({ from: 'chase', speed: 150, stages }, this.rules);
		}
		get world(): CarWorld {
			return { drive: this.run.drive, cars: this.run.cars, stock: kit.cars };
		}
		step(client: ReturnType<typeof createMpClient>, tick: number) {
			const act = client.carsAct(this.world);
			if (act) this.run = this.net.act(this.run, act, this.rules);
			const { struck } = this;
			const empty = struck && this.run.cars?.find((c) => c.id === struck.id);
			if (empty && empty.drivenBy === undefined) {
				const cars = [{ ...empty, health: struck.health }];
				this.run = this.net.act(this.run, { kind: 'cars', cars }, this.rules);
				this.struck = null;
			}
			const { foot = {}, use = false } = this.hands(this.run, tick);
			const input: RunInput = {
				launch: () => false,
				intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
				foot: () => ({ ...onFoot.STAND_STILL, ...foot }),
				exit: () => use
			};
			this.run = this.net.step(this.run, input, this.rules).run;
			return {
				record: this.net.record!,
				pose: seatPose(this.run, tick, kit.cars),
				cars: this.world
			};
		}
	}

	/** Up the street, a turn, then the brake until it stands. */
	const jaunt =
		(from: number) =>
		(run: Run, tick: number): Hands => {
			const t = tick - from;
			if (!run.drive || t < 0) return {};
			const v = kit.code.forwardSpeed(run.drive);
			if (t < 50) return { foot: { gas: v < 4.6 } };
			if (t < 85) return { foot: { gas: v < 6.5, right: 0.8 } };
			return v > 0.4 ? { foot: { forward: -1 } } : {};
		};

	/** Walks to a door, the driver's unless told, and presses the Use there (#1333: the side picks the seat). */
	const board =
		(id: number, seat: CarSeat = 'driver') =>
		(run: Run): Hands => {
			const car = carIn(run, id);
			if (run.drive || !run.foot || !car) return {};
			const { position: p, yaw } = run.foot;
			const out = (kit.cars[id]!.hw + 0.9) * (seat === 'driver' ? 1 : -1);
			const door = {
				x: car.x - Math.cos(car.heading) * out,
				z: car.z + Math.sin(car.heading) * out
			};
			if (apart(p, door) < 0.5 && driveOffer(run, rules) === 'in') return { use: true };
			// The door across the car: round its tail first, not into its side.
			const [sin, cos] = [Math.sin(car.heading), Math.cos(car.heading)];
			const across = (p.x - car.x) * cos - (p.z - car.z) * sin;
			const along = (p.x - car.x) * sin + (p.z - car.z) * cos;
			const tail = -kit.cars[id]!.hd - 0.9;
			const far = across * out > 0;
			const by = {
				across: along > tail + 0.3 ? Math.sign(across) * Math.abs(out) : -out,
				along: tail
			};
			const to = far
				? {
						x: car.x + cos * by.across + sin * by.along,
						z: car.z - sin * by.across + cos * by.along
					}
				: door;
			const want = Math.atan2(to.x - p.x, to.z - p.z) - yaw;
			const turn = Math.atan2(Math.sin(want), Math.cos(want));
			return { foot: { turn, forward: Math.abs(turn) < 0.3 ? 1 : 0 } };
		};

	/** A page at the wheel of the car nearest the start, and one on foot beside where it is parked, at a door. */
	function session(
		pipes: SimOptions | readonly SimOptions[] = { delay: 40 },
		door: CarSeat = 'driver'
	) {
		const a = new Page([{ kind: 'drive', dying: false }]);
		const id = a.run.drive!.id;
		const parked = kit.cars[id]!;
		const side = (parked.hw + 1.2) * (door === 'driver' ? 1 : -1);
		const b = new Page([
			{
				kind: 'pilot',
				at: {
					x: parked.x - Math.cos(parked.heading) * side,
					y: parked.y,
					z: parked.z + Math.sin(parked.heading) * side
				},
				yaw: parked.heading
			}
		]);
		const pages = [a, b] as const;
		const h = createHarness({
			players: 2,
			clock: 'host',
			seed: 3,
			pipes,
			script: (i, tick) => pages[i]!.step(h.clients[i]!, tick)
		});
		const run = (ticks: number, each?: () => void) => {
			for (let i = 0; i < ticks; i++) {
				h.run(STEP_MS);
				each?.();
			}
		};
		/** Where page `i` draws the car now: every copy of it. */
		const drawn = (i: 0 | 1) =>
			(drawnCars(pages[i].run.cars, h.clients[i]!.remotes(h.clock.now), kit.cars) ?? []).filter(
				(c) => c.id === id
			);
		return { h, a, b, id, parked, run, drawn };
	}

	/** Drives, gets out, and hands back both pages: the first two criteria, whoever drives. */
	function driveAndLeave(s: ReturnType<typeof session>, driver: Page, watcher: Page, seen: 0 | 1) {
		const from = s.h.ticks;
		driver.hands = jaunt(from);
		watcher.hands = () => ({});
		const start = { ...driver.run.drive! };
		const trail: { x: number; z: number }[] = [];
		let worst = 0;
		let copies = 0;
		s.run(170, () => {
			trail.push({ x: driver.run.drive!.x, z: driver.run.drive!.z });
			const cars = s.drawn(seen);
			if (trail.length < 30) return;
			copies = Math.max(copies, cars.length);
			// Drawn on the driver's own path, a few ticks back.
			const recent = trail.slice(-24);
			worst = Math.max(worst, Math.min(...recent.map((p) => apart(p, cars[0]))));
		});
		return { start, worst, copies, stopped: driver.run.drive! };
	}

	/** One at the wheel, the other in beside them. */
	function together(door: CarSeat = 'passenger', pipes?: SimOptions | readonly SimOptions[]) {
		const s = session(pipes, door);
		s.run(30);
		expect(driveOffer(s.b.run, rules)).toBe('in');
		s.b.hands = (r) => ({ use: !r.drive });
		until(s, () => !!s.b.run.drive, 5);
		s.b.hands = () => ({});
		s.run(30);
		return s;
	}

	return { Page, jaunt, board, session, driveAndLeave, together };
}
