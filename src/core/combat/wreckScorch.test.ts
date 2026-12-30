import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { castSurface, scorchSurfaces } from '../exhaust/scorch';
import { cityProxies } from '../city/biome';
import { groundSlabs, slabBoxes } from '../city/ground';
import { macrossCity } from '../city/levels';
import {
	clearWreckScorch,
	createWreckScorchPool,
	dropWreckScorch,
	keptWreckScorches,
	layWreckScorch,
	liveWreckScorches,
	RETIRE_SECONDS,
	RETIRING,
	SIZE_SPREAD,
	WRECK_SCORCH_CAP,
	WRECK_SCORCH_CAP_LOW_POWER,
	WRECK_SCORCH_SIZE,
	WRECK_SCORCH_STRIDE,
	wreckFade,
	wreckLanding,
	writeWreckScorches,
	type WreckScorch
} from './wreckScorch';

/** A street 200 m square, its top at y = 0. */
const street = box({ x: 0, y: -1, z: 0 }, { x: 100, y: 1, z: 100 });
/** A block 20 m square and 30 m tall on it, centred at x = 50. */
const block = box({ x: 50, y: 15, z: 0 }, { x: 10, y: 15, z: 10 });

/** Whether a point `u`, `v` metres off the mark's centre (along t, along n x t) is drawn. */
function drawn(m: WreckScorch, u: number, v: number): boolean {
	return Math.hypot(u, v) < m.size && u > m.u0 && u < m.u1 && v > m.v0 && v < m.v1;
}

/** World point `u`, `v` metres off the mark's centre in its face. */
function pointOf(m: WreckScorch, u: number, v: number) {
	const t = { x: m.tx, y: m.ty, z: m.tz };
	const n = { x: m.nx, y: m.ny, z: m.nz };
	const b = { x: n.y * t.z - n.z * t.y, y: n.z * t.x - n.x * t.z, z: n.x * t.y - n.y * t.x };
	return {
		x: m.x + t.x * u + b.x * v,
		y: m.y + t.y * u + b.y * v,
		z: m.z + t.z * u + b.z * v
	};
}

