import { describe, expect, it } from 'vitest';
import { controlsHint, footHint } from './controls';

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
	it('says when tilt was wanted but motion is off, and drag steers instead (#182)', () => {
		expect(controlsHint('touch', 'drag', true)).toBe(
			'Motion off: drag to steer · second finger up/down throttle'
		);
		expect(controlsHint('mouse', 'drag', true)).toBe(controlsHint('mouse', 'drag'));
	});
});

describe('controlsHint with Guardian mode (#218)', () => {
	it('adds the transform where it works', () => {
		expect(controlsHint('mouse', 'drag', false, true)).toBe(
			'Mouse turn · W/S pitch · A/D roll · Wheel throttle · Shift boost · E transform'
		);
		expect(controlsHint('gamepad', 'drag', false, true)).toMatch(/ · Y transform$/);
		// Touch has its button on screen.
		expect(controlsHint('touch', 'drag', false, true)).toBe(controlsHint('touch', 'drag'));
	});
});

describe('controlsHint with Battloid mode (#219)', () => {
	it('names the hold beside the transform (#315)', () => {
		expect(controlsHint('mouse', 'drag', false, true, true)).toMatch(
			/ · E transform · hold E Battloid$/
		);
		expect(controlsHint('gamepad', 'drag', false, true, true)).toMatch(
			/ · Y transform · hold Y Battloid$/
		);
		expect(controlsHint('touch', 'drag', false, true, true)).toBe(controlsHint('touch', 'drag'));
	});
});

describe('the on-foot reminder (#222)', () => {
	it('names the run, the look and the way back in, for each device', () => {
		expect(footHint('mouse')).toBe('WASD run · Mouse look · Shift sprint · G get in');
		expect(footHint('gamepad')).toBe('Left stick run · Right stick look · A sprint · B get in');
		expect(footHint('touch')).toBe('Left thumb run · right thumb look');
	});
});
