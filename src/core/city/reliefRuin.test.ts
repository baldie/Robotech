import { describe, expect, it } from 'vitest';
import { PROCEDURAL_ITEMS } from './kits';
import { pickReliefDamage } from './pick';
import type { ReliefPiece } from './relief';
import { byBuilding, expectOwnership, expectPoses, ruinReliefCity } from './relief.ruin.checks';
import {
	distanceTo,
	ReliefDamage,
	RELIEF_RUIN,
	TORN,
	tornGeometry,
	tornPiece,
	TORN_TRIANGLES
} from './reliefRuin';

// The facade relief reacting to damage (#1291, the city upgrade's slice 6): one
// seeded city's pieces, a sample of each archetype through every stage
// (relief.ruin.sweep.test.ts runs every seed of the sweep and every building).
describe('the facade relief reacts to damage (#1291)', () => {
	const city = ruinReliefCity(5);
	const shops = city.pieces.filter((p) => p.kind === 'shop');

	it('owns every piece by exactly the building whose wall it stands on', () => {
		const sample = new Set([...byBuilding(city.pieces).keys()].filter((_, i) => i % 7 === 0));
		expectOwnership({ ...city, pieces: city.pieces.filter((p) => sample.has(p.building)) });
	}, 60_000);

	it('chars, hangs, rattles and sinks with its building, and is gone with the rubble', () => {
		expectPoses(city, 2);
	}, 60_000);

	it('tears a shopfront at a round on it or a blast near it, for the run', () => {
		expect(shops.length).toBeGreaterThan(5);
		const damage = new ReliefDamage();
		damage.setPieces(city.pieces);
		const shop = shops[0]!;
		const on = { x: shop.placement.x, y: (shop.up[0] + shop.up[1]) / 2, z: shop.placement.z };
		expect(distanceTo(shop, on)).toBe(0);
		// A round across the street tears nothing; one on it, after its flight, does.
		const far = { x: on.x + shop.out[0] * 12, y: on.y, z: on.z + shop.out[1] * 12 };
		damage.hit('round', far, 0);
		expect(damage.step(0)).toEqual([]);
		damage.hit('round', on, 0.2);
		expect(damage.step(0.1)).toEqual([]);
		expect(damage.step(0.2)).toContain(shop);
		expect(damage.isTorn(shop)).toBe(true);
		// Torn once: a second hit tears nothing new.
		damage.hit('missile', on, 0.3);
		expect(damage.step(0.3)).not.toContain(shop);
		// What only harms the street is not a tear: the burner, a stomp.
		const other = shops.find((p) => p.building !== shop.building && distanceTo(p, on) > 30)!;
		const at = { x: other.placement.x, y: other.up[0], z: other.placement.z };
		damage.hit('burner', at, 1);
		damage.hit('stomp', at, 1);
		expect(damage.step(1)).toEqual([]);
		// A dumbfire's burst tears every shopfront in its reach.
		damage.hit('dumbfire', at, 2);
		const torn = damage.step(2);
		expect(torn).toContain(other);
		for (const p of torn) expect(distanceTo(p, at)).toBeLessThanOrEqual(RELIEF_RUIN.tear.dumbfire!);
		for (const p of shops)
			if (!damage.isTorn(p)) expect(distanceTo(p, at)).toBeGreaterThan(RELIEF_RUIN.tear.dumbfire!);
		// A new run: whole again.
		damage.reset();
		expect(damage.tornPieces()).toEqual([]);
	});

	it('swaps a torn shopfront for rags of 20 triangles or fewer, on its own wall', () => {
		const g = tornGeometry();
		expect(g.indices.length / 3).toBe(TORN_TRIANGLES);
		expect(TORN_TRIANGLES).toBeLessThanOrEqual(20);
		expect(PROCEDURAL_ITEMS[TORN].triangles).toBe(TORN_TRIANGLES);
		const [w, h, d] = PROCEDURAL_ITEMS[TORN].size;
		const xs = g.positions.filter((_, i) => i % 3 === 0);
		const ys = g.positions.filter((_, i) => i % 3 === 1);
		const zs = g.positions.filter((_, i) => i % 3 === 2);
		expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(w, 6);
		expect(Math.max(...ys)).toBeCloseTo(h, 6);
		expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
		expect(Math.min(...zs)).toBe(0);
		expect(Math.max(...zs)).toBeCloseTo(d, 6);
		// Every face turned out of the wall or down to the street, none into the wall.
		for (let k = 0; k < g.indices.length; k += 3) {
			const [a, b, c] = [0, 1, 2].map((j) => g.indices[k + j]! * 3);
			const v = (i: number) => [g.positions[i]!, g.positions[i + 1]!, g.positions[i + 2]!];
			const [p, q, r] = [v(a!), v(b!), v(c!)];
			const u = [q![0]! - p![0]!, q![1]! - p![1]!, q![2]! - p![2]!];
			const t = [r![0]! - p![0]!, r![1]! - p![1]!, r![2]! - p![2]!];
			// Babylon's front face: clockwise on screen, so cross(u, t) points away from the eye.
			const nz = -(u[0]! * t[1]! - u[1]! * t[0]!);
			expect(nz).toBeGreaterThanOrEqual(-1e-9);
		}
		for (const shop of shops.slice(0, 20)) {
			const rag = tornPiece(shop).placement;
			const at = `rags of building ${shop.building}`;
			expect(rag.item).toBe(TORN);
			expect(rag.y).toBeCloseTo(shop.up[0], 9);
			expect((rag.stretch ?? 1) * w).toBeCloseTo(shop.along[1] - shop.along[0], 6);
			expect((rag.tall ?? 1) * h).toBeCloseTo(shop.up[1] - shop.up[0], 6);
			// Its back on the wall, a hair out, as a procedural piece stands.
			const off = (rag.x - shop.wall[0]) * shop.out[0] + (rag.z - shop.wall[1]) * shop.out[1];
			expect(off, at).toBeGreaterThan(0);
			expect(off, at).toBeLessThan(0.02);
		}
	});

	it('is standard; ?reliefdamage=off takes it off', () => {
		expect(pickReliefDamage('')).toBe(true);
		expect(pickReliefDamage('?reliefdamage=off')).toBe(false);
		expect(pickReliefDamage('?reliefdamage=old')).toBe(false);
		expect(pickReliefDamage('?reliefdamage=on')).toBe(true);
	});
});

export type { ReliefPiece };
