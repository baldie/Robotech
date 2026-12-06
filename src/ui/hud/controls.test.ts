import { describe, expect, it } from 'vitest';
import { controlsHint } from './controls';

describe('controlsHint', () => {
	it('keeps the desktop and pad lines', () => {
		expect(controlsHint('mouse', 'drag')).toBe(
			'Mouse / arrows steer · A/D roll · W/S throttle · Shift boost'
		);
		expect(controlsHint('gamepad', 'tilt')).toBe(
			'Left stick steer · LB/RB roll · LT/RT throttle · A boost'
		);
	});
	it('names the touch scheme in force (#76)', () => {
		expect(controlsHint('touch', 'drag')).toBe('Drag to steer · second finger up/down throttle');
		expect(controlsHint('touch', 'tilt')).toBe('Tilt to steer · hold to boost · two fingers brake');
	});
});
