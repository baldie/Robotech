// The slower cases of hostedWorld.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../../guardian/guardian';
import { gunAim } from '../../guardian/view';
import * as foot from '../../onfoot';
import { startRun } from '../start';
import { hostedRules } from './hostedWorld';
import { createSharedRoom } from './sharedRoom.checks';
import { record } from './script.checks';

describe('two players in a real city (#2434)', () => {
	it('a car one drives off is where the server has it for the other, and stays there when they go', () => {
		const rules = hostedRules(5, { core: { stepGuardian }, view: { gunAim }, foot });
		let n = 0;
		const h = createSharedRoom({
			rules,
			world: {
				start: (r) =>
					startRun(r, {
						from: 'deck',
						speed: 0,
						stages: n++ ? [] : [{ kind: 'drive', dying: false }]
					})
			},
			pipe: { delay: 50 },
			script: (i, t) =>
				record(t, i ? {} : { foot: { ...foot.STAND_STILL, forward: 1, turn: 0.01 } })
		});
		h.run(120);
		const [a, b] = h.pages;
		const id = a!.run?.drive?.id;
		expect(id).toBeDefined();
		const from = rules.drive!.cars[id!]!;
		const seen = () => b!.run!.cars!.find((c) => c.id === id)!;
		expect(seen().drivenBy).toBe(h.room.roster.find((r) => r.id === a!.mp.you)!.player);
		expect(Math.hypot(seen().x - from.x, seen().z - from.z)).toBeGreaterThan(3);
		// ...and drawn there, its driver in it.
		expect(b!.mp.latest(a!.mp.you!)!.car).toMatchObject({ seat: 'driver', dead: false });
		expect(b!.wrong).toBe(0);
		a!.mp.close();
		h.run(20);
		expect(seen().drivenBy).toBeUndefined();
		const left = seen();
		h.run(20);
		expect(seen()).toEqual(left);
	});
});
