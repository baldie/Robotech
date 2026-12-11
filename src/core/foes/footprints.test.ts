import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { scorchSurfaces } from '../exhaust/scorch';
import type { Lead, Walker } from '../guide/lead';
import type { Quat } from '../math';
import { GAIT, PODS } from './pods';
import { POD_WALK } from './podGait';
import {
	clearFootprints,
	createFootprintPool,
	dropFootprints,
	FEET,
	FOOTPRINT_CAP,
	FOOTPRINT_CAP_LOW_POWER,
	FOOTPRINT_STRIDE,
	footfalls,
	foeFootfalls,
	footprintFade,
	FADE_SECONDS,
	HOLD_SECONDS,
	layFootprint,
	liveFootprints,
	pickFootprints,
	RETIRE_SECONDS,
	RETIRING,
	writeFootprints,
	type Footfall
} from './footprints';

// A street (top at y 0), a kerb's sidewalk 0.15 m up beside it from x 20, and a roof.
const street = box({ x: 0, y: -1, z: 0 }, { x: 200, y: 1, z: 200 });
const sidewalk = box({ x: 30, y: 0.075, z: 0 }, { x: 10, y: 0.075, z: 200 });
const roof = box({ x: -100, y: 20, z: 0 }, { x: 10, y: 20, z: 10 });
const surfaces = scorchSurfaces([street, sidewalk, roof]);

const yawQuat = (yaw: number): Quat => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });

function walker(stride: number, grounded = true, extra: Partial<Walker> = {}): Walker {
	return { stand: 13, grounded, stride, hopMs: 1000, ...extra };
}

function lead(x: number, z: number, w: Walker | null, yaw = 0, extra: Partial<Lead> = {}): Lead {
	const position = { x, y: w?.stand ?? 13, z };
	return {
		travelled: 0,
		position,
		before: position,
		orientation: yawQuat(yaw),
		moving: true,
		health: { hits: 0, max: 1 } as unknown as Lead['health'],
		role: 'tactical',
		walker: w,
		...extra
	};
}

const fall = (x: number, z: number, extra: Partial<Footfall> = {}): Footfall => ({
	x,
	z,
	top: 13,
	drop: 17,
	yaw: 0,
	side: 0,
	shape: 0,
	half: 2.5,
	...extra
});

describe('a walking pod’s footfalls (#839)', () => {
	it('puts a foot down each time its stride passes a step, sides in turn', () => {
		const step = GAIT.stride;
		// Side A lands on even steps, side B on odd (core/foes/podGait legPhase).
		const a = footfalls(lead(0, 0, walker(step - 1)), lead(0, 1, walker(step * 2 + 0.5)), 'regult');
		expect(a.map((f) => f.side)).toEqual([1, 0]);
		const b = footfalls(
			lead(0, 0, walker(step * 2 - 0.5)),
			lead(0, 1, walker(step * 2 + 0.5)),
			'regult'
		);
		expect(b.map((f) => f.side)).toEqual([0]);
	});

	it('leaves none between steps, none in the air, none hovering, none for a foe that flies', () => {
		expect(footfalls(lead(0, 0, walker(1)), lead(0, 1, walker(2)), 'regult')).toEqual([]);
		expect(
			footfalls(lead(0, 0, walker(8, false)), lead(0, 1, walker(10, false)), 'regult')
		).toEqual([]);
		expect(
			footfalls(lead(0, 0, walker(8)), lead(0, 1, walker(10, true, { hovering: true })), 'glaug')
		).toEqual([]);
		expect(footfalls(lead(0, 0, null), lead(0, 1, null), 'queadluun')).toEqual([]);
	});

	it('sets both feet down when it lands from a jump or a drop', () => {
		const out = footfalls(lead(0, 0, walker(8, false)), lead(0, 0, walker(8, true)), 'regult');
		expect(out.map((f) => f.side).sort()).toEqual([0, 1]);
		// Either side of it, the same distance out.
		expect(out[0]!.x).toBeCloseTo(-out[1]!.x, 6);
	});

	it('lands a foot where the foot came down: to its side, ahead, backed off by the ground walked since', () => {
		const step = GAIT.stride;
		const v = { velocity: { x: 0, y: 0, z: 10 } };
		const before = lead(0, 0, walker(step * 2 - 0.5));
		const after = lead(0, 10, walker(step * 2 + 1), 0, {
			roam: v as unknown as NonNullable<Lead['roam']>
		});
		const [f] = footfalls(before, after, 'regult');
		const foot = FEET.regult!;
		// Full gait: the foot reaches duty x step ahead of its rest place.
		const ahead = foot.z + POD_WALK.duty * step;
		expect(Math.abs(f!.x)).toBeCloseTo(foot.x, 6);
		expect(f!.z).toBeCloseTo(10 - 1 + ahead, 6);
		expect(f!.yaw).toBeCloseTo(0, 6);
	});

	it('turns with the pod', () => {
		const step = GAIT.stride;
		const [f] = footfalls(
			lead(0, 0, walker(step - 0.1), Math.PI / 2),
			lead(0, 0, walker(step), Math.PI / 2),
			'regult'
		);
		// Facing +x, its feet are out along z and ahead along x.
		expect(Math.abs(f!.z)).toBeCloseTo(FEET.regult!.x, 6);
		expect(f!.yaw).toBeCloseTo(Math.PI / 2, 6);
	});

	it('reads every walker of the wave, the lead and each escort, by its slot', () => {
		const step = GAIT.stride;
		const prev = {
			lead: lead(0, 0, walker(step - 0.5)),
			waves: { escorts: [lead(50, 0, walker(1)), lead(90, 0, walker(step - 0.2))] }
		};
		const next = {
			lead: lead(0, 1, walker(step + 0.5)),
			waves: { escorts: [lead(50, 1, walker(2)), lead(90, 1, walker(step + 0.2))] }
		};
		const out = foeFootfalls(prev, next, PODS);
		expect(out).toHaveLength(2);
		expect(out.some((f) => f.x > 80)).toBe(true);
		// A slot holding a different foe now (a new wave): no print from the jump between them.
		const moved = { ...next, lead: lead(500, 0, walker(step + 0.5)) };
		expect(foeFootfalls(prev, moved, PODS)).toHaveLength(1);
		// No pods: nothing walks.
		expect(foeFootfalls(prev, next, null)).toEqual([]);
	});
});

