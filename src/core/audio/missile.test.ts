import { expect, it } from 'vitest';
import { createPipClock, LOCK_TONE, stepPips } from './missile';

it('pips at once on a change, then at the state’s pace (#221)', () => {
	let clock = createPipClock();
	let pips = 0;
	let step = stepPips(clock, 'seeking', 16);
	expect(step.pip).toBe(true);
	clock = step.clock;
	for (let t = 0; t < 1000; t += 10) {
		step = stepPips(clock, 'seeking', 10);
		clock = step.clock;
		if (step.pip) pips++;
	}
	expect(pips).toBe(Math.floor(1000 / LOCK_TONE.seeking.everyMs));
	// The lock made: a pip that instant.
	expect(stepPips(clock, 'locked', 10).pip).toBe(true);
	expect(stepPips(clock, 'off', 10)).toEqual({ clock: createPipClock(), pip: false });
});
