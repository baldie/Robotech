import { describe, it } from 'vitest';
import { driving, onFoot } from './menuOpen.checks';

/** `menuOpen.test.ts` for a minute (#3029): the city's step makes these slow. */
describe('the menu open for 60 s in a shared world (#3029)', () => {
	it('on foot: they stand where they stood', () => onFoot(3600));
	it('driving: the car is let go of, and they stay at the wheel', () => driving(3600));
});
