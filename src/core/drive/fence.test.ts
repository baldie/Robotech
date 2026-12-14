import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import { citySim } from '../city/simCity';
import { drivingStock } from '../net/cityRules';
import { defaultGrazeTuning as GRAZE } from '../collision/graze';
import { STEP_MS } from '../loop';
import type { FootSurroundings } from '../onfoot/exit';
import { drivableCars, DRIVE, STILL, stepDrive, type Drive } from './drive';
import { driveFence, fencedAt, fenceWorld, type FenceRect } from './fence';

const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
const open: FootSurroundings = { near: () => [street] };
// A park's lawn ahead of the car, 20 m on, under the kerb step: it would drive straight up it.
const lawn: FenceRect = { kind: 'lawn', x0: -20, x1: 20, z0: 20, z1: 60, y0: 0, y1: 4.6 };
const car = { hw: 0.9, hd: 2.2, h: 1.5 };
const start: Drive = {
	id: 0,
	cls: 'car',
	x: 0,
	y: 0,
	z: 0,
	heading: 0,
	health: DRIVE.classes.car.health,
	dead: false,
	vx: 0,
	vz: 0,
	vy: 0,
	steer: 0,
	seat: 'driver',
	roll: 0,
	pitch: 0,
	gas: 0,
	boost: 0
};

describe('streets and sidewalks only (#810)', () => {
	it('keeps the car off a lawn, softly: no harm and no bump', () => {
		const fence = fenceWorld([lawn]);
		let d = start;
		let bumps = 0;
		for (let i = 0; i < 300; i++) {
			const s = stepDrive(d, car, { ...STILL, forward: 1 }, open, STEP_MS, DRIVE, fence);
			if (s.event.bump) bumps++;
			d = s.drive;
		}
		expect(d.z + car.hd).toBeLessThanOrEqual(lawn.z0 + 0.05);
		expect(d.health).toBe(start.health);
		expect(bumps).toBe(0);
		// Without the fence it drives straight on over the grass.
		let free = start;
		for (let i = 0; i < 300; i++)
			free = stepDrive(free, car, { ...STILL, forward: 1 }, open, STEP_MS).drive;
		expect(free.z).toBeGreaterThan(lawn.z0 + 10);
	});

	it('slides along a fence when it meets it at an angle', () => {
		const fence = fenceWorld([{ ...lawn, x1: 400 }]);
		let d: Drive = { ...start, heading: 0.6, vx: 10 * Math.sin(0.6), vz: 10 * Math.cos(0.6) };
		for (let i = 0; i < 240; i++)
			d = stepDrive(d, car, { ...STILL, forward: 1 }, open, STEP_MS, DRIVE, fence).drive;
		expect(d.z + car.hw).toBeLessThan(lawn.z0 + 0.05);
		expect(d.x).toBeGreaterThan(30);
	});

	it('finds fences by plan and height, near a point only', () => {
		expect(fencedAt([lawn], 0, 30, 0)).toBe(lawn);
		expect(fencedAt([lawn], 0, 10, 0)).toBeNull();
		// A car on a bridge high over the park is not on it.
		expect(fencedAt([lawn], 0, 30, 12)).toBeNull();
		const world = fenceWorld([lawn]);
		expect(world.near(0, 18, 3, -1, 2)).toHaveLength(1);
		expect(world.near(0, -50, 3, -1, 2)).toHaveLength(0);
		expect(world.near(0, 30, 3, 20, 22)).toHaveLength(0);
	});

	describe('in the city (seed 5)', () => {
		const sim = citySim('?biome=city&cityseed=5', 5, { lowPower: true, graze: GRAZE });
		const fence = driveFence(sim.layout);

		it('fences the lawns, the stairs and the buildings, never a road ramp', () => {
			const kinds = new Set(fence.map((f) => f.kind));
			expect(kinds).toEqual(new Set(['lawn', 'stairs', 'building']));
			for (const r of sim.layout.levels?.ramps ?? [])
				if (r.kind === 'road')
					expect(fencedAt(fence, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, r.y0)).not.toEqual(
						expect.objectContaining({ kind: 'stairs' })
					);
		});

		it('parks no drivable car on a fence', () => {
			const inside = drivableCars(drivingStock(sim)).filter((c) => fencedAt(fence, c.x, c.z, c.y));
			expect(inside.map((c) => `${c.id} ${c.item} at ${c.x.toFixed(1)},${c.z.toFixed(1)}`)).toEqual(
				[]
			);
		});
	});
});
