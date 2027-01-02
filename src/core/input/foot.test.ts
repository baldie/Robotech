import { describe, expect, it } from 'vitest';
import {
	FOOT_INPUT,
	footLook,
	footStick,
	isTap,
	lockOnClick,
	lockOnFoot,
	lockOnResume,
	onRadar,
	openMenuOnLookLost,
	RADAR_TOUCH,
	showLookPrompt,
	TAP
} from './foot';
import { PILOT } from '../onfoot/pilot';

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

	it('looks right and down for the thumb dragged right and down', () => {
		const thumb = footLook({ thumb: { x: 10, y: 10 }, stick: none, keys: none }, 16);
		expect(thumb.turn).toBeCloseTo(10 * FOOT_INPUT.thumb, 9);
		expect(thumb.tilt).toBeCloseTo(-10 * FOOT_INPUT.thumb, 9);
	});

	it('turns the look at a rate with the right stick or the arrows', () => {
		const second = footLook({ thumb: none, stick: { x: 1, y: -1 }, keys: none }, 1000);
		expect(second.turn).toBeCloseTo(FOOT_INPUT.stickRate, 9);
		expect(second.tilt).toBeCloseTo(FOOT_INPUT.stickRate, 9);
		const arrows = footLook({ thumb: none, stick: none, keys: { x: -1, y: 1 } }, 500);
		expect(arrows.turn).toBeCloseTo(-FOOT_INPUT.stickRate / 2, 9);
		expect(arrows.tilt).toBeCloseTo(FOOT_INPUT.stickRate / 2, 9);
	});
});

describe('the mouse looks on foot (#397)', () => {
	const still = { thumb: { x: 0, y: 0 }, stick: { x: 0, y: 0 }, keys: { x: 0, y: 0 } };

	it('turns right and tilts up from the mouse travel, at lookSensitivity a pixel', () => {
		const look = footLook({ ...still, mouse: { x: 100, y: -50 } }, 16);
		expect(look.turn).toBeCloseTo(100 * FOOT_INPUT.lookSensitivity, 9);
		expect(look.tilt).toBeCloseTo(50 * FOOT_INPUT.lookSensitivity, 9);
		// A full sweep of a 1920 px screen turns somewhere between a quarter and a whole turn.
		const sweep = footLook({ ...still, mouse: { x: 1920, y: 0 } }, 16).turn;
		expect(sweep).toBeGreaterThan(Math.PI / 2);
		expect(sweep).toBeLessThan(2 * Math.PI);
	});

	it('no mouse travel is no look, and the arrows still turn', () => {
		expect(footLook({ ...still, mouse: { x: 0, y: 0 } }, 16)).toEqual(footLook(still, 16));
		expect(footLook({ ...still, keys: { x: 1, y: 0 } }, 1000).turn).toBeCloseTo(
			FOOT_INPUT.stickRate,
			9
		);
	});

	it('the look tilts about 80 degrees each way, no further', () => {
		const deg = (r: number) => (r * 180) / Math.PI;
		expect(deg(PILOT.pitchMax)).toBeGreaterThan(75);
		expect(deg(PILOT.pitchMax)).toBeLessThanOrEqual(80);
		expect(deg(-PILOT.pitchMin)).toBeGreaterThan(75);
		expect(deg(-PILOT.pitchMin)).toBeLessThanOrEqual(80);
	});

	it('locks the pointer only on getting out, and lets it go on getting in', () => {
		expect(lockOnFoot(false, true, true)).toBe('request');
		expect(lockOnFoot(true, false, true)).toBe('release');
		expect(lockOnFoot(true, true, true)).toBeNull();
		expect(lockOnFoot(false, false, true)).toBeNull();
		// ?mouseaim=off: never asked for.
		expect(lockOnFoot(false, true, false)).toBeNull();
		expect(lockOnFoot(true, false, false)).toBe('release');
	});

	it('a click asks again only on foot, look on, not already locked', () => {
		expect(lockOnClick(true, true, false)).toBe(true);
		expect(lockOnClick(false, true, false)).toBe(false);
		expect(lockOnClick(true, false, false)).toBe(false);
		expect(lockOnClick(true, true, true)).toBe(false);
	});

	it('re-asks on resume only on foot, look on, mouse and unlocked (#4585)', () => {
		expect(lockOnResume(true, true, 'mouse', false)).toBe(true);
		expect(lockOnResume(false, true, 'mouse', false)).toBe(false);
		expect(lockOnResume(true, false, 'mouse', false)).toBe(false);
		expect(lockOnResume(true, true, 'touch', false)).toBe(false);
		expect(lockOnResume(true, true, 'mouse', true)).toBe(false);
	});

	it('shows "Click to look" only on foot with mouse look unlocked in live play (#4585)', () => {
		const base = {
			onFoot: true,
			enabled: true,
			device: 'mouse' as const,
			locked: false,
			live: true
		};
		expect(showLookPrompt(base)).toBe(true);
		expect(showLookPrompt({ ...base, locked: true })).toBe(false);
		expect(showLookPrompt({ ...base, onFoot: false })).toBe(false);
		expect(showLookPrompt({ ...base, enabled: false })).toBe(false);
		expect(showLookPrompt({ ...base, device: 'touch' })).toBe(false);
		expect(showLookPrompt({ ...base, device: 'gamepad' })).toBe(false);
		expect(showLookPrompt({ ...base, live: false })).toBe(false);
	});

	it('opens the menu on unexpected lock loss only in single player live on foot (#4585)', () => {
		const base = {
			onFoot: true,
			enabled: true,
			pointer: 'mouse' as const,
			shared: false,
			live: true
		};
		expect(openMenuOnLookLost(base)).toBe(true);
		expect(openMenuOnLookLost({ ...base, shared: true })).toBe(false);
		expect(openMenuOnLookLost({ ...base, onFoot: false })).toBe(false);
		expect(openMenuOnLookLost({ ...base, enabled: false })).toBe(false);
		expect(openMenuOnLookLost({ ...base, pointer: 'touch' })).toBe(false);
		expect(openMenuOnLookLost({ ...base, live: false })).toBe(false);
	});
});

