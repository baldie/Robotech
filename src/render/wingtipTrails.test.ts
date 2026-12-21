import { describe, expect, it } from 'vitest';
import {
	WINGTIP_LOOK,
	WINGTIP_POINTS,
	pickWingtipLook,
	pickWingtipTrails,
	wingtipLookStyle,
	wingtipPointCount,
	wingtipTrailsActive,
	wingtipWorldPositions,
	type WingtipTrailConditions
} from './wingtipTrails';

const baseConditions: WingtipTrailConditions = {
	inCity: true,
	form: 'fighter',
	arriving: false,
	speed: 140,
	roll: 0.6,
	boost: false,
	reducedMotion: false
};

describe('pickWingtipTrails', () => {
	it('is off by default and turns on with ?wingtiptrails=on', () => {
		expect(pickWingtipTrails('')).toBe(false);
		expect(pickWingtipTrails('?wingtiptrails=off')).toBe(false);
		expect(pickWingtipTrails('?wingtiptrails=on')).toBe(true);
		expect(pickWingtipTrails('?biome=city&wingtiptrails=ON')).toBe(true);
	});
});

describe('wingtipPointCount', () => {
	it('uses 16 points normally and halves to 8 on lowPower', () => {
		expect(WINGTIP_POINTS).toBe(16);
		expect(wingtipPointCount(false)).toBe(16);
		expect(wingtipPointCount(true)).toBe(8);
	});
});

describe('wingtipTrailsActive', () => {
	it('fires on hard banks in Fighter mode inside Macross City at >= 110 m/s', () => {
		expect(wingtipTrailsActive(baseConditions)).toBe(true);
		expect(wingtipTrailsActive({ ...baseConditions, roll: -0.6 })).toBe(true);
	});

	it('fires on boost in Fighter mode inside Macross City at >= 110 m/s even when level', () => {
		expect(wingtipTrailsActive({ ...baseConditions, roll: 0, boost: true })).toBe(true);
	});

	it('fires during arrival descent into Macross City even when level and not boosting', () => {
		expect(wingtipTrailsActive({ ...baseConditions, roll: 0, boost: false, arriving: true })).toBe(
			true
		);
	});

	it('does not fire in level cruise without boost or arrival', () => {
		expect(wingtipTrailsActive({ ...baseConditions, roll: 0.1, boost: false })).toBe(false);
	});

	it('suppresses below minimum speed (110 m/s)', () => {
		expect(wingtipTrailsActive({ ...baseConditions, speed: WINGTIP_LOOK.minSpeed - 1 })).toBe(
			false
		);
		expect(wingtipTrailsActive({ ...baseConditions, speed: WINGTIP_LOOK.minSpeed })).toBe(true);
	});

	it('suppresses in space vacuum (outside Macross City)', () => {
		expect(wingtipTrailsActive({ ...baseConditions, inCity: false })).toBe(false);
		expect(wingtipTrailsActive({ ...baseConditions, inCity: false, arriving: true })).toBe(false);
	});

	it('suppresses in Guardian, Battloid, and on-foot modes', () => {
		expect(wingtipTrailsActive({ ...baseConditions, form: 'guardian' })).toBe(false);
		expect(wingtipTrailsActive({ ...baseConditions, form: 'battloid' })).toBe(false);
		expect(wingtipTrailsActive({ ...baseConditions, form: 'foot' })).toBe(false);
	});

	it('suppresses under prefers-reduced-motion', () => {
		expect(wingtipTrailsActive({ ...baseConditions, reducedMotion: true })).toBe(false);
		expect(
			wingtipTrailsActive({ ...baseConditions, arriving: true, boost: true, reducedMotion: true })
		).toBe(false);
	});
});

describe('wingtipWorldPositions', () => {
	it('places left and right wingtips at x = ±6.54 m in craft local space', () => {
		const [left, right] = wingtipWorldPositions(
			{ x: 10, y: 20, z: 30 },
			{ x: 0, y: 0, z: 0, w: 1 }
		);
		expect(left.x).toBeCloseTo(10 - 6.54, 4);
		expect(left.y).toBeCloseTo(20 + WINGTIP_LOOK.tipY, 4);
		expect(left.z).toBeCloseTo(30 + WINGTIP_LOOK.tipZ, 4);
		expect(right.x).toBeCloseTo(10 + 6.54, 4);
		expect(right.y).toBeCloseTo(20 + WINGTIP_LOOK.tipY, 4);
		expect(right.z).toBeCloseTo(30 + WINGTIP_LOOK.tipZ, 4);
	});

	it('rotates wingtips with craft orientation (90° roll)', () => {
		const s = Math.SQRT1_2;
		// 90° roll around +z: local +x maps to +y, local -x maps to -y.
		const [left, right] = wingtipWorldPositions({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: s, w: s });
		expect(left.x).toBeCloseTo(0, 4);
		expect(left.y).toBeCloseTo(-6.54, 4);
		expect(right.x).toBeCloseTo(0, 4);
		expect(right.y).toBeCloseTo(6.54, 4);
	});
});

describe('wingtip trails look (#2277, card #2270)', () => {
	it("defaults to the current look, the card's A", () => {
		expect(pickWingtipLook('')).toBe('current');
		expect(pickWingtipLook('?wingtiplook=nonsense')).toBe('current');
		expect(pickWingtipLook('?wingtiplook=SoftThin')).toBe('softthin');
	});

	it('B and D drop the ink for smooth shading; C and D halve the width', () => {
		expect(wingtipLookStyle('current')).toEqual({ soft: false, widthScale: 1 });
		expect(wingtipLookStyle('soft')).toEqual({ soft: true, widthScale: 1 });
		expect(wingtipLookStyle('thin')).toEqual({ soft: false, widthScale: 0.5 });
		expect(wingtipLookStyle('softthin')).toEqual({ soft: true, widthScale: 0.5 });
	});
});
