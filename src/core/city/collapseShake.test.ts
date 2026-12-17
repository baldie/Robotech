import { describe, expect, it } from 'vitest';
import { calmed, createShake, kick } from '../collision/shake';
import { BOOM_SHAKE } from '../boom/boom';
import { COLLAPSE_SHAKE, collapseShake, collapseShakeAt, wallDistance } from './collapseShake';
import { RUIN } from './ruin';

const HIGH = 40;
const mid = { rumbleT: null, fallT: RUIN.sinkS / 2 };

describe('collapseShake (#1869)', () => {
	it('a building at mid-sink shakes fully at 10 m, less at 150 m, none past the far range', () => {
		const near = collapseShake(mid, 10, HIGH);
		const middle = collapseShake(mid, 150, HIGH);
		expect(near).toBe(COLLAPSE_SHAKE.max);
		expect(middle).toBeGreaterThan(0);
		expect(middle).toBeLessThan(near);
		expect(collapseShake(mid, COLLAPSE_SHAKE.far + 1, HIGH)).toBe(0);
	});

	it('is the strongest shake in the game: more than a boom at its nearest or a shield-down hit', () => {
		expect(COLLAPSE_SHAKE.max).toBeGreaterThan(BOOM_SHAKE.max);
		expect(COLLAPSE_SHAKE.max).toBeGreaterThan(4.5);
	});

	it('is kept up for the whole sink, then fades to nothing over the fade: SINK_S plus the fade exactly', () => {
		for (const t of [0, 0.5, 1.75, RUIN.sinkS - 0.01, RUIN.sinkS])
			expect(collapseShake({ rumbleT: null, fallT: t }, 0, HIGH)).toBe(COLLAPSE_SHAKE.max);
		const half = collapseShake(
			{ rumbleT: null, fallT: RUIN.sinkS + COLLAPSE_SHAKE.fadeS / 2 },
			0,
			HIGH
		);
		expect(half).toBeCloseTo(COLLAPSE_SHAKE.max / 2, 6);
		expect(
			collapseShake({ rumbleT: null, fallT: RUIN.sinkS + COLLAPSE_SHAKE.fadeS - 1e-6 }, 0, HIGH)
		).toBeGreaterThan(0);
		expect(
			collapseShake({ rumbleT: null, fallT: RUIN.sinkS + COLLAPSE_SHAKE.fadeS }, 0, HIGH)
		).toBe(0);
	});

	it('builds up, lighter, through the rumble', () => {
		const start = collapseShake({ rumbleT: 0, fallT: null }, 0, HIGH);
		const end = collapseShake({ rumbleT: RUIN.rumbleS, fallT: null }, 0, HIGH);
		expect(start).toBeGreaterThan(0);
		expect(end).toBeGreaterThan(start);
		expect(end).toBeLessThan(COLLAPSE_SHAKE.max / 2);
	});

	it('a standing building gives no collapse shake', () => {
		expect(collapseShake({ rumbleT: null, fallT: null }, 0, HIGH)).toBe(0);
	});

	it('reduced motion quarters it, through calmed', () => {
		const shake = kick(createShake(), collapseShake(mid, 10, HIGH));
		expect(calmed(shake, true).amplitude).toBeCloseTo(COLLAPSE_SHAKE.max / 4, 6);
	});

	it('full within one building height of its walls', () => {
		expect(collapseShake(mid, HIGH, HIGH)).toBe(COLLAPSE_SHAKE.max);
		expect(collapseShake(mid, HIGH + 5, HIGH)).toBeLessThan(COLLAPSE_SHAKE.max);
		// A tower taller than the far range still fades out by it.
		expect(collapseShake(mid, COLLAPSE_SHAKE.far, 400)).toBe(0);
	});
});

describe('wallDistance', () => {
	const f = { x0: 0, x1: 20, z0: 0, z1: 10 };
	it('is zero inside, to the nearest wall on plan outside, and over the roof above', () => {
		expect(wallDistance(f, 30, { x: 5, y: 2, z: 5 })).toBe(0);
		expect(wallDistance(f, 30, { x: 30, y: 2, z: 5 })).toBe(10);
		expect(wallDistance(f, 30, { x: 23, y: 34, z: 5 })).toBe(5);
	});
});

describe('collapseShakeAt', () => {
	const fake = (stages: Record<number, { rumbleT: number | null; fallT: number | null }>) => ({
		clockOf: (id: number) => stages[id] ?? { rumbleT: null, fallT: null },
		footprint: () => ({ x0: 0, x1: 20, z0: 0, z1: 20 }),
		height: () => HIGH
	});
	it('the strongest falling building wins: they do not add up', () => {
		const one = collapseShakeAt(fake({ 1: mid }), [1], { x: 10, y: 1, z: 10 });
		const two = collapseShakeAt(fake({ 1: mid, 2: mid }), [1, 2], { x: 10, y: 1, z: 10 });
		expect(two).toBe(one);
		expect(one).toBe(COLLAPSE_SHAKE.max);
	});
	it('nothing with no building coming down', () => {
		expect(collapseShakeAt(fake({}), [], { x: 0, y: 0, z: 0 })).toBe(0);
	});
});
