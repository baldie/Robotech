// The U.N. Spacy hangar's floor texture (#1647): its picker, its size on a
// phone, and that it is the floor it says it is: the concrete's mean is today's
// grey, the plain look has no paint, the marked one paints a bay round every
// Destroid and rig inside the hall.
import { describe, expect, it } from 'vitest';
import { cityLayout } from '../../core/city/simCity';
import {
	FLOOR_LOOK,
	FLOOR_TEXELS,
	floorFrame,
	floorPlan,
	floorTexels,
	pickBunkerFloor,
	toFloor
} from './hangarFloorTexture';

const hangar = (seed: number) => cityLayout('?unhangar=on', seed).spacyHangar!;

describe('Bunker floor (#1647)', () => {
	it('picks flat (today) unless the link says marked or slabs', () => {
		expect(pickBunkerFloor('')).toBe('flat');
		expect(pickBunkerFloor('?bunkerfloor=flat')).toBe('flat');
		expect(pickBunkerFloor('?bunkerfloor=nonsense')).toBe('flat');
		expect(pickBunkerFloor('?bunkerfloor=Marked')).toBe('marked');
		expect(pickBunkerFloor('?bunkerfloor=slabs')).toBe('slabs');
	});

	it('frames the hall: its corners map to (0, 0) and (length, depth)', () => {
		for (const seed of [1, 5]) {
			const h = hangar(seed);
			const f = floorFrame(h);
			const r = h.hall;
			const corners = [
				toFloor(f, r.x0, r.z0),
				toFloor(f, r.x1, r.z0),
				toFloor(f, r.x0, r.z1),
				toFloor(f, r.x1, r.z1)
			];
			const us = corners.map((c) => Math.round(c[0] * 1000) / 1000).sort((a, b) => a - b);
			const vs = corners.map((c) => Math.round(c[1] * 1000) / 1000).sort((a, b) => a - b);
			expect(us[0]).toBeCloseTo(0, 6);
			expect(us[3]).toBeCloseTo(f.length, 6);
			expect(vs[0]).toBeCloseTo(0, 6);
			expect(vs[3]).toBeCloseTo(f.depth, 6);
			expect(f.length).toBeGreaterThan(f.depth);
		}
	});

	it('is one texture, halved on low power, the same for the same hangar', () => {
		const h = hangar(1);
		const a = floorTexels(h, 'slabs', true);
		expect([a.width, a.height]).toEqual([FLOOR_TEXELS.width / 2, FLOOR_TEXELS.height / 2]);
		const b = floorTexels(h, 'slabs', true);
		expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(true);
	});

	it("keeps today's grey on average, and the plain look carries no paint", () => {
		const { data } = floorTexels(hangar(1), 'slabs', true);
		const mean = [0, 0, 0];
		let yellow = 0;
		for (let n = 0; n < data.length; n += 4) {
			for (let k = 0; k < 3; k++) mean[k]! += data[n + k]!;
			if (data[n]! - data[n + 2]! > 40) yellow++;
		}
		const texels = data.length / 4;
		for (let k = 0; k < 3; k++)
			expect(Math.abs(mean[k]! / texels / 255 - FLOOR_LOOK.concrete[k]!)).toBeLessThan(0.04);
		expect(yellow).toBe(0);
	});

	it('marks a bay round every Destroid and rig, a number in each, all inside the hall', () => {
		const h = hangar(1);
		const f = floorFrame(h);
		const plan = floorPlan(h);
		for (const p of plan.paint) {
			expect(p.u0).toBeGreaterThanOrEqual(0);
			expect(p.u1).toBeLessThanOrEqual(f.length);
			expect(p.v0).toBeGreaterThanOrEqual(0);
			expect(p.v1).toBeLessThanOrEqual(f.depth);
		}
		for (const piece of [...h.destroids, ...h.veritechs]) {
			const [u, v] = toFloor(f, piece.x, piece.z);
			const yellowRound = plan.paint.filter(
				(p) =>
					p.colour === FLOOR_LOOK.yellow &&
					Math.abs((p.u0 + p.u1) / 2 - u) < 16 &&
					Math.abs((p.v0 + p.v1) / 2 - v) < 16
			);
			expect(yellowRound.length).toBeGreaterThanOrEqual(4);
		}
		const white = plan.paint.filter((p) => p.colour === FLOOR_LOOK.white);
		expect(white.length).toBeGreaterThan(0);
		const { data } = floorTexels(h, 'marked', true);
		let yellow = 0;
		for (let n = 0; n < data.length; n += 4) if (data[n]! - data[n + 2]! > 40) yellow++;
		expect(yellow).toBeGreaterThan(1000);
	});
});