describe('where a wreck comes down (#788)', () => {
	it('lies flat on the street under where the foe died, and large', () => {
		const pool = createWreckScorchPool(8);
		const m = layWreckScorch(pool, scorchSurfaces([street]), { x: 0, y: 13, z: 5 }, 0)!;
		expect(m).not.toBeNull();
		expect(m.y).toBeCloseTo(0, 6);
		expect(m.ny).toBeCloseTo(1, 6);
		expect({ x: m.x, z: m.z }).toEqual({ x: 0, z: 5 });
		expect(m.size).toBeGreaterThanOrEqual(WRECK_SCORCH_SIZE * (1 - SIZE_SPREAD));
		expect(m.size).toBeLessThanOrEqual(WRECK_SCORCH_SIZE * (1 + SIZE_SPREAD));
		// The street is far wider than the mark: nothing of it is cut.
		for (const [u, v] of [
			[m.size, 0],
			[-m.size, 0],
			[0, m.size],
			[0, -m.size]
		] as const)
			expect(u >= m.u0 && u <= m.u1 && v >= m.v0 && v <= m.v1).toBe(true);
	});

	it('lands on a roof, and is cut at its edge so none hangs over the street', () => {
		const surfaces = scorchSurfaces([street, block]);
		// Killed 2 m in from the roof's edge at x = 40.
		const m = wreckLanding(surfaces, { x: 42, y: 45, z: 0 }, WRECK_SCORCH_SIZE)!;
		expect(m.y).toBeCloseTo(30, 6);
		for (let u = -m.size; u <= m.size; u += 0.5)
			for (let v = -m.size; v <= m.size; v += 0.5) {
				if (!drawn({ ...m, born: 0, retired: Infinity }, u, v)) continue;
				const p = pointOf({ ...m, born: 0, retired: Infinity }, u, v);
				expect(p.x).toBeGreaterThanOrEqual(40 - 1e-9);
				expect(p.x).toBeLessThanOrEqual(60 + 1e-9);
			}
	});

	it('carries on over an edge a flush face continues from (a sidewalk cut in strips)', () => {
		const a = box({ x: -5, y: 0.125, z: 0 }, { x: 5, y: 0.125, z: 3 });
		const b = box({ x: 5, y: 0.125, z: 0 }, { x: 5, y: 0.125, z: 3 });
		const m = wreckLanding(scorchSurfaces([street, a, b]), { x: -2, y: 10, z: 0 }, 6)!;
		expect(m.y).toBeCloseTo(0.25, 6);
		// Along x: the strip's edge at x = 0 is flush with the next strip, so no cut there.
		const along = Math.abs(m.tx) > 0.5 ? 'u' : 'v';
		const sign = Math.sign(along === 'u' ? m.tx : -m.tz);
		const reach = along === 'u' ? (sign > 0 ? m.u1 : -m.u0) : sign > 0 ? m.v1 : -m.v0;
		expect(reach).toBeGreaterThanOrEqual(6);
		// Across z: the kerb, 0.25 m down to the street, is a real edge: cut at 3 m.
		const across = along === 'u' ? [m.v0, m.v1] : [m.u0, m.u1];
		expect(Math.min(...across.map(Math.abs))).toBeCloseTo(3, 6);
	});

	it('leaves nothing with no face under it, or only a wall', () => {
		const surfaces = scorchSurfaces([block]);
		expect(wreckLanding(surfaces, { x: 0, y: 20, z: 0 }, 6)).toBeNull();
		const pool = createWreckScorchPool(4);
		expect(layWreckScorch(pool, surfaces, { x: 0, y: 20, z: 0 }, 0)).toBeNull();
		expect(pool.marks.length).toBe(0);
	});

	it('never floats in a real city: everywhere it draws is on, or under, something', () => {
		const layout = macrossCity(5);
		const slabs = groundSlabs(layout).flatMap((g) => slabBoxes(g));
		const surfaces = scorchSurfaces([...cityProxies(layout, [], { cars: false }), ...slabs]);
		const pool = createWreckScorchPool(64);
		// A seeded sample of kill points over the city, 13 m up (a Regult's body).
		let laid = 0;
		for (let i = 0; i < 16; i++) {
			const x = ((i * 0.618034) % 1) * 1200 - 600;
			const z = ((i * 0.754878) % 1) * 300 - 150;
			const m = layWreckScorch(pool, surfaces, { x, y: 13, z }, i);
			if (!m) continue;
			laid++;
			for (let u = -m.size; u <= m.size; u += 1.5)
				for (let v = -m.size; v <= m.size; v += 1.5) {
					if (!drawn(m, u, v)) continue;
					const p = pointOf(m, u, v);
					const hit = castSurface(
						surfaces,
						{ x: p.x, y: p.y + 0.5, z: p.z },
						{ x: 0, y: -1, z: 0 },
						5
					);
					expect(hit, `mark ${i} at ${u},${v}`).not.toBeNull();
					expect(hit!.point.y, `mark ${i} at ${u},${v}`).toBeGreaterThan(p.y - 0.05);
				}
		}
		expect(laid).toBeGreaterThan(10);
	});
});

