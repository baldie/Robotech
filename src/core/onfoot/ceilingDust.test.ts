import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { fxShare } from '../city/fxBudget';
import { macrossCity } from '../city/levels';
import { interiorFor, LIFT, SLAB, STOREY } from '../city/interior';
import {
	CEILING_DUST,
	ceilingDustCapacity,
	createCeilingDust,
	dustSpots,
	pickCeilingDust,
	tricklesFor
} from './ceilingDust';

describe('ceiling dust (#806)', () => {
	it('is on by default (#986), with an off word', () => {
		expect(pickCeilingDust('')).toBe(true);
		expect(pickCeilingDust('?ceilingdust=on')).toBe(true);
		expect(pickCeilingDust('?ceilingdust=off')).toBe(false);
		expect(pickCeilingDust('?ceilingdust=0')).toBe(false);
	});

	it('is counted in the effects slice (#519): two triangles a puff', () => {
		for (const lowPower of [false, true])
			expect(2 * ceilingDustCapacity(lowPower)).toBeLessThanOrEqual(
				fxShare('ceilingDust', lowPower)
			);
		// Light on phones.
		expect(ceilingDustCapacity(true)).toBeLessThan(ceilingDustCapacity(false));
	});

	it('falls by the shake: none for a quiet building, a few wisps far off, more up close', () => {
		expect(tricklesFor(0, false)).toBe(0);
		expect(tricklesFor(CEILING_DUST.least * 0.9, false)).toBe(0);
		const far = tricklesFor(CEILING_DUST.least * 1.5, false);
		const near = tricklesFor(CEILING_DUST.full, false);
		expect(far).toBeGreaterThanOrEqual(1);
		expect(near).toBeGreaterThan(far);
		expect(tricklesFor(100, false)).toBe(near);
		expect(tricklesFor(100, true)).toBeLessThanOrEqual(near);
		expect(tricklesFor(100, true)).toBeGreaterThanOrEqual(1);
	});

	it('sifts a few short trickles that fall from the ceiling, then lets every puff go', () => {
		const dust = createCeilingDust({ lowPower: false, rnd: seeded(1) });
		const spots = [
			{ x: 0, y: 3, z: 0 },
			{ x: 2, y: 3, z: 0 }
		];
		expect(dust.busy).toBe(false);
		dust.sift(spots, 0);
		dust.step(0.016, 0.016);
		expect(dust.busy).toBe(true);
		const born = dust.system.liveCount;
		expect(born).toBe(spots.length * CEILING_DUST.perTrickle.desktop);
		expect(born).toBeLessThanOrEqual(dust.capacity);
		// Short: all gone within a few seconds.
		for (let t = 0.032; t < 6; t += 0.1) dust.step(t, 0.1);
		expect(dust.system.liveCount).toBe(0);
		expect(dust.busy).toBe(false);
	});

	it('never holds more than its pool, however hard the building shakes', () => {
		const dust = createCeilingDust({ lowPower: true, rnd: seeded(2) });
		const spots = Array.from({ length: 10 }, (_, i) => ({ x: i, y: 3, z: 0 }));
		for (let t = 0; t < 2; t += 0.1) {
			dust.sift(spots, t);
			dust.step(t, 0.1);
			expect(dust.system.liveCount).toBeLessThanOrEqual(ceilingDustCapacity(true));
		}
		dust.reset();
		expect(dust.busy).toBe(false);
	});

	it('lays its spots under the ceiling of the pilot’s storey, ahead of them, only indoors', () => {
		const layout = macrossCity(3);
		const id = layout.buildings.findIndex(
			(b) => b.parts[0]!.y0 === 0 && b.parts[0]!.y1 > 2 * STOREY
		);
		expect(id).toBeGreaterThanOrEqual(0);
		const p = layout.buildings[id]!.parts[0]!;
		const feet = { x: (p.x0 + p.x1) / 2, y: LIFT, z: (p.z0 + p.z1) / 2 };
		const facing = 0.4;
		const spots = dustSpots(layout, feet, facing, 3, seeded(1));
		expect(spots).toHaveLength(3);
		for (const s of spots) {
			expect(s.y).toBeCloseTo(STOREY + LIFT - SLAB - CEILING_DUST.spots.under, 5);
			const d = Math.hypot(s.x - feet.x, s.z - feet.z);
			expect(d).toBeLessThanOrEqual(CEILING_DUST.spots.far + 1e-6);
			// Ahead: never behind the pilot (unless a wall pushed it in).
			const ahead = (s.x - feet.x) * Math.cos(facing) + (s.z - feet.z) * Math.sin(facing);
			expect(ahead).toBeGreaterThan(-0.5);
		}
		// Out on the street, or no shake: none.
		expect(dustSpots(layout, { x: p.x0 - 5, y: 0.3, z: p.z0 - 5 }, 0, 3, seeded(1))).toEqual([]);
		expect(dustSpots(layout, feet, facing, 0, seeded(1))).toEqual([]);
		// On the roof: none.
		expect(dustSpots(layout, { ...feet, y: p.y1 + 0.01 }, facing, 3, seeded(1))).toEqual([]);
	});

	it('sits under the floor’s own ceiling when the inside is held: a tall lobby’s too, never over a well', () => {
		const layout = macrossCity(7);
		let checked = 0;
		for (let id = 0; id < layout.buildings.length && checked < 6; id++) {
			const inside = interiorFor(layout, id);
			const floor = inside.floors[0]!;
			const part = layout.buildings[id]!.parts[floor.part]!;
			const feet = { x: (part.x0 + part.x1) / 2, y: floor.y, z: (part.z0 + part.z1) / 2 };
			const spots = dustSpots(layout, feet, 1, 4, seeded(id), () => inside);
			if (!spots.length) continue;
			checked++;
			for (const s of spots) {
				expect(s.y).toBeLessThanOrEqual(floor.ceiling);
				expect(s.y).toBeGreaterThan(floor.y + 2);
				for (const h of [
					floor.ceilingHole,
					...inside.wells.filter((w) => w.lower === 0).map((w) => w.hole)
				])
					if (h) expect(s.x >= h.x0 && s.x <= h.x1 && s.z >= h.z0 && s.z <= h.z1).toBe(false);
			}
		}
		expect(checked).toBeGreaterThan(0);
	});
});
