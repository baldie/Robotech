import { describe, expect, it } from 'vitest';
import { SPACE, paintBackdrop } from '../sky/backdrop';
import { paintSkyEnvironment } from './skyEnvironment';

describe('paintSkyEnvironment', () => {
	it('is the painted backdrop, brightened by the gain', () => {
		const sky = paintBackdrop('nebula', 8);
		const env = paintSkyEnvironment('nebula', 8, 2);
		expect(env).toHaveLength(6);
		let brighter = 0;
		for (let f = 0; f < 6; f++) {
			for (let i = 0; i < sky[f]!.length; i += 4) {
				for (let c = 0; c < 3; c++) {
					const expected = Math.min(255, sky[f]![i + c]! * 2);
					expect(Math.abs(env[f]![i + c]! - expected)).toBeLessThanOrEqual(2);
					if (env[f]![i + c]! > sky[f]![i + c]!) brighter++;
				}
				expect(env[f]![i + 3]).toBe(255);
			}
		}
		expect(brighter).toBeGreaterThan(0);
	});

	it('is flat space colour where the sky has no painted backdrop', () => {
		const env = paintSkyEnvironment('none', 4, 1);
		for (const face of env) {
			expect([face[0], face[1], face[2]]).toEqual(SPACE.map((c) => Math.round(c * 255)));
		}
	});

	it('never overflows a byte', () => {
		for (const face of paintSkyEnvironment('navy', 4, 100)) {
			for (const v of face) expect(v).toBeLessThanOrEqual(255);
		}
	});
});
