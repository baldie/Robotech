import { EXPERIMENTS } from '../experiments';
import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { scorchSurfaces } from '../exhaust/scorch';
import {
	clearCracks,
	crackFade,
	crackFeet,
	crackReveal,
	crackScale,
	CRACK_CAP,
	CRACK_CAP_LOW_POWER,
	CRACK_SIZE,
	CRACK_STRIDE,
	createCrackPool,
	dropCracks,
	FOOT_SPREAD,
	hopLanding,
	liveCracks,
	pickHopCracks,
	SPREAD_SECONDS,
	writeCracks
} from './hopCracks';

const concrete = () => 'concrete' as const;
const grass = () => 'grass' as const;
// A street (top at y 0) and a low roof (top at y 12), a 20 m square block at x 50.
const street = box({ x: 0, y: -1, z: 0 }, { x: 200, y: 1, z: 200 });
const roof = box({ x: 50, y: 6, z: 0 }, { x: 10, y: 6, z: 10 });
const surfaces = scorchSurfaces([street, roof]);
// Facing +z, so its right is -x... any unit vector across its heading will do.
const right = { x: 1, y: 0, z: 0 };
const FOOT = 11.37;
const standing = (x: number, sole: number) => ({ x, y: sole + FOOT, z: 0 });

describe('which landings crack the ground (#804)', () => {
	it('the hop only: from the push off to the next landing', () => {
		let s = hopLanding(false, { hopped: true, landed: null }, true);
		expect(s).toEqual({ airborne: true, cracks: false });
		s = hopLanding(s.airborne, { landed: null }, true);
		expect(s).toEqual({ airborne: true, cracks: false });
		s = hopLanding(s.airborne, { landed: 14 }, true);
		expect(s).toEqual({ airborne: false, cracks: true });
	});

	it('cracks even a soft landing: a hop onto a roof comes down near its peak', () => {
		const s = hopLanding(true, { landed: 0.4 }, true);
		expect(s.cracks).toBe(true);
	});

	it('not a fall off a roof, nor a step, without a hop first', () => {
		expect(hopLanding(false, { landed: 15 }, true).cracks).toBe(false);
		expect(hopLanding(false, { landed: null }, true).cracks).toBe(false);
	});

	it('forgets the hop once it is no longer a Battloid', () => {
		expect(hopLanding(true, { landed: null }, false)).toEqual({ airborne: false, cracks: false });
		expect(hopLanding(true, { landed: 15 }, false).cracks).toBe(false);
	});
});

describe('a hop landing cracks under each foot (#804)', () => {
	it('lays two marks on the street, one under each foot, lying flat', () => {
		const pool = createCrackPool(CRACK_CAP);
		const n = crackFeet(pool, surfaces, standing(0, 0), FOOT, right, 15, 3, concrete);
		expect(n).toBe(2);
		const xs = pool.marks.map((m) => m.x).sort((a, b) => a - b);
		expect(xs[0]).toBeCloseTo(-FOOT_SPREAD, 5);
		expect(xs[1]).toBeCloseTo(FOOT_SPREAD, 5);
		for (const m of pool.marks) {
			expect(m.y).toBeCloseTo(0, 5);
			expect(m.ny).toBeCloseTo(1, 5);
			expect(m.born).toBe(3);
			expect(m.size).toBeCloseTo(CRACK_SIZE * crackScale(15), 5);
		}
		// Each turned its own way.
		expect(pool.marks[0]!.seed).not.toBe(pool.marks[1]!.seed);
	});

	it('cracks a roof the same way, and keeps the marks on it', () => {
		const pool = createCrackPool(CRACK_CAP);
		// By the roof's edge (x 40..60): the left foot's mark slides in rather than hang over the air.
		expect(crackFeet(pool, surfaces, standing(43, 12), FOOT, right, 2, 0, concrete)).toBe(2);
		for (const m of pool.marks) {
			expect(m.y).toBeCloseTo(12, 5);
			expect(m.x - m.size).toBeGreaterThanOrEqual(40 - 1e-6);
		}
	});

	it('leaves grass alone: concrete cracks, turf does not', () => {
		const pool = createCrackPool(CRACK_CAP);
		expect(crackFeet(pool, surfaces, standing(0, 0), FOOT, right, 15, 0, grass)).toBe(0);
		expect(pool.marks).toHaveLength(0);
	});

	it('leaves nothing with no ground under its feet', () => {
		const pool = createCrackPool(CRACK_CAP);
		expect(crackFeet(pool, surfaces, standing(500, 0), FOOT, right, 15, 0, concrete)).toBe(0);
	});

	it('is bigger the harder it lands, never under its least', () => {
		expect(crackScale(0)).toBeGreaterThan(0.6);
		expect(crackScale(0)).toBeLessThan(crackScale(8));
		expect(crackScale(8)).toBeLessThan(crackScale(15));
		expect(crackScale(40)).toBe(1);
	});
});

