import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { scorchSurfaces } from '../exhaust/scorch';
import { cityProxies } from '../city/biome';
import { macrossCity } from '../city/levels';
import { onBuilding } from '../city/ruin';
import {
	clearHoles,
	createHolePool,
	dropHoles,
	HOLE_CAP,
	HOLE_CAP_LOW_POWER,
	HOLE_LIFE,
	HOLE_SIZE,
	HOLE_STRIDE,
	holeKind,
	holeLook,
	holeSurface,
	layHole,
	layHoles,
	liveHoles,
	pickBulletHoles,
	pushHole,
	ringFade,
	SCATTER,
	writeHoles
} from './holes';

const concrete = () => 'concrete' as const;
const grass = () => 'grass' as const;
// A street (top at y 0) and a building standing on it, its wall facing -z at z 20.
const street = box({ x: 0, y: -1, z: 0 }, { x: 200, y: 1, z: 200 });
const building = box({ x: 0, y: 15, z: 30 }, { x: 10, y: 15, z: 10 });
const surfaces = scorchSurfaces([street, building]);
const mark = (x: number, born = 0) => ({
	x,
	y: 0,
	z: 0,
	nx: 0,
	ny: 1,
	nz: 0,
	size: 0.5,
	born,
	kind: 'hole' as const
});

describe('the surface a round strikes (#483)', () => {
	it('is a wall facing sideways or down, grass where the ground is, else hard ground', () => {
		const at = { x: 0, y: 0, z: 0 };
		expect(holeSurface({ x: 0, y: 0, z: -1 }, at, grass)).toBe('wall');
		expect(holeSurface({ x: 0, y: -1, z: 0 }, at, grass)).toBe('wall');
		expect(holeSurface({ x: 0, y: 1, z: 0 }, at, grass)).toBe('grass');
		expect(holeSurface({ x: 0, y: 1, z: 0 }, at, concrete)).toBe('ground');
	});

	it('leaves a hole in concrete, walls and roofs, a scuff in grass', () => {
		expect(holeKind('ground')).toBe('hole');
		expect(holeKind('wall')).toBe('hole');
		expect(holeKind('grass')).toBe('scuff');
	});

	it('lays a hole on the wall a level round hits, facing out of it, near where it landed', () => {
		const pool = createHolePool(8);
		const h = layHole(pool, surfaces, { x: 0, y: 6, z: -50 }, { x: 0, y: 6, z: 20 }, 0, grass);
		expect(h).not.toBeNull();
		expect(h!.kind).toBe('hole');
		expect(h!.nz).toBeCloseTo(-1, 6);
		expect(h!.z).toBeCloseTo(20, 6);
		expect(Math.hypot(h!.x, h!.y - 6)).toBeLessThanOrEqual(SCATTER + 1e-6);
	});

	it('lays a scuff on a lawn, a hole on the street, from a round coming down', () => {
		const from = { x: 0, y: 30, z: -30 };
		const to = { x: 0, y: 0, z: 0 };
		const a = layHole(createHolePool(8), surfaces, from, to, 0, grass);
		const b = layHole(createHolePool(8), surfaces, from, to, 0, concrete);
		expect(a!.kind).toBe('scuff');
		expect(a!.size).toBeCloseTo(HOLE_SIZE.scuff, 6);
		expect(a!.ny).toBeCloseTo(1, 6);
		expect(b!.kind).toBe('hole');
	});

	it('lays nothing where no face is where the round landed (a car, the air)', () => {
		const pool = createHolePool(8);
		expect(layHole(pool, surfaces, { x: 0, y: 6, z: -50 }, { x: 0, y: 6, z: 0 }, 0, grass)).toBe(
			null
		);
		expect(pool.marks).toHaveLength(0);
	});

	it('marks the sidewalk a round lands under, on its top', () => {
		// A kerb-high slab over the street, as core/city/ground lays the paving.
		const paving = box({ x: 50, y: 0.125, z: 0 }, { x: 10, y: 0.125, z: 10 });
		const withPaving = scorchSurfaces([street, paving]);
		const h = layHole(
			createHolePool(8),
			withPaving,
			{ x: 30, y: 10, z: 0 },
			{ x: 50, y: 0, z: 0 },
			0,
			concrete
		);
		expect(h!.y).toBeCloseTo(0.25, 6);
		expect(h!.ny).toBeCloseTo(1, 6);
	});

	it('keeps a hole on its face by a roof edge', () => {
		const pool = createHolePool(64);
		for (let i = 0; i < 64; i++)
			layHole(pool, surfaces, { x: 9.9, y: 60, z: 29.9 }, { x: 9.9, y: 30, z: 29.9 }, 0, concrete);
		for (const h of pool.marks) {
			expect(h.y).toBeCloseTo(30, 6);
			expect(h.x + h.size).toBeLessThanOrEqual(10 + 1e-6);
			expect(h.z + h.size).toBeLessThanOrEqual(40 + 1e-6);
		}
	});

	it('shows nothing till the round lands', () => {
		const pool = createHolePool(8);
		layHoles(
			pool,
			surfaces,
			[{ from: { x: 0, y: 6, z: -50 }, to: { x: 0, y: 6, z: 20 }, travelMs: 500 }],
			10,
			grass
		);
		expect(pool.marks[0]!.born).toBeCloseTo(10.5, 6);
		expect(liveHoles(pool, 10.2)).toBe(0);
		expect(liveHoles(pool, 10.6)).toBe(1);
	});
});

