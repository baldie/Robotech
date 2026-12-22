import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import {
	CAR_EXHAUST,
	createCarExhaust,
	exhaustRate,
	exhaustSpec,
	HEAVY_EXHAUST,
	LIGHT_EXHAUST,
	tailpipe,
	type ExhaustSource
} from './carExhaust';
import { newSprite, sample } from './system';
import type { CarClass } from '../drive/drive';

const live = (ex: ReturnType<typeof createCarExhaust>, now: number) => {
	const out = [];
	const { system } = ex;
	for (let i = 0; i < system.liveCount; i++)
		out.push({ ...sample(system, system.live[i]!, now, newSprite()) });
	return out;
};

/** Two seconds of a car of `cls` pulling with `gas` from a standstill at the origin, a 60 Hz frame at a time. */
const run = (cls: CarClass, gas: number, lowPower = false) => {
	const ex = createCarExhaust({ lowPower, rnd: seeded(7) });
	const source: ExhaustSource = { at: { x: 0, y: 0.3, z: 0 }, cls, gas };
	let births = 0;
	for (let i = 1; i <= 120; i++) {
		const before = ex.system.births;
		ex.step(i / 60, 1 / 60, source);
		births += ex.system.births - before;
	}
	return { ex, births, puffs: live(ex, 2) };
};

describe("a car's exhaust (#1334)", () => {
	it('is still while nothing pulls: no car, a feathered pedal, or no gas', () => {
		const ex = createCarExhaust({ lowPower: false, rnd: seeded(1) });
		ex.step(1, 1, null);
		ex.step(2, 1, { at: { x: 0, y: 0, z: 0 }, cls: 'van', gas: 0 });
		ex.step(3, 1, { at: { x: 0, y: 0, z: 0 }, cls: 'van', gas: CAR_EXHAUST.minGas / 2 });
		expect(ex.system.liveCount).toBe(0);
		expect(ex.busy).toBe(false);
		expect(exhaustRate('car', 0)).toBe(0);
		expect(exhaustRate('car', Number.NaN)).toBe(0);
	});

	it('smokes while the car pulls, more at full throttle than half, and clears once it stops pulling', () => {
		const full = run('car', 1);
		const half = run('car', 0.5);
		expect(full.births).toBeGreaterThan(0);
		expect(full.births).toBeGreaterThan(half.births);
		for (const p of full.puffs) expect(p.flame).toBe(0);
		const { ex } = full;
		for (let t = 2 + 1 / 60; t < 5; t += 1 / 60) ex.step(t, 1 / 60, null);
		expect(ex.system.liveCount).toBe(0);
		expect(ex.busy).toBe(false);
	});

	it('is heavier from a van or a truck than a car: more puffs, bigger, denser, darker, longer-lived', () => {
		expect(exhaustSpec('van')).toBe(HEAVY_EXHAUST);
		expect(exhaustSpec('car')).toBe(LIGHT_EXHAUST);
		expect(exhaustSpec('sedan')).toBe(LIGHT_EXHAUST);
		expect(exhaustRate('van', 1)).toBeGreaterThan(exhaustRate('sedan', 1));
		expect(exhaustRate('sedan', 1)).toBeGreaterThanOrEqual(exhaustRate('car', 1));
		expect(HEAVY_EXHAUST.size[1]).toBeGreaterThan(LIGHT_EXHAUST.size[1]);
		expect(HEAVY_EXHAUST.alpha).toBeGreaterThan(LIGHT_EXHAUST.alpha);
		expect(HEAVY_EXHAUST.tone[0]).toBeGreaterThan(LIGHT_EXHAUST.tone[0]);
		expect(HEAVY_EXHAUST.life[1]).toBeGreaterThan(LIGHT_EXHAUST.life[1]);
		// In play: the van's cloud is fuller and darker than the car's.
		const car = run('car', 1);
		const van = run('van', 1);
		expect(van.births).toBeGreaterThan(car.births * 1.5);
		expect(van.puffs.length).toBeGreaterThan(car.puffs.length);
		const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
		expect(mean(van.puffs.map((p) => p.radius))).toBeGreaterThan(
			mean(car.puffs.map((p) => p.radius))
		);
		expect(mean(van.puffs.map((p) => p.tone))).toBeGreaterThan(mean(car.puffs.map((p) => p.tone)));
	});

	it('is the same from the same seed, and stays within its pool on either tier', () => {
		const a = run('van', 1).puffs;
		const b = run('van', 1).puffs;
		expect(a).toEqual(b);
		expect(run('van', 1).ex.system.liveCount).toBeLessThanOrEqual(CAR_EXHAUST.puffs.desktop);
		const low = run('van', 1, true);
		expect(low.ex.capacity).toBe(CAR_EXHAUST.puffs.lowPower);
		expect(low.ex.system.liveCount).toBeLessThanOrEqual(CAR_EXHAUST.puffs.lowPower);
	});

	it('comes out behind the rear bumper, low, whichever way the car faces', () => {
		const car = { x: 10, y: 2, z: -5, hw: 0.9, hd: 2.2 };
		const north = tailpipe({ ...car, heading: 0 });
		// Facing +z: the pipe is behind, at -z.
		expect(north.z).toBeCloseTo(-5 - 2.2 - CAR_EXHAUST.behind);
		expect(north.y).toBeCloseTo(2 + CAR_EXHAUST.height);
		const east = tailpipe({ ...car, heading: Math.PI / 2 });
		// Facing +x: behind is -x.
		expect(east.x).toBeCloseTo(10 - 2.2 - CAR_EXHAUST.behind);
		// Beside the car's centre line, under its half-width.
		expect(Math.abs(north.x - 10)).toBeLessThan(0.9);
		expect(Math.abs(north.x - 10)).toBeGreaterThan(0);
	});

	it('lays a trail as the car moves: each puff born where the pipe was', () => {
		const ex = createCarExhaust({ lowPower: false, rnd: seeded(3) });
		for (let i = 1; i <= 60; i++)
			ex.step(i / 60, 1 / 60, { at: { x: i * 0.2, y: 0.3, z: 0 }, cls: 'van', gas: 1 });
		const xs = live(ex, 1).map((p) => p.x);
		expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(5);
	});
});
