import { describe, expect, it } from 'vitest';
import { carStruck, type Run, type RunStep } from '../run';
import type { Drive } from './drive';

const car: Drive = {
	id: 3,
	cls: 'car',
	x: 0,
	y: 0,
	z: 0,
	heading: 0,
	health: 2,
	dead: false,
	vx: 0,
	vz: 5,
	vy: 0,
	steer: 0,
	seat: 'driver',
	roll: 0,
	pitch: 0,
	gas: 0,
	boost: 0
};
const runWith = (drive: Drive | null) => ({ drive }) as unknown as Run;
const stepWith = (drive: Drive | null, extra: Partial<RunStep> = {}): RunStep =>
	({ run: runWith(drive), contact: null, hit: null, ...extra }) as RunStep;

describe('the driven car struck after its own step (#810)', () => {
	it('says a foe hit it, for the crunch', () => {
		const out = carStruck(
			runWith(car),
			stepWith({ ...car, health: 1 }, { drive: { step: { slide: 0 } } })
		);
		expect(out.drive).toEqual({ step: { slide: 0 }, hit: true });
	});

	it('says the hit that killed it, for the sputter and the dented look', () => {
		const out = carStruck(runWith(car), stepWith({ ...car, health: 0, dead: true }));
		expect(out.drive).toEqual({ hit: true, step: { slide: 0, died: true } });
	});

	it('leaves a step with no hit alone', () => {
		const step = stepWith(car, { drive: { step: { slide: 1 } } });
		expect(carStruck(runWith(car), step)).toBe(step);
		expect(carStruck(runWith(null), stepWith(null))).toEqual(stepWith(null));
	});
});
