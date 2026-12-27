// A car's hop off a ramp in a room (#3267): the page that watches it and the
// passenger carried in it see the hop its driver's page stepped, no rubber banding.
import { describe, expect, it } from 'vitest';
import type { Placement } from '../../city/dressing';
import { box, type Box } from '../../collision/proxy';
import {
	boardCar,
	drivableCars,
	rideNow,
	STILL,
	stepDrive,
	type Drive,
	type MovedCar
} from '../../drive';
import { stepGuardian } from '../../guardian/guardian';
import { gunAim } from '../../guardian/view';
import { STEP_MS } from '../../loop';
import * as onFoot from '../../onfoot';
import type { Pilot } from '../../onfoot/pilot';
import { flightIn, walkSurface } from '../../world/flight';
import { buildCityRules } from '../cityRules';
import { cityRulesData } from '../index';
import { drawnCars } from './cars';
import { createHarness } from './harness';
import { line, record } from './script.checks';
import { seatPose, type SeatSource } from './seat';

const DECK = 3;
const boxes: Box[] = [
	box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 }),
	...walkSurface(flightIn({ x0: -10, x1: 10, z0: -18, z1: 0 }, 'z1', 0, DECK, 12, true)),
	box({ x: 0, y: 1, z: 200 }, { x: 10, y: 2, z: 200 })
];
const hatch: Placement = {
	item: 'rivercars/hatch',
	x: 0,
	y: 0,
	z: -60,
	yaw: 0,
	scale: 1,
	prop: -1
};
const stock = drivableCars([hatch]);

/** The driver's own page: floored from rest up the ramp, over its top and on. */
function drivenPath(): Drive[] {
	let d = boardCar({ car: stock[0]!, runs: true, seat: 'driver' }, undefined);
	const out = [d];
	while (d.z < 30 && out.length < 900) {
		const hands = { ...STILL, forward: 1, sprint: true };
		d = stepDrive(d, stock[0]!, hands, { near: () => boxes }, STEP_MS).drive;
		out.push(d);
	}
	return out;
}

/** Where the car's body stands: its height and how far along the road. */
interface Seen {
	readonly z: number;
	readonly y: number;
}
const bodyOf = (d: Drive | MovedCar): Seen => ({ z: d.z, y: d.y + (d.tilt?.lift ?? 0) });
/** The driven path's height at `z`. */
function heightAt(path: readonly Seen[], z: number) {
	const i = path.findIndex((p) => p.z >= z);
	if (i < 1) return path[0]!.y;
	const [a, b] = [path[i - 1]!, path[i]!];
	return a.y + ((b.y - a.y) * (z - a.z)) / (b.z - a.z || 1);
}

const REST = 60;
/** Page 1 of a room as player 0 drives `steps`: what it sees of the car, watching or carried. */
function seenBy(steps: readonly Drive[], passenger: boolean): Seen[] {
	const at = (tick: number) => steps[Math.min(steps.length - 1, Math.max(0, tick - REST))]!;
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
	let drive: Drive | null = passenger ? { ...steps[0]!, seat: 'passenger', drivenBy: 1 } : null;
	const h = createHarness({
		players: 2,
		clock: 'host',
		seed: 5,
		pipes: { delay: 30, jitter: 10 },
		script(player, tick) {
			if (player === 1 && !drive) return { record: record(tick), pose: line(1, tick) };
			const d = player === 1 ? drive! : at(tick);
			return {
				record: record(tick),
				pose: seatPose(source(d), tick, stock),
				cars: { drive: d, cars: [], stock }
			};
		}
	});
	const client = h.clients[1]!;
	const seen: Seen[] = [];
	let cars: readonly MovedCar[] = [];
	for (let tick = 0; tick < REST + steps.length; tick++) {
		h.run(STEP_MS);
		const remotes = client.remotes(h.clock.now);
		const act = client.carsAct({ drive, cars, stock });
		if (act?.kind === 'cars') {
			if (drive) drive = rideNow(drive, act.cars[0]!, STEP_MS) ?? drive;
			else cars = act.cars;
		}
		// Watched, where its driver's track draws it.
		const car = drive ?? drawnCars(cars, remotes, stock)?.[0];
		if (car && tick >= REST) seen.push(bodyOf(car));
	}
	return seen;
}

describe('a car in the air, in a room (#3267)', () => {
	for (const passenger of [false, true])
		it(`${passenger ? 'its passenger rides' : 'another player watches'} the hop its driver makes, no rubber banding`, () => {
			const steps = drivenPath();
			const path = steps.map(bodyOf);
			const seen = seenBy(steps, passenger);
			const top = (p: readonly Seen[]) => Math.max(...p.map((s) => s.y));
			expect(top(path) - DECK).toBeGreaterThan(0.2);
			expect(Math.abs(top(seen) - top(path))).toBeLessThan(0.03);
			const off = seen.map((s) => Math.abs(s.y - heightAt(path, s.z)));
			// A pose every 3 steps, drawn straight between: within a few centimetres of the arc.
			expect(Math.max(...off)).toBeLessThan(0.06);
			const gone = seen.slice(1).map((s, i) => s.z - seen[i]!.z);
			expect(Math.min(...gone)).toBeGreaterThanOrEqual(0);
			expect(Math.max(...gone)).toBeLessThan(1.1);
		});

	it('is the city’s rule, on every page, and `?carair=off` takes it away', () => {
		const code = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
		const air = (search: string) =>
			buildCityRules(cityRulesData(search, { seed: 5, lowPower: true, arrival: true }), code).drive!
				.tuning.air;
		expect(air('?cityseed=5&carair=off')).toBe(false);
		expect(air('?cityseed=5')).toBe(true);
	});
});
