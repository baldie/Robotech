import { describe, expect, it } from 'vitest';
import { launchPrompt } from './intro';

describe('launchPrompt', () => {
	it('tells a mouse or touch player they can click (a tap is a click)', () => {
		expect(launchPrompt(false)).toBe('Click or press Space to launch');
	});
	it('tells a pad player to press A', () => {
		expect(launchPrompt(true)).toBe('Press A to launch');
	});
});
