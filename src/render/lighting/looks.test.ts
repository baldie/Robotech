import { describe, expect, it } from 'vitest';
import {
	cascadeSplit,
	shadowSplits,
	DEFAULT_LIGHTING,
	LIGHTINGS,
	pickLighting,
	pickShadows,
	shadowBudget,
	SUN_DIRECTION
} from './looks';

describe('pickLighting', () => {
	it('reads each candidate from ?light=', () => {
		expect(pickLighting('?light=off').id).toBe('off');
		expect(pickLighting('?light=a').id).toBe('a');
		expect(pickLighting('?light=b').id).toBe('b');
	});

	it('tolerates case, whitespace and other parameters', () => {
		expect(pickLighting('?stars=a&light=B').id).toBe('b');
		expect(pickLighting('?light=%20off%20').id).toBe('off');
	});

	it('falls back to the default for missing or unknown values', () => {
		for (const search of ['', '?', '?light=', '?light=z', '?light=toString', '?light=__proto__']) {
			expect(pickLighting(search)).toBe(LIGHTINGS[DEFAULT_LIGHTING]);
		}
	});

	it('keeps the pre-#77 setup reachable as off, with no sun and no shadows', () => {
		const off = LIGHTINGS.off;
		expect(off.sun).toBeNull();
		expect(off.shadows).toBeNull();
		expect(off.toneMapping).toBe(false);
	});

	it('gives the candidates a sun, shadows and tone mapping', () => {
		for (const look of [LIGHTINGS.a, LIGHTINGS.b]) {
			expect(look.sun!.intensity).toBeGreaterThan(0);
			expect(look.shadows).not.toBeNull();
			expect(look.toneMapping).toBe(true);
		}
	});
});

describe('SUN_DIRECTION', () => {
	it('is a unit vector pointing up toward the sun, the way the navy sky brightens', () => {
		expect(Math.hypot(...SUN_DIRECTION)).toBeCloseTo(1, 6);
		expect(SUN_DIRECTION[1]).toBeGreaterThan(0);
	});
});

describe('shadowBudget', () => {
	it('drops shadows where cascades are unsupported (WebGL 1)', () => {
		expect(shadowBudget({ cascades: false, coarsePointer: false })).toBeNull();
	});

	it('spends less on touch devices than on desktop', () => {
		const desktop = shadowBudget({ cascades: true, coarsePointer: false })!;
		const phone = shadowBudget({ cascades: true, coarsePointer: true })!;
		expect(phone.mapSize).toBeLessThan(desktop.mapSize);
		expect(phone.cascades).toBeLessThanOrEqual(desktop.cascades);
		expect(phone.cascades).toBeGreaterThanOrEqual(2);
	});

	it('takes ?shadows=off|low|high over the device guess, so a phone can be checked without a rebuild', () => {
		const phone = { cascades: true, coarsePointer: true };
		const desktop = { cascades: true, coarsePointer: false };
		expect(shadowBudget(phone, pickShadows('?shadows=off'))).toBeNull();
		expect(shadowBudget(phone, pickShadows('?shadows=high'))).toEqual(shadowBudget(desktop));
		expect(shadowBudget(desktop, pickShadows('?shadows=LOW'))).toEqual(shadowBudget(phone));
		// WebGL 1 still draws none, whatever the URL asks.
		expect(shadowBudget({ cascades: false, coarsePointer: false }, 'high')).toBeNull();
		// Missing or unknown: the device decides.
		expect(pickShadows('')).toBeNull();
		expect(pickShadows('?shadows=ultra')).toBeNull();
	});
});

describe('cascade splits (#125 review)', () => {
	it('matches Babylon: lambda 1 is the log split, 0 the uniform split', () => {
		expect(cascadeSplit(1, 1000, 3, 1, 0)).toBeCloseTo(10, 6);
		expect(cascadeSplit(1, 1000, 3, 0, 0)).toBeCloseTo(1 + 999 / 3, 6);
		expect(cascadeSplit(1, 1000, 3, 0.9, 2)).toBeCloseTo(1000, 6);
	});

	it("keeps the fighter's near cascade as tight as at canon size, on desktop and on phones", () => {
		// Canon size (main before #79): near 0.5 m, range 2,600 m, lambda 0.9 —
		// first cascade ~94 m with 3 cascades, ~162 m with 2.
		for (const [cascades, limit] of [
			[3, 120],
			[2, 200]
		] as const) {
			const { near, range, lambda } = shadowSplits(cascades);
			expect(cascadeSplit(near, range, cascades, lambda, 0)).toBeLessThanOrEqual(limit);
			// Still reaching the far end of the ship.
			expect(cascadeSplit(near, range, cascades, lambda, cascades - 1)).toBeCloseTo(range, 6);
			expect(lambda).toBeGreaterThanOrEqual(0);
			expect(lambda).toBeLessThanOrEqual(1);
		}
	});
});
