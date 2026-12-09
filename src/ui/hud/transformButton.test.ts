import { expect, it } from 'vitest';
import { bindTransformButton } from './transformButton';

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
	const emit = (type: string, fields = {}) => {
		const event = Object.assign(new Event(type, { cancelable: true }), fields);
		button.dispatchEvent(event);
		return event;
	};
	return { calls, emit };
}

it('never lets a press give the button focus (#315 review)', () => {
	const { emit } = setup();
	expect(emit('pointerdown').defaultPrevented).toBe(true);
	expect(emit('mousedown').defaultPrevented).toBe(true);
	expect(emit('contextmenu').defaultPrevented).toBe(true);
});

it('goes down on the press and up on the release, and a pointer click adds nothing', () => {
	const { calls, emit } = setup();
	emit('pointerdown');
	emit('pointerup');
	emit('click', { detail: 1 });
	expect(calls).toEqual(['down', 'up', 'refocus']);
});

it('a keyboard click (detail 0) is a tap', () => {
	const { calls, emit } = setup();
	emit('click', { detail: 0 });
	expect(calls).toEqual(['tap', 'refocus']);
});
