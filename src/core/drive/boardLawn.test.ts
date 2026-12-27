// A car knocked onto a lawn, then boarded, drives off it at its own speed
// (#3325): the lawn's fence (drive/fence) used to put it out at the nearest
// edge on its first driven step, metres away. By the real `stepRun`.
import { beforeAll, describe, expect, it } from 'vitest';
import { grassAreas, overGrass, type GrassArea } from '../city/grass';
import type { FootIntent } from '../onfoot/pilot';
import { stepRun, type Run, type RunInput } from '../run';
import { boardCar, STILL, type Drive, type MovedCar } from './drive';
import { GAS } from './gasButton.checks';
import { type City, city, onLawn, streetParks } from './parkLawn.checks';

const BRAKE: FootIntent = { ...STILL, forward: -1 };
const input = (foot: FootIntent, use = false): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	foot: () => foot,
	exit: () => use
});

/** Car `id` (left at `spot`, or where the city parks it) rammed by a van at `speed` toward (tx, tz): the run once both rest. */
function rammed(
	c: City,
	id: number,
	tx: number,
	tz: number,
	speed: number,
	spot?: { x: number; z: number }
) {
	const { cars } = c.rules.drive!;
	const car = { ...cars[id]!, ...spot };
	const van = cars.find((o) => o.cls === 'van' && Math.hypot(o.x - car.x, o.z - car.z) > 30)!;
	const heading = Math.atan2(tx - car.x, tz - car.z);
	const ux = Math.sin(heading),
		uz = Math.cos(heading);
	const left: MovedCar = {
		id,
		x: car.x,
		y: car.y,
		z: car.z,
		heading: car.heading,
		health: 3,
		dead: false
	};
	let run: Run = {
		...c.seated,
		...(spot ? { cars: [left] } : {}),
		drive: {
			...boardCar({ car: van, runs: true }, undefined),
			x: car.x - ux * 6,
			y: car.y,
			z: car.z - uz * 6,
			heading,
			vx: ux * speed,
			vz: uz * speed
		}
	};
	for (let i = 0; i < 300; i++) run = stepRun(run, input(i < 60 ? BRAKE : STILL), c.rules).run;
	const at = run.cars!.find((m) => m.id === id)!;
	expect(at.vx, 'it has stopped').toBeUndefined();
	return { run, at };
}

/** Out of the van, beside the struck car's driver's door, and in. */
function board(c: City, run: Run, at: MovedCar): Run {
	const out = stepRun(run, input(STILL, true), c.rules).run;
	expect(out.drive ?? null, 'out of the van').toBeNull();
	const side = c.rules.drive!.cars[at.id]!.hw + 0.6;
	const position = {
		x: at.x - Math.cos(at.heading) * side,
		y: at.y,
		z: at.z + Math.sin(at.heading) * side
	};
	const beside: Run = { ...out, foot: { ...out.foot!, position, grounded: true } };
	const seated = stepRun(beside, input(STILL, true), c.rules).run;
	expect(seated.drive).toMatchObject({ id: at.id, seat: 'driver', dead: false });
	return seated;
}

/** Driven for `seconds`: every place it was, none further from the last than its speed takes it. */
function driven(c: City, from: Run, foot: FootIntent, seconds = 4): Drive[] {
	const track = [from.drive!];
	let run = from;
	for (let i = 0; i < seconds * 60; i++) {
		run = stepRun(run, input(foot), c.rules).run;
		const was = track.at(-1)!,
			d = run.drive!;
		const speed = Math.max(Math.hypot(was.vx, was.vz), Math.hypot(d.vx, d.vz));
		expect(Math.hypot(d.x - was.x, d.z - was.z), `step ${i + 1}, m`).toBeLessThan(
			speed / 60 + 0.05
		);
		track.push(d);
	}
	return track;
}

