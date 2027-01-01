// The pose of the tuck and roll off the Cyclone (#4093).
import { describe, expect, it } from 'vitest';
import { jointFrames, pilotBody, type PilotBodyInput } from './pilotRig';
import { TUMBLE, tumbleTurn } from './tumble';

const STANDING: PilotBodyInput = { stride: 0.3, gait: 0, crouch: 1, air: 0, vy: 0, moving: 0 };
const rolled = (turn: number, k = 1, more: Partial<PilotBodyInput> = {}) =>
	pilotBody({ ...STANDING, ...more, tumble: { k, turn } });

describe('the tuck and roll pose (#4093)', () => {
	it('is a ball, on the ground all the way round, with nothing under it', () => {
		for (let i = 0; i <= 24; i++) {
			const { at } = jointFrames(rolled((i / 24) * 2 * Math.PI));
			const all = Object.values(at);
			const ys = all.map((p) => p.y);
			expect(Math.min(...ys), `${i}/24: over the ground`).toBeGreaterThan(-0.01);
			expect(Math.min(...ys), `${i}/24: on it`).toBeLessThan(0.3);
			for (const a of all)
				for (const b of all)
					expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), 'tucked').toBeLessThan(1.15);
		}
		const { head, hips } = jointFrames(rolled(0)).at;
		expect(head.y - hips.y, 'curled up').toBeLessThan(0.5);
	});

	it('goes head first forward, and hips first back', () => {
		const forward = jointFrames(rolled(Math.PI / 2)).at;
		expect(forward.head.z).toBeGreaterThan(forward.hips.z + 0.1);
		const back = jointFrames(rolled(-Math.PI / 2)).at;
		expect(back.head.z).toBeLessThan(back.hips.z - 0.1);
		const over = jointFrames(rolled(Math.PI)).at;
		expect(over.head.y, 'over on the shoulders').toBeLessThan(over.hips.y);
	});

	it('gives way to the MIA guard, and is nothing at 0', () => {
		expect(rolled(2)).not.toEqual(pilotBody(STANDING));
		expect(rolled(2, 1, { guard: 1 })).toEqual(pilotBody({ ...STANDING, guard: 1 }));
		expect(rolled(2, 0)).toEqual(pilotBody(STANDING));
	});

	it('turns once over by the time they are up, never going back', () => {
		let last = -1;
		for (let ms = 0; ms <= TUMBLE.groundMs; ms += 20) {
			const turn = tumbleTurn({ down: ms });
			expect(turn).toBeGreaterThan(last);
			expect(tumbleTurn({ down: ms, back: true })).toBeCloseTo(-turn, 9);
			last = turn;
		}
		expect(tumbleTurn({ down: TUMBLE.groundMs })).toBeCloseTo(2 * Math.PI, 6);
	});
});
