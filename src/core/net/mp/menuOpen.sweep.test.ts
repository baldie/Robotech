import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../../loop';
import { driving, menuOpen, onFoot, smooth } from './menuOpen.checks';

/** `menuOpen.test.ts` for 10 s and a minute (#3029): the city's step makes these slow. */
describe('the menu open for long in a shared world (#3029)', () => {
	it('in Fighter for 60 s: it flies on, level, and nothing pressed reaches it', () => {
		const s = menuOpen(3600);
		smooth(s, 3600);
		expect(s.closed.run.mode!.form).toBe('fighter');
		// On along the heading it had: at 100 m/s or more, and never off to a side.
		const [from, to] = [s.opened.at, s.closed.at];
		expect(Math.abs(to.z - from.z)).toBeGreaterThan(STEP_MS * 360);
		expect(Math.abs(to.x - from.x)).toBeLessThan(1);
		expect(Math.abs(to.y - from.y)).toBeLessThan(1);
	});
	it.each([600, 3600])('on foot, %i ticks: they stand where they stood', (n) => onFoot(n));
	it.each([600, 3600])('driving, %i ticks: the car is let go of, and they stay at the wheel', (n) =>
		driving(n)
	);
});