describe('a car knocked onto a lawn, then boarded (#3325)', () => {
	let c: City;
	/** A plaza's green on the street's level, in two rectangles that touch: the wide one and the strip by the court. */
	let green: GrassArea;
	let strip: GrassArea;
	beforeAll(() => {
		c = city(2);
		const lawns = grassAreas(c.layout).filter((a) => a.kind === 'park' && a.y < 1 && !a.poly);
		const touching = (a: GrassArea) =>
			lawns.find((o) => Math.abs(o.x1 - a.x0) < 0.01 && Math.abs(o.z1 - a.z1) < 0.01);
		green = lawns.find((a) => a.x1 - a.x0 > 10 && touching(a))!;
		strip = touching(green)!;
	}, 60_000);

	/** The lawn the car's middle is on. */
	const under = (m: { x: number; z: number }) =>
		grassAreas(c.layout).find((a) => a.kind === 'park' && overGrass(a, m.x, m.z));

	for (const [way, foot] of [
		['forward', GAS],
		['in reverse', BRAKE]
	] as const)
		it(`a park's lawn: it drives off it ${way}, never jumping`, () => {
			const car = c.rules.drive!.cars[365]!;
			const { run, at } = rammed(c, 365, car.x + 10, car.z, 16);
			expect(under(at)?.poly, 'on a lawn cut along the paths').toBeDefined();
			const track = driven(c, board(c, run, at), foot, 6);
			expect(Math.hypot(track.at(-1)!.x - at.x, track.at(-1)!.z - at.z)).toBeGreaterThan(5);
		}, 60_000);

	it('a plaza’s green: the same', () => {
		// Left on the paving beside it, and knocked in.
		const spot = { x: green.x1 + 3.2, z: green.z0 + 0.8 * (green.z1 - green.z0) };
		const { run, at } = rammed(c, 365, green.x0, spot.z, 16, spot);
		expect(under(at), 'on the green').toBe(green);
		driven(c, board(c, run, at), GAS);
	}, 60_000);

	it('a plaza’s green: no edge where its two rectangles meet', () => {
		const z = strip.z0 + 0.8 * (strip.z1 - strip.z0);
		const id = 365;
		const y = green.y;
		const at: MovedCar = {
			id,
			x: green.x0 + 5,
			y,
			z,
			heading: -Math.PI / 2,
			health: 3,
			dead: false
		};
		const track = driven(c, board(c, { ...c.seated, cars: [at] }, at), GAS, 2);
		expect(track.at(-1)!.x).toBeLessThan(strip.x0);
	}, 60_000);

	it('nudged half onto a lawn, it is not put out either, and gets no further on', () => {
		const p = streetParks(c.layout)[0]!;
		const id = 365;
		const x = (p.x0 + p.x1) / 2;
		const { hd } = c.rules.drive!.cars[id]!;
		// Its nose 0.6 m over the edge of the lawn, at rest there, heading straight in.
		const at: MovedCar = { id, x, y: 0.25, z: p.z0 - hd + 0.6, heading: 0, health: 3, dead: false };
		const start: Run = {
			...c.seated,
			cars: [at],
			drive: { ...boardCar({ car: c.rules.drive!.cars[id]!, runs: true }, [at]) }
		};
		const track = driven(c, start, GAS, 2);
		expect(track.find((d) => onLawn(c.layout, d))?.z).toBeUndefined();
		expect(track.at(-1)!.z).toBeLessThan(at.z + 0.05);
	}, 60_000);

	it('off the lawn, it is kept off it as any car', () => {
		const car = c.rules.drive!.cars[365]!;
		const { run, at } = rammed(c, 365, car.x + 10, car.z, 16);
		let on = board(c, run, at);
		// Backed or driven off, whichever way its nose points, then at the lawn again.
		const lawn = under(at)!;
		const mid = { x: (lawn.x0 + lawn.x1) / 2, z: (lawn.z0 + lawn.z1) / 2 };
		const heading = Math.atan2(car.x - mid.x, car.z - mid.z);
		on = { ...on, drive: { ...on.drive!, heading } };
		const off = driven(c, on, GAS, 2).findIndex((d) => !under(d));
		expect(off, 'it drove off').toBeGreaterThan(0);
		for (let i = 0; i < 120; i++) on = stepRun(on, input(i < 60 ? GAS : BRAKE), c.rules).run;
		const out = on.drive!;
		expect(under(out)).toBeUndefined();
		const back: Run = {
			...on,
			drive: { ...out, heading: Math.atan2(at.x - out.x, at.z - out.z), vx: 0, vz: 0 }
		};
		const track = driven(c, back, GAS, 4);
		expect(track.find((d) => onLawn(c.layout, d))?.x).toBeUndefined();
	}, 60_000);
});
