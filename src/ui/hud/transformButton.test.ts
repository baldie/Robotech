import { expect, it } from 'vitest';
import { bindBattloidButton, bindTransformButton } from './transformButton';

function emitter(button: EventTarget) {
	return (type: string, fields = {}) => {
		const event = Object.assign(new Event(type, { cancelable: true }), fields);
		button.dispatchEvent(event);
		return event;
	};
}

function setup() {
	const button = new EventTarget() as unknown as HTMLElement;
	const calls: string[] = [];
	bindTransformButton(
		button,
		{
			pressTransform: () => calls.push('tap'),
			pressTransformDown: () => calls.push('down'),
			pressTransformUp: () => calls.push('up')
		},
		() => calls.push('refocus')
	);
	return { calls, emit: emitter(button) };
}

function setupBattloid() {
	const button = new EventTarget() as unknown as HTMLElement;
	const calls: string[] = [];
	bindBattloidButton(button, { pressBattloid: () => calls.push('battloid') }, () =>
		calls.push('refocus')
	);
	return { calls, emit: emitter(button) };
}

it('never lets a press give the button focus (#315 review)', () => {
	const { emit } = setup();
	expect(emit('pointerdown').defaultPrevented).toBe(true);
	expect(emit('mousedown').defaultPrevented).toBe(true);
	expect(emit('contextmenu').defaultPrevented).toBe(true);
});

it('cancels the touchstart, so iOS shows no callout, selection or magnifier (#324)', () => {
	for (const { emit } of [setup(), setupBattloid()]) {
		expect(emit('touchstart').defaultPrevented).toBe(true);
		expect(emit('contextmenu').defaultPrevented).toBe(true);
		expect(emit('selectstart').defaultPrevented).toBe(true);
	}
});

it('goes down on the press and up on the release, and a pointer click adds nothing', () => {
	const { calls, emit } = setup();
	emit('pointerdown', { pointerType: 'mouse' });
	emit('pointerup', { pointerType: 'mouse' });
	emit('click', { detail: 1 });
	expect(calls).toEqual(['down', 'up', 'refocus']);
});

it('a finger is a plain tap at once, never a hold (#324)', () => {
	const { calls, emit } = setup();
	emit('pointerdown', { pointerType: 'touch' });
	emit('pointerup', { pointerType: 'touch' });
	emit('pointerleave', { pointerType: 'touch' });
	expect(calls).toEqual(['tap', 'refocus']);
});

it('a keyboard click (detail 0) is a tap', () => {
	const { calls, emit } = setup();
	emit('click', { detail: 0 });
	expect(calls).toEqual(['tap', 'refocus']);
});

it('the Battloid button presses once per tap, and keeps no focus (#324)', () => {
	const { calls, emit } = setupBattloid();
	expect(emit('pointerdown', { pointerType: 'touch' }).defaultPrevented).toBe(true);
	emit('pointerup', { pointerType: 'touch' });
	expect(calls).toEqual(['battloid', 'refocus']);
	emit('click', { detail: 0 });
	expect(calls).toEqual(['battloid', 'refocus', 'battloid', 'refocus']);
});
