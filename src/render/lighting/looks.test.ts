import { describe, expect, it } from 'vitest';
import {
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
