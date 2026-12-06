import { describe, expect, it } from 'vitest';
import { keyPitch, pitchInvert, WHEEL_STEP, wheelInvert, wheelThrottle } from './desktop';

const notch = (deltaY: number, extra = {}) => ({
	deltaX: 0,
	deltaY,
	deltaMode: 0,
	shiftKey: false,
	ctrlKey: false,
	...extra
});

describe('keyPitch (#123)', () => {
	it('noses up on W and down on S, as David wrote them', () => {
		expect(keyPitch(true, false, false)).toBe(1);
		expect(keyPitch(false, true, false)).toBe(-1);
		expect(keyPitch(true, true, false)).toBe(0);
		expect(keyPitch(false, false, false)).toBe(0);
	});
	it('flips under ?pitch=invert', () => {
		expect(keyPitch(true, false, true)).toBe(-1);
		expect(keyPitch(false, true, true)).toBe(1);
	});
});

describe('pitchInvert', () => {
	it('reads ?pitch=invert and nothing else', () => {
		expect(pitchInvert('')).toBe(false);
		expect(pitchInvert('?pitch=invert')).toBe(true);
		expect(pitchInvert('?touch=tilt&pitch=invert')).toBe(true);
		expect(pitchInvert('?pitch=normal')).toBe(false);
	});
});

describe('wheelInvert', () => {
	it('reads ?wheel=invert and nothing else', () => {
		expect(wheelInvert('')).toBe(false);
		expect(wheelInvert('?wheel=invert&pitch=invert')).toBe(true);
		expect(wheelInvert('?wheel=natural')).toBe(false);
	});
});

describe('wheelThrottle (#123)', () => {
	it('reads deltaMode before the deltas (Firefox reports lines only then)', () => {
		const order: string[] = [];
		const spy = {
			get deltaMode() {
				order.push('mode');
				return 1;
			},
			get deltaY() {
				order.push('y');
				return -3;
			},
			deltaX: 0,
			shiftKey: false,
			ctrlKey: false
		};
		expect(wheelThrottle(spy)).toBeCloseTo(0.05);
		expect(order[0]).toBe('mode');
	});
	it('flips for natural scrolling when asked', () => {
		expect(wheelThrottle(notch(100), true)).toBeCloseTo(0.05);
	});
	it('steps one notch per mouse-wheel click, forward to open up', () => {
		expect(WHEEL_STEP).toBe(0.05);
		expect(wheelThrottle(notch(-100))).toBeCloseTo(0.05);
		expect(wheelThrottle(notch(100))).toBeCloseTo(-0.05);
		// Firefox reports lines: three per click.
		expect(wheelThrottle(notch(3, { deltaMode: 1 }))).toBeCloseTo(-0.05);
	});
	it('takes a trackpad swipe continuously, at a sane total', () => {
		// A brisk two-finger swipe: ~40 events of ~10 px.
		let total = 0;
		for (let i = 0; i < 40; i++) total += wheelThrottle(notch(-10));
		expect(total).toBeCloseTo(0.2);
		expect(wheelThrottle(notch(-1))).toBeGreaterThan(0);
	});
	it('caps a single event so page mode or a flung wheel cannot jump the throttle', () => {
		expect(wheelThrottle(notch(-1, { deltaMode: 2 }))).toBeCloseTo(3 * WHEEL_STEP);
		expect(wheelThrottle(notch(5000))).toBeCloseTo(-3 * WHEEL_STEP);
	});
	it('reads the horizontal delta only when Shift turned the wheel sideways', () => {
		expect(wheelThrottle(notch(0, { deltaX: -100, shiftKey: true }))).toBeCloseTo(0.05);
		expect(wheelThrottle(notch(0, { deltaX: -100 }))).toBe(0);
	});
	it('ignores a pinch (ctrl + wheel)', () => {
		expect(wheelThrottle(notch(-100, { ctrlKey: true }))).toBe(0);
	});
});
