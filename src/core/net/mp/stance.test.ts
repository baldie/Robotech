// Another player's pilot slid with no walk or run (#2348): its crouch and its
// jumps never reached the other page. The stance rides the pose up and the
// snapshot down, and the other page draws it between poses.
import { describe, expect, it } from 'vitest';
import { walked } from './bytes';
import { NET_VERSION } from '../messages';
import { createHarness } from './harness';
import type { PilotStance, Pose } from './messages';

const heldNone = { fire: false, transformDown: false, exitDown: false, look: 0, aim: null };

describe("a pilot's stance reaches the other page (#2348)", () => {
	it('crouched, then in the air, then on its feet: the other page draws each', () => {
		let stance: PilotStance | null = 'crouch';
		const h = createHarness({
			players: 2,
			clock: 'host',
			script: (i, tick) => {
				if (i === 1) return null;
				const pose: Pose = { ...walked(0, tick), ...(stance && { stance }) };
				return { record: { v: NET_VERSION, tick, presses: [], stick: null, held: heldNone }, pose };
			}
		});
		const drawn = () => h.clients[1]!.remotes(h.clock.now)[0]?.pose;
		h.run(500);
		expect(drawn()?.body).toBe('pilot');
		expect(drawn()?.stance).toBe('crouch');
		stance = 'air';
		h.run(500);
		expect(drawn()?.stance).toBe('air');
		stance = null;
		h.run(500);
		expect(drawn()).not.toHaveProperty('stance');
	});
});