describe('the pool (#788)', () => {
	const surfaces = scorchSurfaces([street]);
	const lay = (pool: ReturnType<typeof createWreckScorchPool>, i: number, now: number) =>
		layWreckScorch(pool, surfaces, { x: i * 15 - 90, y: 10, z: 0 }, now);

	it('is capped, low power keeping fewer, and a desktop has room for a run', () => {
		expect(WRECK_SCORCH_CAP_LOW_POWER).toBeLessThan(WRECK_SCORCH_CAP);
		expect(WRECK_SCORCH_CAP - RETIRING).toBeGreaterThanOrEqual(16);
	});

	it('keeps every mark for the run: no clock takes one away', () => {
		const pool = createWreckScorchPool(8);
		lay(pool, 0, 0);
		lay(pool, 1, 5);
		expect(liveWreckScorches(pool, 3600)).toBe(2);
		expect(wreckFade(pool.marks[0]!, 3600)).toBe(1);
	});

	it('once full, a new mark retires the oldest, which fades out rather than popping', () => {
		const pool = createWreckScorchPool(6);
		for (let i = 0; i < pool.keep; i++) lay(pool, i, i);
		expect(keptWreckScorches(pool)).toBe(pool.keep);
		const oldest = pool.marks[0]!;
		lay(pool, 10, 100);
		expect(keptWreckScorches(pool)).toBe(pool.keep);
		expect(oldest.retired).toBe(100);
		expect(wreckFade(oldest, 100)).toBe(1);
		expect(wreckFade(oldest, 100 + RETIRE_SECONDS / 2)).toBeGreaterThan(0);
		expect(wreckFade(oldest, 100 + RETIRE_SECONDS / 2)).toBeLessThan(1);
		expect(wreckFade(oldest, 100 + RETIRE_SECONDS)).toBe(0);
		// Still drawn while it fades: the old one and every kept one.
		expect(liveWreckScorches(pool, 101)).toBe(pool.keep + 1);
	});

	it('never holds more than its cap, however fast the kills come', () => {
		const pool = createWreckScorchPool(6);
		for (let i = 0; i < 40; i++) lay(pool, i % 12, i * 0.1);
		expect(pool.marks.length).toBe(6);
		expect(keptWreckScorches(pool)).toBe(pool.keep);
		const out = new Float32Array(6 * WRECK_SCORCH_STRIDE);
		expect(writeWreckScorches(pool, 4, out)).toBeLessThanOrEqual(6);
		// The newest is always among those kept.
		const newest = pool.marks.reduce((a, m) => (m.born > a.born ? m : a));
		expect(newest.retired).toBe(Infinity);
	});

	it('reuses a slot once its mark has faded out', () => {
		const pool = createWreckScorchPool(4);
		for (let i = 0; i < 10; i++) lay(pool, i, i * 10);
		expect(pool.marks.length).toBe(4);
		expect(liveWreckScorches(pool, 1000)).toBe(pool.keep);
	});

	it('drops the marks on a building coming down at once, and frees their slots', () => {
		const pool = createWreckScorchPool(4);
		lay(pool, 0, 0);
		lay(pool, 1, 0);
		expect(dropWreckScorch(pool, (m) => m.x < -80)).toBe(1);
		expect(liveWreckScorches(pool, 1)).toBe(1);
		expect(dropWreckScorch(pool, (m) => m.x < -80)).toBe(0);
	});

	it('a dropped mark is not written to be drawn (#3986)', () => {
		const pool = createWreckScorchPool(4);
		lay(pool, 0, 0);
		dropWreckScorch(pool, () => true);
		expect(writeWreckScorches(pool, 1, new Float32Array(4 * WRECK_SCORCH_STRIDE))).toBe(0);
	});

	it('writes each showing mark: centre and size, edge axis and fade, normal and birth, its face', () => {
		const pool = createWreckScorchPool(4);
		const m = lay(pool, 2, 7)!;
		const out = new Float32Array(4 * WRECK_SCORCH_STRIDE);
		expect(writeWreckScorches(pool, 6, out)).toBe(0); // not come down yet
		expect(writeWreckScorches(pool, 8, out)).toBe(1);
		expect(Array.from(out.slice(0, 16))).toEqual(
			[m.x, m.y, m.z, m.size, m.tx, m.ty, m.tz, 1, m.nx, m.ny, m.nz, 7, m.u0, m.u1, m.v0, m.v1].map(
				Math.fround
			)
		);
	});

	it('clears for a new run', () => {
		const pool = createWreckScorchPool(4);
		lay(pool, 0, 0);
		clearWreckScorch(pool);
		expect(pool.marks.length).toBe(0);
		expect(pool.laid).toBe(0);
	});
});