describe('a still touch on the look half (#577): a tap, the use press', () => {
	const f = { x0: 100, y0: 100, x: 100, y: 100, t0: 0 };
	it('is a tap only while short and still; a long rest is no tap, and no radar either (#1477)', () => {
		expect(isTap(f, TAP.ms)).toBe(true);
		expect(isTap(f, TAP.ms + 1)).toBe(false);
		expect(isTap({ ...f, x: 100 + TAP.px + 1 }, 10)).toBe(false);
	});
});

describe('a finger on the radar (#1477): the suit radar held', () => {
	const radar = { left: 10, top: 50, width: 120, height: 120 };
	it('lands on the radar’s circle, not its square’s corners or off it', () => {
		expect(onRadar(70, 110, radar)).toBe(true);
		expect(onRadar(15, 110, radar)).toBe(true);
		expect(onRadar(12, 52, radar)).toBe(false);
		expect(onRadar(200, 110, radar)).toBe(false);
		expect(onRadar(70, 110, null)).toBe(false);
	});
	it('is a target at least 44 px across however small the radar is drawn', () => {
		expect(RADAR_TOUCH.minPx).toBeGreaterThanOrEqual(44);
		const tiny = { left: 100, top: 100, width: 20, height: 20 };
		expect(onRadar(110 + 21, 110, tiny)).toBe(true);
		expect(onRadar(110, 110 - 21, tiny)).toBe(true);
		expect(onRadar(110 + 23, 110, tiny)).toBe(false);
	});
	it('never takes a hidden or unsized radar', () => {
		expect(onRadar(0, 0, { left: 0, top: 0, width: 0, height: 0 })).toBe(false);
	});
});
