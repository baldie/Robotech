import { describe, expect, it } from 'vitest';
import { OLD_RETICLE_REM, RETICLE_SCALE, applyReticleScale, pickReticleScale } from './reticleSize';

describe('the gun reticle size (#837)', () => {
	it('ships larger than the old one', () => {
		expect(RETICLE_SCALE).toBeGreaterThan(1);
		expect(pickReticleScale('')).toBe(RETICLE_SCALE);
		expect(pickReticleScale('?seed=4')).toBe(RETICLE_SCALE);
	});

	it('is the old size under the kill switch', () => {
		expect(pickReticleScale('?reticle=old')).toBe(1);
		expect(pickReticleScale('?reticle=OLD ')).toBe(1);
		expect(pickReticleScale('?reticle=off')).toBe(1);
	});

	it('takes a multiple of the old size for a capture, within reason', () => {
		expect(pickReticleScale('?reticle=1.5')).toBe(1.5);
		expect(pickReticleScale('?reticle=2.5x')).toBe(2.5);
		expect(pickReticleScale('?reticle=40')).toBe(RETICLE_SCALE);
		expect(pickReticleScale('?reticle=0')).toBe(RETICLE_SCALE);
		expect(pickReticleScale('?reticle=big')).toBe(RETICLE_SCALE);
	});

	it('sets the size on the reticle as a rem width', () => {
		const style = new Map<string, string>();
		const el = { style: { setProperty: (k: string, v: string) => style.set(k, v) } };
		applyReticleScale(el, 2);
		expect(style.get('--reticle-size')).toBe(`${OLD_RETICLE_REM * 2}rem`);
	});
});
