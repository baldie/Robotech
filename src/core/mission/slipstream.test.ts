import { describe, expect, it } from 'vitest';
import {
	inWake,
	pickSlipstream,
	SLIPSTREAM,
	speedBonus,
	stepWake,
	stretchedBy,
	wakeShiver
} from './slipstream';

/** The intruder at the origin, nose along +Z: its tail points down -Z. */
const intruder = { position: { x: 0, y: 0, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } };
const tan12 = Math.tan((12 * Math.PI) / 180);

describe('slipstream (#267)', () => {
	it('is off unless asked for', () => {
		expect(pickSlipstream('')).toBe(false);
		expect(pickSlipstream('?slipstream=on')).toBe(true);
	});

	it('lies in a cone behind the tail, and nowhere else', () => {
		expect(inWake({ x: 0, y: 0, z: -80 }, intruder)).toBe(1);
		// Ahead of it, beside it, and past the far end.
		expect(inWake({ x: 0, y: 0, z: 80 }, intruder)).toBe(0);
		expect(inWake({ x: 80, y: 0, z: 0 }, intruder)).toBe(0);
		expect(inWake({ x: 0, y: 0, z: -121 }, intruder)).toBe(0);
		expect(inWake({ x: 0, y: 0, z: -120 }, intruder)).toBe(1);
	});

	it('has an edge at 12 degrees off the tail, sideways and up', () => {
		const edge = 80 * tan12;
		expect(inWake({ x: edge * 0.99, y: 0, z: -80 }, intruder)).toBe(1);
		expect(inWake({ x: edge * 1.02, y: 0, z: -80 }, intruder)).toBe(0);
		expect(inWake({ x: 0, y: edge * 0.99, z: -80 }, intruder)).toBe(1);
		expect(inWake({ x: 0, y: -edge * 1.02, z: -80 }, intruder)).toBe(0);
	});

	it('follows the intruder where it points', () => {
		// Turned half way round, its tail points down +Z.
		const turned = { ...intruder, orientation: { x: 0, y: 1, z: 0, w: 0 } };
		expect(inWake({ x: 0, y: 0, z: 80 }, turned)).toBe(1);
		expect(inWake({ x: 0, y: 0, z: -80 }, turned)).toBe(0);
	});

	it('fades out inside 40 m so the player does not overshoot', () => {
		expect(inWake({ x: 0, y: 0, z: -40 }, intruder)).toBe(1);
		expect(inWake({ x: 0, y: 0, z: -20 }, intruder)).toBeCloseTo(0.5);
		expect(inWake({ x: 0, y: 0, z: -4 }, intruder)).toBeCloseTo(0.1);
		expect(inWake({ x: 0, y: 0, z: 0 }, intruder)).toBe(0);
	});

	it('ramps up over a second and fades over half of one', () => {
		let wake = 0;
		for (let ms = 0; ms < 500; ms += 10) wake = stepWake(wake, 1, 10);
		expect(wake).toBeCloseTo(0.5);
		for (let ms = 0; ms < 500; ms += 10) wake = stepWake(wake, 1, 10);
		expect(wake).toBeCloseTo(1);
		for (let ms = 0; ms < 250; ms += 10) wake = stepWake(wake, 0, 10);
		expect(wake).toBeCloseTo(0.5);
		for (let ms = 0; ms < 250; ms += 10) wake = stepWake(wake, 0, 10);
		expect(wake).toBeCloseTo(0);
		// It never overshoots the wake it is chasing.
		expect(stepWake(0.4, 0.45, 1000)).toBe(0.45);
	});

	it('gains up to 15% speed, longer streaks and a shiver at the full wake, none at none', () => {
		expect(speedBonus(1)).toBeCloseTo(0.15);
		expect(speedBonus(0)).toBe(0);
		expect(stretchedBy(0, false)).toBe(1);
		expect(stretchedBy(1, false)).toBeGreaterThan(1);
		expect(stretchedBy(1, true)).toBe(1);
		expect(wakeShiver(0, 1234)).toBe(0);
		let peak = 0;
		for (let t = 0; t < 1000; t += 3) peak = Math.max(peak, Math.abs(wakeShiver(1, t)));
		expect(peak).toBeGreaterThan(0);
		expect(peak).toBeLessThanOrEqual(SLIPSTREAM.shiverRad);
	});
});
