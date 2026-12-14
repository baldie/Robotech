import { describe, expect, it } from 'vitest';
import { shelterOf, type RoamWorld } from '../guide/roam';
import { MUFFLE, MUFFLE_TAU, muffleMix, landsOn, pickMuffle } from './muffle';

/** Two buildings side by side, in one 64 m cell of the roam brain's grid: one 20 m tall, one 8 m. */
const world = {
	xs: [],
	xw: [],
	zs: [],
	zw: [],
	seed: 1,
	buildings: [
		{ lot: { x0: 0, x1: 20, z0: 0, z1: 20 }, top: 20, boxes: [] },
		{ lot: { x0: 30, x1: 50, z0: 0, z1: 20 }, top: 8, boxes: [] }
	],
	grid: new Map([[1024 * 4096 + 1024, [0, 1]]])
} as unknown as RoamWorld;

describe('muffled indoors (#719)', () => {
	it('is an experiment, off unless ?muffle=on', () => {
		// Standard since #919: on by default, off with the kill switch.
		expect(pickMuffle('')).toBe(true);
		expect(pickMuffle('?muffle=on')).toBe(true);
		expect(pickMuffle('?muffle=1')).toBe(true);
		expect(pickMuffle('?muffle=off')).toBe(false);
		expect(pickMuffle('?muffle= OFF ')).toBe(false);
	});

	it('finds the building a pilot is under the roof of, as the roam brain does', () => {
		expect(shelterOf(world, { x: 10, y: 1, z: 10 })).toBe(0);
		expect(shelterOf(world, { x: 40, y: 1, z: 10 })).toBe(1);
		// On the street between them, on a roof, at the very edge of the lot: outside.
		expect(shelterOf(world, { x: 25, y: 0, z: 10 })).toBe(-1);
		expect(shelterOf(world, { x: 40, y: 7.5, z: 10 })).toBe(-1);
		expect(shelterOf(world, { x: 0.2, y: 1, z: 10 })).toBe(-1);
	});

	it('takes a hit on the walls or roof of a building as on it, and not the street beside', () => {
		const b = world.buildings[1]!;
		expect(landsOn(b, { x: 30, y: 3, z: 10 })).toBe(true);
		expect(landsOn(b, { x: 40, y: 8, z: 10 })).toBe(true);
		expect(landsOn(b, { x: 25, y: 3, z: 10 })).toBe(false);
		expect(landsOn(b, { x: 40, y: 12, z: 10 })).toBe(false);
	});

	it('is the open street outdoors: all dry, none through the walls', () => {
		expect(muffleMix(false)).toEqual({ dry: 1, wet: 0 });
	});

	it('indoors is all through the walls, a few dB down', () => {
		const mix = muffleMix(true);
		expect(mix.dry).toBe(0);
		expect(mix.wet).toBeCloseTo(10 ** (MUFFLE.trimDb / 20));
		expect(MUFFLE.trimDb).toBeLessThan(0);
		expect(MUFFLE.trimDb).toBeGreaterThan(-8);
	});

	it('cuts the outside around 600-900 Hz, and glides in about a quarter second', () => {
		expect(MUFFLE.cutoffHz).toBeGreaterThanOrEqual(600);
		expect(MUFFLE.cutoffHz).toBeLessThanOrEqual(900);
		expect(MUFFLE.glideS).toBeCloseTo(0.25);
		expect(1 - Math.exp(-MUFFLE.glideS / MUFFLE_TAU)).toBeGreaterThan(0.94);
	});

	it('lands a hit on the pilot’s own building heavier in the low end', () => {
		expect(MUFFLE.thumpDb).toBeGreaterThan(0);
		expect(MUFFLE.thumpHz).toBeLessThan(MUFFLE.cutoffHz);
	});
});
