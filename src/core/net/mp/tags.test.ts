/**
 * Name tags' final behaviour (#2241, spec sections 7.3 and 10, phase 3): a
 * fixed size on screen out to 150 m, then fading to a small pip by 600 m; and
 * the zone rule, written once, so phase 7 only adds its zones.
 */
import { describe, expect, it } from 'vitest';
import { PIP_SCALE, TAG_FULL_M, TAG_PIP_M, sharesZone, tagFade } from './tags';

describe('tag fade by distance (#2241, spec section 7.3)', () => {
	it('full size, name and all, out to 150 m', () => {
		expect(TAG_FULL_M).toBe(150);
		for (const d of [0, 10, 80, 149.9, 150])
			expect(tagFade(d)).toEqual({ name: 1, scale: 1, pip: false });
		// And not a metre more.
		expect(tagFade(151).name).toBeLessThan(1);
	});

	it('a small pip by 600 m and beyond: no name, the dot shrunk', () => {
		expect(TAG_PIP_M).toBe(600);
		expect(PIP_SCALE).toBeLessThan(1);
		for (const d of [600, 900, 5_000, Infinity])
			expect(tagFade(d)).toEqual({ name: 0, scale: PIP_SCALE, pip: true });
	});

	it('fades and shrinks steadily between, never growing on the way out', () => {
		let was = tagFade(TAG_FULL_M);
		for (let d = TAG_FULL_M + 10; d < TAG_PIP_M; d += 10) {
			const now = tagFade(d);
			expect(now.pip).toBe(false);
			expect(now.name).toBeLessThan(was.name);
			expect(now.scale).toBeLessThan(was.scale);
			expect(now.name).toBeGreaterThan(0);
			expect(now.scale).toBeGreaterThan(PIP_SCALE);
			was = now;
		}
		const half = tagFade((TAG_FULL_M + TAG_PIP_M) / 2);
		expect(half.name).toBeCloseTo(0.5, 5);
		expect(half.scale).toBeCloseTo((1 + PIP_SCALE) / 2, 5);
	});

	it('a nonsense distance is a full tag, not a missing one', () => {
		expect(tagFade(-5)).toEqual({ name: 1, scale: 1, pip: false });
		expect(tagFade(NaN)).toEqual({ name: 1, scale: 1, pip: false });
		// Unlike a real far one.
		expect(tagFade(700).pip).toBe(true);
	});
});

describe('the zone rule (#2241): a tag shows only for someone in your place', () => {
	it('the shared world sees the shared world; a hangar is an instance of one, nobody shares it', () => {
		expect(sharesZone('world', 'world')).toBe(true);
		expect(sharesZone('world', 'hangar')).toBe(false);
		expect(sharesZone('hangar', 'world')).toBe(false);
		expect(sharesZone('hangar', 'hangar')).toBe(false);
	});
});
