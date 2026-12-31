// The pose of a pilot lying where a throw left them (#4073).
import { describe, expect, it } from 'vitest';
import { rotateVector } from '../math';
import { jointFrames, pilotBody, type PilotBodyInput } from './pilotRig';

const BASE: PilotBodyInput = { stride: 0.3, gait: 0, crouch: 1, air: 0, vy: 0, moving: 0 };

describe('lying where they were thrown (#4073)', () => {
	it.each([
		['back', 1],
		['front', -1]
	] as const)('on their %s: flat out along the ground, none of them in it', (side, up) => {
		const { at, turn } = jointFrames(pilotBody({ ...BASE, lying: { k: 1, side } }));
		const face = rotateVector(turn.chest, { x: 0, y: 0, z: 1 });
		expect(face.y * up, 'the chest up, or down').toBeGreaterThan(0.9);
		for (const [name, p] of Object.entries(at)) {
			expect(p.y, name).toBeGreaterThan(0);
			expect(p.y, name).toBeLessThan(0.45);
		}
		// The head away from the way they face on their back, toward it on their front; the legs the other way.
		expect(at.head.z * up).toBeLessThan(-0.35);
		expect(at.foot_L.z * up).toBeGreaterThan(0.5);
	});

	it('is nothing at 0, and between the two nothing of them goes into the ground', () => {
		const none = pilotBody(BASE);
		expect(pilotBody({ ...BASE, lying: { k: 0, side: 'back' } })).toEqual(none);
		for (const side of ['back', 'front'] as const) {
			let last = Infinity;
			for (let k = 0.1; k <= 1; k += 0.1) {
				const { at } = jointFrames(pilotBody({ ...BASE, lying: { k, side } }));
				expect(Math.min(...Object.values(at).map((p) => p.y))).toBeGreaterThan(0);
				expect(at.head.y, 'never on their feet between').toBeLessThan(1.4);
				last = at.head.y;
			}
			expect(last).toBeLessThan(0.45);
		}
	});
});
