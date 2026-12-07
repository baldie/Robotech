import { describe, expect, it } from 'vitest';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import { createArcadeModel } from './arcade';
import { rotateVector } from '../math';
import { defaultTuning, type FlightState } from './model';

const start: FlightState = {
	position: { x: 0, y: 0, z: 0 },
	orientation: { x: 0, y: 0, z: 0, w: 1 },
	speed: 100
};
const cruise: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.375, boost: false };
const step = createArcadeModel(defaultTuning);

function fly(frames: number, intent: InputIntent, state = start) {
	for (let i = 0; i < frames; i++) state = step(state, intent, STEP_MS);
	return state;
}

describe('arcade flight', () => {
	it('covers 100 metres on +Z in one second at 100 m/s', () => {
		const result = fly(60, cruise);
		expect(result.position.z).toBeCloseTo(100, 10);
		expect([result.position.x, result.position.y]).toEqual([0, 0]);
		expect(start.position.z).toBe(0);
	});

	it('damps to each cruise limit without overshooting', () => {
		for (const [throttle, target] of [
			[0, 40],
			[1, 200]
		] as const) {
			const intent = { ...cruise, throttle };
			expect(step(start, intent, 200).speed).toBeCloseTo(target + (100 - target) / Math.E);
			const state = fly(600, intent);
			expect(state.speed).toBeCloseTo(target);
			expect(state.speed).toBeGreaterThanOrEqual(40);
			expect(state.speed).toBeLessThanOrEqual(200);
		}
	});

	it('releases boost back to the selected throttle', () => {
		const boosted = fly(600, { ...cruise, boost: true });
		expect(boosted.speed).toBeCloseTo(320);
		expect(fly(1, cruise, boosted).speed).toBeLessThan(boosted.speed);
		expect(fly(600, cruise, boosted).speed).toBeCloseTo(100);
	});

	it('raises the nose on positive pitch and drops the right wing on positive roll', () => {
		expect(fly(1, { ...cruise, pitch: 1 }).position.y).toBeGreaterThan(0);
		const bank = fly(30, { ...cruise, roll: 1 });
		expect(rotateVector(bank.orientation, { x: 1, y: 0, z: 0 }).y).toBeCloseTo(-1);
	});

	it('turns toward pilot right after rolling inverted', () => {
		const inverted = fly(60, { ...cruise, roll: 1 });
		const turned = fly(72, { ...cruise, yaw: 1 }, inverted);
		expect(rotateVector(turned.orientation, { x: 0, y: 0, z: 1 }).x).toBeCloseTo(-1);
		expect(turned.position.x).toBeLessThan(inverted.position.x);
	});

	it('maintains a unit orientation through repeated vertical loops', () => {
		const { orientation } = fly(2400, { ...cruise, pitch: 1 });
		expect(Math.hypot(orientation.x, orientation.y, orientation.z, orientation.w)).toBeCloseTo(
			1,
			13
		);
		expect(Math.abs(orientation.w)).toBeCloseTo(1, 12);
	});
});
