import { describe, expect, it } from 'vitest';
import { controlsHint } from './controls';

describe('controlsHint', () => {
	it('keeps the desktop (#123) and pad lines', () => {
		expect(controlsHint('mouse', 'drag')).toBe(
			'Mouse turn · W/S pitch · A/D roll · Wheel throttle · Shift boost'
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