describe('the pool (#483)', () => {
	it('is a ring with a hard cap: one mark a round, the oldest taken once it is full', () => {
		const pool = createHolePool(4);
		for (let i = 0; i < 4; i++) pushHole(pool, mark(i));
		expect(pool.marks.map((m) => m.x)).toEqual([0, 1, 2, 3]);
		pushHole(pool, mark(4));
		pushHole(pool, mark(5));
		expect(pool.marks).toHaveLength(4);
		expect(pool.marks.map((m) => m.x)).toEqual([4, 5, 2, 3]);
		for (let i = 6; i < 100; i++) pushHole(pool, mark(i));
		expect(pool.marks).toHaveLength(4);
	});

	it('fades the oldest out ahead of the write head, so none pops', () => {
		const pool = createHolePool(16);
		for (let i = 0; i < 15; i++) pushHole(pool, mark(i));
		// Not full: all shown.
		for (let i = 0; i < 15; i++) expect(ringFade(pool, i)).toBe(1);
		pushHole(pool, mark(15));
		// Full: the next slot to be taken (the oldest) is gone, the one after it on its way.
		expect(ringFade(pool, pool.head)).toBe(0);
		expect(ringFade(pool, (pool.head + 1) % 16)).toBeGreaterThan(0);
		expect(ringFade(pool, (pool.head + 1) % 16)).toBeLessThan(1);
		expect(ringFade(pool, (pool.head + 15) % 16)).toBe(1);
		expect(liveHoles(pool, 1)).toBe(15);
	});

	it('fades every mark out by HOLE_LIFE, and draws none after', () => {
		expect(holeLook(0).hot).toBe(1);
		expect(holeLook(1).hot).toBe(0);
		expect(holeLook(1).fade).toBe(1);
		expect(holeLook(HOLE_LIFE - 0.5).fade).toBeLessThan(0.05);
		expect(holeLook(HOLE_LIFE).fade).toBe(0);
		expect(holeLook(-1).fade).toBe(0);
		const pool = createHolePool(8);
		pushHole(pool, mark(0));
		const out = new Float32Array(8 * HOLE_STRIDE);
		expect(writeHoles(pool, 1, out)).toBe(1);
		expect(writeHoles(pool, HOLE_LIFE + 1, out)).toBe(0);
	});

	it('never writes more than its buffer holds', () => {
		const pool = createHolePool(32);
		for (let i = 0; i < 32; i++) pushHole(pool, mark(i));
		expect(writeHoles(pool, 1, new Float32Array(5 * HOLE_STRIDE))).toBe(5);
	});

	it('writes the kind for the shader: 0 a hole, 1 a scuff', () => {
		const pool = createHolePool(8);
		pushHole(pool, mark(0));
		pushHole(pool, { ...mark(1), kind: 'scuff' });
		const out = new Float32Array(8 * HOLE_STRIDE);
		writeHoles(pool, 1, out);
		expect(out[9]).toBe(0);
		expect(out[HOLE_STRIDE + 9]).toBe(1);
	});

	it('keeps fewer on low power, and costs at most 400 triangles, as the smoke and fire pools do', () => {
		expect(HOLE_CAP_LOW_POWER).toBeLessThan(HOLE_CAP);
		expect(2 * HOLE_CAP).toBeLessThanOrEqual(400);
	});

	it('a new run takes every mark away', () => {
		const pool = createHolePool(4);
		for (let i = 0; i < 6; i++) pushHole(pool, mark(i));
		clearHoles(pool);
		expect(pool.marks).toHaveLength(0);
		expect(pool.head).toBe(0);
		expect(liveHoles(pool, 1)).toBe(0);
	});
});