describe('the cracks stay (#804)', () => {
	it('hold for the run: no clock fades them', () => {
		const pool = createCrackPool(CRACK_CAP);
		crackFeet(pool, surfaces, standing(0, 0), FOOT, right, 15, 0, concrete);
		expect(liveCracks(pool, 1)).toBe(2);
		expect(liveCracks(pool, 3600)).toBe(2);
	});

	it('spread out from the foot in a blink, then hold', () => {
		expect(crackReveal(-0.1)).toBe(0);
		expect(crackReveal(0)).toBe(0);
		expect(crackReveal(SPREAD_SECONDS / 2)).toBeGreaterThan(0);
		expect(crackReveal(SPREAD_SECONDS / 2)).toBeLessThan(1);
		expect(crackReveal(SPREAD_SECONDS)).toBe(1);
		expect(crackReveal(1000)).toBe(1);
	});

	it('keep the last few landings: with the ring full, the oldest fade ahead of the next', () => {
		const pool = createCrackPool(8);
		for (let i = 0; i < 4; i++)
			crackFeet(pool, surfaces, standing(i * 20 - 60, 0), FOOT, right, 15, i, concrete);
		expect(pool.marks).toHaveLength(8);
		// The slot the next landing takes is already gone; the newest show whole.
		expect(crackFade(pool, pool.head)).toBe(0);
		expect(crackFade(pool, (pool.head + 7) % 8)).toBe(1);
		crackFeet(pool, surfaces, standing(60, 0), FOOT, right, 15, 9, concrete);
		expect(pool.marks).toHaveLength(8);
		expect(pool.marks.filter((m) => m.born === 9)).toHaveLength(2);
	});

	it('go with a building that comes down, and with a new run', () => {
		const pool = createCrackPool(CRACK_CAP);
		crackFeet(pool, surfaces, standing(0, 0), FOOT, right, 15, 0, concrete);
		crackFeet(pool, surfaces, standing(50, 12), FOOT, right, 2, 0, concrete);
		expect(dropCracks(pool, (m) => m.y > 6)).toBe(2);
		expect(liveCracks(pool, 1)).toBe(2);
		clearCracks(pool);
		expect(liveCracks(pool, 1)).toBe(0);
	});
});

describe('the cracks to the GPU (#804)', () => {
	it('writes centre and size, normal and seed, birth and fade', () => {
		const pool = createCrackPool(CRACK_CAP);
		crackFeet(pool, surfaces, standing(0, 0), FOOT, right, 15, 2, concrete);
		const out = new Float32Array(CRACK_CAP * CRACK_STRIDE);
		expect(writeCracks(pool, out)).toBe(2);
		const m = pool.marks[0]!;
		expect(Array.from(out.slice(0, 11))).toEqual(
			[m.x, m.y, m.z, m.size, m.nx, m.ny, m.nz, m.seed, 2, 1, 0].map(Math.fround)
		);
	});

	it('leaves out a mark gone with its building', () => {
		const pool = createCrackPool(CRACK_CAP);
		crackFeet(pool, surfaces, standing(0, 0), FOOT, right, 15, 0, concrete);
		dropCracks(pool, () => true);
		expect(writeCracks(pool, new Float32Array(CRACK_CAP * CRACK_STRIDE))).toBe(0);
	});

	it('keeps fewer on low power', () => {
		expect(CRACK_CAP_LOW_POWER).toBeLessThan(CRACK_CAP);
	});
});

describe('Hop cracks (#804), standard since #1176', () => {
	it('is on unless the link says off', () => {
		expect(pickHopCracks('')).toBe(true);
		expect(pickHopCracks('?hopcracks=on')).toBe(true);
		expect(pickHopCracks('?hopcracks=off')).toBe(false);
		expect(pickHopCracks('?hopcracks=OFF')).toBe(false);
		expect(pickHopCracks('?hopcracks=0')).toBe(false);
	});

	it('is no longer an Experimental entry', () => {
		expect(EXPERIMENTS.find((e) => e.param === 'hopcracks')).toBeUndefined();
	});
});