describe('the prints in the street (#839)', () => {
	it('lies flat on the street under the foot, along the pod’s heading', () => {
		const pool = createFootprintPool(RETIRING + 8);
		const p = layFootprint(pool, surfaces, fall(0, 0, { yaw: Math.PI / 2 }), 3)!;
		expect(p.y).toBeCloseTo(0, 6);
		expect(p.ny).toBeCloseTo(1, 6);
		expect(p.tx).toBeCloseTo(1, 6);
		expect(p.tz).toBeCloseTo(0, 6);
		expect(p.born).toBe(3);
	});

	it('lands on a roof too', () => {
		const pool = createFootprintPool(RETIRING + 8);
		const p = layFootprint(pool, surfaces, fall(-100, 0, { top: 53, drop: 17 }), 0)!;
		expect(p.y).toBeCloseTo(40, 6);
	});

	it('never hangs over a kerb or a roof’s edge: a print that would is not laid', () => {
		const pool = createFootprintPool(RETIRING + 8);
		expect(layFootprint(pool, surfaces, fall(20.5, 0), 0)).toBeNull();
		expect(layFootprint(pool, surfaces, fall(-91, 0, { top: 53 }), 0)).toBeNull();
		// Wholly on the sidewalk: laid, on its top.
		expect(layFootprint(pool, surfaces, fall(30, 0), 0)!.y).toBeCloseTo(0.15, 6);
		expect(pool.prints).toHaveLength(1);
	});

	it('marks which foot and whose: the shape, mirrored for side B', () => {
		const pool = createFootprintPool(RETIRING + 8);
		const a = layFootprint(pool, surfaces, fall(0, 0, { side: 0, shape: 0 }), 0)!;
		const b = layFootprint(pool, surfaces, fall(0, 10, { side: 1, shape: 1 }), 0)!;
		expect(a.code).toBe(1);
		expect(b.code).toBe(-2);
	});

	it('holds, then fades out over time', () => {
		const pool = createFootprintPool(RETIRING + 8);
		const p = layFootprint(pool, surfaces, fall(0, 0), 0)!;
		expect(footprintFade(p, HOLD_SECONDS)).toBe(1);
		const mid = footprintFade(p, HOLD_SECONDS + FADE_SECONDS / 2);
		expect(mid).toBeGreaterThan(0);
		expect(mid).toBeLessThan(1);
		expect(footprintFade(p, HOLD_SECONDS + FADE_SECONDS)).toBe(0);
		expect(liveFootprints(pool, HOLD_SECONDS + FADE_SECONDS + 1)).toBe(0);
	});

	it('when the pool is full the oldest fades early, and its slot goes to the next', () => {
		const cap = RETIRING + 4;
		const pool = createFootprintPool(cap);
		for (let i = 0; i < cap - RETIRING; i++) layFootprint(pool, surfaces, fall(0, i * 10), i * 0.1);
		const oldest = pool.prints[0]!;
		expect(oldest.retired).toBe(Infinity);
		layFootprint(pool, surfaces, fall(-50, 0), 1);
		expect(oldest.retired).toBe(1);
		expect(footprintFade(oldest, 1 + RETIRE_SECONDS)).toBe(0);
		// Well past: every slot taken, the retired ones reused, never more than the cap.
		for (let i = 0; i < 40; i++) layFootprint(pool, surfaces, fall(-50, 40 + i * 4), 2 + i);
		expect(pool.prints.length).toBeLessThanOrEqual(cap);
	});

	it('goes with a building that comes down, and with a new run', () => {
		const pool = createFootprintPool(RETIRING + 8);
		layFootprint(pool, surfaces, fall(-100, 0, { top: 53 }), 0);
		layFootprint(pool, surfaces, fall(0, 0), 0);
		expect(dropFootprints(pool, (p) => p.y > 10)).toBe(1);
		expect(liveFootprints(pool, 0)).toBe(1);
		clearFootprints(pool);
		expect(pool.prints).toHaveLength(0);
	});

	it('writes what shows into one instance buffer', () => {
		const pool = createFootprintPool(RETIRING + 8);
		layFootprint(pool, surfaces, fall(0, 0), 0);
		layFootprint(pool, surfaces, fall(10, 0, { side: 1 }), 0);
		const out = new Float32Array(4 * FOOTPRINT_STRIDE);
		expect(writeFootprints(pool, 1, out)).toBe(2);
		expect(out[3]).toBeCloseTo(2.5, 5);
		expect(out[7]).toBe(1);
		expect(out[11]).toBe(1);
		expect(out[FOOTPRINT_STRIDE + 11]).toBe(-1);
		expect(writeFootprints(pool, HOLD_SECONDS + FADE_SECONDS + 1, out)).toBe(0);
	});

	it('caps the pool lower on low power, and stays on unless ?footprints=off', () => {
		expect(FOOTPRINT_CAP_LOW_POWER).toBeLessThan(FOOTPRINT_CAP);
		expect(pickFootprints('')).toBe(true);
		expect(pickFootprints('?footprints=off')).toBe(false);
		expect(pickFootprints('?footprints=0')).toBe(false);
	});
});
