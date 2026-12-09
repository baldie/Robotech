import { describe, expect, it } from 'vitest';
import { miaPrompt } from './mia';

describe('the MIA prompt (#441)', () => {
	it('names the press for the device in hand', () => {
		expect(miaPrompt('touch')).toBe('Tap to fly again');
		expect(miaPrompt('mouse')).toBe('Press R to fly again');
		expect(miaPrompt('gamepad')).toMatch(/^Press \S+ to fly again$/);
	});
});
