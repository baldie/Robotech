import { describe, expect, it } from 'vitest';
import { SIREN, sirenVoice } from './barrage';

const at = { x: 0, y: 20, z: 0 };
const ear = (x: number) => ({
	eye: { x, y: 2, z: 0 },
	target: { x, y: 2, z: 10 },
	up: { x: 0, y: 1, z: 0 }
});

describe("the barrage's siren (#1618)", () => {
	it('is full anywhere in the ring and fades to nothing past it', () => {
		expect(sirenVoice(at, 190, ear(0)).gain).toBeCloseTo(SIREN.level, 6);
		expect(sirenVoice(at, 190, ear(180)).gain).toBeCloseTo(SIREN.level, 6);
		const mid = sirenVoice(at, 190, ear(190 + SIREN.fade / 2)).gain;
		expect(mid).toBeGreaterThan(0);
		expect(mid).toBeLessThan(SIREN.level);
		expect(sirenVoice(at, 190, ear(190 + SIREN.fade + 1)).gain).toBe(0);
		expect(sirenVoice(at, 190, null)).toEqual({ gain: 0, pan: 0 });
	});

	it('pans to the side the beacon is on', () => {
		// Facing +z, the beacon at x 0 is to the left of an ear at x 100 (+x is right).
		expect(sirenVoice(at, 190, ear(100)).pan).toBeLessThan(0);
		expect(sirenVoice(at, 190, ear(-100)).pan).toBeGreaterThan(0);
	});
});
