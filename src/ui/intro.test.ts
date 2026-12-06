import { describe, expect, it } from 'vitest';
import { launchPrompt } from './intro';

describe('launchPrompt', () => {
	it('tells a mouse player they can click or press Space', () => {
		expect(launchPrompt('mouse')).toBe('Click or press Space to launch');
	});
	it('tells a pad player to press A', () => {
		expect(launchPrompt('gamepad')).toBe('Press A to launch');
	});
	it('tells a touch player how to launch and steer in one short line (#76)', () => {
		expect(launchPrompt('touch')).toBe('Tap to launch · drag to steer');
		expect(launchPrompt('touch', 'tilt')).toBe('Tap to launch · tilt to steer');
		for (const scheme of ['drag', 'tilt'] as const)
			expect(launchPrompt('touch', scheme).length).toBeLessThanOrEqual(32);
	});
});
