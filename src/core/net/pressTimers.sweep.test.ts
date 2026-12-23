// The slower cases of pressTimers.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { city, REPAIRING, alone } from './pressTimers.checks';

describe('the Use’s tap and hold are timed in the step (#2430)', () => {
	it('under `?usekey=old` a press is a hold at once, and never a tap', () => {
		const old = city('&usekey=old');
		const s = alone(REPAIRING, old);
		s.step(2, { ada: { exit: true, presses: ['exit'] } });
		expect(s.at('ada').repair!.heldMs).toBeCloseTo(2 * STEP_MS, 6);
		s.step(1, { ada: { presses: ['exitUp'] } });
		expect(s.at('ada').foot).not.toBeNull();
	});
});