describe('?bulletholes', () => {
	it('is on unless switched off', () => {
		expect(pickBulletHoles('')).toBe(true);
		expect(pickBulletHoles('?bulletholes=on')).toBe(true);
		expect(pickBulletHoles('?bulletholes=off')).toBe(false);
		expect(pickBulletHoles('?bulletholes=OFF ')).toBe(false);
	});
});

describe('bullet holes on a building coming down (#581)', () => {
	it('go with it, every one, so none is left in the air; the next building keeps its own', () => {
		const layout = macrossCity(5);
		const walls = scorchSurfaces(cityProxies(layout, [], { cars: false }));
		const pool = createHolePool(HOLE_CAP);
		// Rounds at two buildings' walls, all the way up, and onto their roofs.
		const shoot = (id: number) => {
			for (const p of layout.buildings[id]!.parts)
				for (let k = 0; k < 12; k++) {
					const y = p.y0 + ((p.y1 - p.y0) * (k + 0.5)) / 12;
					const x = (p.x0 + p.x1) / 2;
					layHole(pool, walls, { x, y, z: p.z0 - 30 }, { x, y, z: p.z0 }, 0, concrete);
					const top = { x, y: p.y1, z: (p.z0 + p.z1) / 2 };
					layHole(pool, walls, { ...top, y: p.y1 + 30 }, top, 0, concrete);
				}
		};
		const fallen = 4,
			standing = 9;
		shoot(fallen);
		shoot(standing);
		const on = (id: number) => (m: { x: number; y: number; z: number }) =>
			onBuilding(layout, id, m);
		const drawn = (id: number) => {
			const out = new Float32Array(HOLE_CAP * HOLE_STRIDE);
			const n = writeHoles(pool, 1, out);
			let k = 0;
			for (let i = 0; i < n; i++) {
				const o = i * HOLE_STRIDE;
				if (on(id)({ x: out[o]!, y: out[o + 1]!, z: out[o + 2]! })) k++;
			}
			return k;
		};
		expect(drawn(fallen)).toBeGreaterThan(10);
		const kept = drawn(standing);
		expect(kept).toBeGreaterThan(10);

		const gone = dropHoles(pool, on(fallen));
		expect(gone).toBeGreaterThan(10);
		expect(drawn(fallen)).toBe(0);
		expect(pool.marks.filter(on(fallen)).every((m) => holeLook(1 - m.born).fade === 0)).toBe(true);
		expect(drawn(standing)).toBe(kept);
		// The ring turns on: the next round takes a slot as ever.
		expect(liveHoles(pool, 1)).toBe(kept);
	});
});
