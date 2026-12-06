import { describe, expect, it } from 'vitest';
import { MAX_SHIMMER_SEGMENTS, packShimmer, shimmerAllowed, type ProjectedPlume } from './shimmer';

function plume(over: Partial<ProjectedPlume> = {}): ProjectedPlume {
	return {
		start: { x: 0.5, y: 0.5 },
		end: { x: 0.5, y: 0.2 },
		behind: false,
		radius: 0.03,
		strength: 1,
		...over
	};
}

describe('packShimmer', () => {
	it('packs a visible plume into the uniform arrays', () => {
		const packed = packShimmer([plume()]);
		expect(packed.count).toBe(1);
		expect(Array.from(packed.segments.slice(0, 4))).toEqual([0.5, 0.5, 0.5, 0.2].map(Math.fround));
		expect(packed.shape[0]).toBeCloseTo(0.03);
		expect(packed.shape[1]).toBeCloseTo(1);
	});

	it('drops plumes behind the camera, too small to see, or not burning', () => {
		const packed = packShimmer([
			plume({ behind: true }),
			plume({ radius: 0.0005 }),
			plume({ strength: 0 }),
			plume({ start: { x: 3, y: 3 }, end: { x: 4, y: 4 } })
		]);
		expect(packed.count).toBe(0);
	});

	it('keeps the biggest plumes when there are too many', () => {
		const many = Array.from({ length: MAX_SHIMMER_SEGMENTS + 3 }, (_, i) =>
			plume({ radius: 0.01 + i * 0.001 })
		);
		const packed = packShimmer(many);
		expect(packed.count).toBe(MAX_SHIMMER_SEGMENTS);
		const radii = Array.from({ length: packed.count }, (_, i) => packed.shape[i * 2]!);
		expect(Math.min(...radii)).toBeCloseTo(0.01 + 3 * 0.001);
	});

	it('reuses its arrays, so a frame allocates nothing', () => {
		const into = packShimmer([plume()]);
		expect(packShimmer([plume()], into)).toBe(into);
		expect(packShimmer([], into).count).toBe(0);
	});
});

describe('shimmerAllowed', () => {
	it('runs on a fine pointer and stays off on touch devices', () => {
		expect(shimmerAllowed({ coarsePointer: false, look: true })).toBe(true);
		expect(shimmerAllowed({ coarsePointer: true, look: true })).toBe(false);
		expect(shimmerAllowed({ coarsePointer: false, look: false })).toBe(false);
	});

	it('honours ?shimmer=0 and ?shimmer=1 over the device guess', () => {
		expect(shimmerAllowed({ coarsePointer: false, look: true, search: '?shimmer=0' })).toBe(false);
		expect(shimmerAllowed({ coarsePointer: true, look: true, search: '?shimmer=1' })).toBe(true);
		// A look without shimmer stays without it.
		expect(shimmerAllowed({ coarsePointer: false, look: false, search: '?shimmer=1' })).toBe(false);
	});
});
