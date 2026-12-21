import { describe, expect, it } from 'vitest';
import { BUBBLE_MS, BUBBLE_MS_A_CHARACTER, bubbleMs, createBubbles } from './bubbles';

describe('bubble life (#2239, spec section 7.3)', () => {
	it('is 4 s plus 50 ms a character', () => {
		expect(BUBBLE_MS).toBe(4000);
		expect(BUBBLE_MS_A_CHARACTER).toBe(50);
		expect(bubbleMs('')).toBe(4000);
		expect(bubbleMs('Follow me')).toBe(4000 + 9 * 50);
		expect(bubbleMs('x'.repeat(80))).toBe(8000);
		// Characters, not code units.
		expect(bubbleMs('🚀🚀')).toBe(4100);
	});

	it('shows for its life and then is gone', () => {
		const bubbles = createBubbles();
		bubbles.say(2, 'hi', 1000);
		expect(bubbles.at(2, 1000)).toBe('hi');
		expect(bubbles.at(2, 1000 + bubbleMs('hi') - 1)).toBe('hi');
		expect(bubbles.at(2, 1000 + bubbleMs('hi'))).toBeNull();
		expect(bubbles.at(3, 1000)).toBeNull();
	});

	it('is one a head: a new line replaces the old, with its own life', () => {
		const bubbles = createBubbles();
		bubbles.say(2, 'first', 0);
		bubbles.say(3, 'other', 0);
		bubbles.say(2, 'second', 3000);
		expect(bubbles.at(2, 3000)).toBe('second');
		expect(bubbles.at(3, 3000)).toBe('other');
		// The old line's life would have ended here; the new one's has not.
		expect(bubbles.at(2, bubbleMs('first') + 1)).toBe('second');
		expect(bubbles.at(2, 3000 + bubbleMs('second'))).toBeNull();
	});
});
