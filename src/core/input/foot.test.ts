import { describe, expect, it } from 'vitest';
import { FOOT_INPUT, footLook, footStick } from './foot';

const none = { x: 0, y: 0 };

describe('on-foot controls (#222)', () => {
	it('reads the move thumb as a stick from where it landed, and sprints past the gate', () => {
		expect(footStick(0, 0, 100)).toEqual({ forward: 0, right: 0, sprint: false });
		expect(footStick(5, 5, 100)).toEqual({ forward: 0, right: 0, sprint: false });
		const up = footStick(0, -100, 100);
		expect(up.forward).toBeCloseTo(1, 6);
		expect(up.right).toBeCloseTo(0, 6);
		expect(up.sprint).toBe(false);
		const half = footStick(56, 0, 100);
		expect(half.right).toBeGreaterThan(0.4);
		expect(half.right).toBeLessThan(0.6);
		expect(footStick(0, -100 * FOOT_INPUT.sprintGate, 100).sprint).toBe(true);
	});

	it('looks right and up for the mouse moved right and up, and the thumb the same', () => {
		const mouse = footLook({ mouse: { x: 100, y: -50 }, thumb: none, stick: none, keys: none }, 16);
		expect(mouse.turn).toBeCloseTo(100 * FOOT_INPUT.mouse, 9);
		expect(mouse.tilt).toBeCloseTo(50 * FOOT_INPUT.mouse, 9);
		const thumb = footLook({ mouse: none, thumb: { x: 10, y: 10 }, stick: none, keys: none }, 16);
		expect(thumb.turn).toBeGreaterThan(0);
		expect(thumb.tilt).toBeLessThan(0);
	});

	it('turns the look at a rate with the right stick or the arrows', () => {
		const second = footLook({ mouse: none, thumb: none, stick: { x: 1, y: -1 }, keys: none }, 1000);
		expect(second.turn).toBeCloseTo(FOOT_INPUT.stickRate, 9);
		expect(second.tilt).toBeCloseTo(FOOT_INPUT.stickRate, 9);
		const arrows = footLook({ mouse: none, thumb: none, stick: none, keys: { x: -1, y: 1 } }, 500);
		expect(arrows.turn).toBeCloseTo(-FOOT_INPUT.stickRate / 2, 9);
		expect(arrows.tilt).toBeCloseTo(FOOT_INPUT.stickRate / 2, 9);
	});
});
