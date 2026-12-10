import { describe, expect, it } from 'vitest';
import { NEW_SDF1_LAYOUT, crossedPortal } from '../mission/breach';
import { add, dot, sub } from '../math';
import { shipLength } from '../sdf1';
import { breachFrame, flange, HOLE_DEPTH, LIP_DEPTH, PROUD, shards, tornOutline } from './tear';

const { breach: SDF1_BREACH } = NEW_SDF1_LAYOUT;

/** The elbow's face, behind the portal plane (mission/breach.ts, #391). */
const HULL_FACE = shipLength(2);

const outline = tornOutline();

describe('tornOutline', () => {
	it('is the same hole every run', () => {
		expect(tornOutline()).toEqual(outline);
	});

	it('is smaller than the old box, and the trigger covers every point of it', () => {
		const { halfWidth, halfHeight } = SDF1_BREACH;
		const width = Math.max(...outline.map((p) => p.u)) - Math.min(...outline.map((p) => p.u));
		const height = Math.max(...outline.map((p) => p.v)) - Math.min(...outline.map((p) => p.v));
		expect(width).toBeLessThan(halfWidth * 2 * 0.9);
		expect(height).toBeLessThan(halfHeight * 2 * 0.9);
		// Still a hole a fighter flies through without threading a needle.
		expect(width).toBeGreaterThan(halfWidth * 0.8);
		expect(height).toBeGreaterThan(halfHeight * 0.7);
		// Wherever the player crosses the visible hole, the trigger fires.
		const frame = breachFrame(SDF1_BREACH);
		for (const p of outline) {
			const on = frame.at(p.u * 0.98, p.v * 0.98, 0);
			const n = SDF1_BREACH.normal;
			expect(crossedPortal(SDF1_BREACH, add(on, n), sub(on, n))).toBe(true);
		}
	});

	it('goes once round the centre, so it fans into triangles without folding', () => {
		const angles = outline.map((p) => Math.atan2(p.v, p.u));
		let turned = 0;
		for (let i = 0; i < angles.length; i++) {
			let step = angles[(i + 1) % angles.length]! - angles[i]!;
			if (step < -Math.PI) step += 2 * Math.PI;
			if (step > Math.PI) step -= 2 * Math.PI;
			expect(step).toBeGreaterThan(0);
			turned += step;
		}
		expect(turned).toBeCloseTo(2 * Math.PI, 6);
	});

	it('is torn, not cut: its radius jumps about from point to point', () => {
		const r = outline.map((p) => Math.hypot(p.u, p.v));
		const jumps = r.map((x, i) => Math.abs(x - r[(i + 1) % r.length]!) / x);
		expect(jumps.filter((j) => j > 0.1).length).toBeGreaterThan(outline.length / 3);
	});
});

describe('breachFrame', () => {
	const frame = breachFrame(SDF1_BREACH);

	it('puts depth into the ship, along the inward normal', () => {
		const inside = frame.at(0, 0, 100);
		expect(dot(sub(inside, SDF1_BREACH.center), SDF1_BREACH.normal)).toBeCloseTo(-100, 6);
		const up = frame.at(0, 50, 0);
		expect(up.y - SDF1_BREACH.center.y).toBeCloseTo(50, 6);
	});
});

describe('flange', () => {
	const ring = flange(outline);

	it('runs from the lip of the hole back into the hull', () => {
		const count = ring.positions.length / 3;
		expect(ring.indices.every((i) => i >= 0 && i < count)).toBe(true);
		expect(ring.indices.length % 3).toBe(0);
		expect(ring.shade).toHaveLength(count);
		expect(ring.positions.every(Number.isFinite)).toBe(true);
		// From the lip, just proud of the hull face, deep into the ship.
		const depths = [];
		for (let i = 2; i < ring.positions.length; i += 3) depths.push(ring.positions[i]!);
		expect(Math.max(...depths)).toBeGreaterThanOrEqual(HOLE_DEPTH);
		expect(Math.min(...depths)).toBeCloseTo(LIP_DEPTH, 6);
	});

	it('lies flush: the lip sits on the hull face, a hole rather than a barrel (#391)', () => {
		expect(LIP_DEPTH).toBeLessThan(HULL_FACE);
		expect(HULL_FACE - LIP_DEPTH).toBeLessThanOrEqual(shipLength(0.5));
		// Every ring past the lip is behind the hull face: none of it shows outside the hole.
		const n = outline.length;
		for (let i = n; i < ring.positions.length / 3; i++) {
			expect(ring.positions[i * 3 + 2]!).toBeGreaterThan(HULL_FACE);
		}
	});

	it('is scorched at the lip and fades to paint at its outer edge', () => {
		expect(Math.max(...ring.shade)).toBeGreaterThan(0.7);
		expect(Math.min(...ring.shade)).toBeLessThan(0.15);
	});
});

describe('shards', () => {
	const plates = shards(outline);

	it('bends most plates in, and lets none stand more than 2 m (canon) proud of the hull (#391)', () => {
		let inward = 0;
		const tips = plates.positions.length / 15;
		for (let k = 0; k < tips; k++) {
			if (plates.positions[k * 15 + 14]! > LIP_DEPTH) inward++;
		}
		expect(inward / tips).toBeGreaterThan(0.6);
		for (let i = 2; i < plates.positions.length; i += 3) {
			expect(HULL_FACE - plates.positions[i]!).toBeLessThanOrEqual(shipLength(2));
		}
		expect(PROUD).toBeLessThanOrEqual(shipLength(2));
	});

	it('tears a handful of plates at the lip, the same ones every run', () => {
		expect(plates.positions.length / 3).toBeGreaterThanOrEqual(24);
		expect(shards(outline)).toEqual(plates);
		expect(plates.indices.length % 3).toBe(0);
		expect(plates.positions.every(Number.isFinite)).toBe(true);
	});

	it('keeps the plates near the lip: none reaches across the hole', () => {
		const reach = Math.max(...outline.map((p) => Math.hypot(p.u, p.v)));
		for (let i = 0; i < plates.positions.length; i += 3) {
			const [u, v, d] = [plates.positions[i]!, plates.positions[i + 1]!, plates.positions[i + 2]!];
			expect(Math.hypot(u, v)).toBeGreaterThan(reach * 0.2);
			expect(Math.abs(d)).toBeLessThan(HOLE_DEPTH);
		}
	});
});

// Placement sanity: the frame's `at` is what the renderer uses for every vertex.
it('places local points about the portal centre', () => {
	const frame = breachFrame(SDF1_BREACH);
	expect(frame.at(0, 0, 0)).toEqual(SDF1_BREACH.center);
	const side = sub(frame.at(10, 0, 0), SDF1_BREACH.center);
	expect(Math.hypot(side.x, side.y, side.z)).toBeCloseTo(10, 6);
	expect(dot(side, SDF1_BREACH.normal)).toBeCloseTo(0, 6);
});
