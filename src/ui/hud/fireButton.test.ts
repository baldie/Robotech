import { expect, it } from 'vitest';
import { bindFireButton } from './fireButton';

function setup() {
	const button = new EventTarget() as unknown as HTMLElement;
	const calls: boolean[] = [];
	bindFireButton(button, { pressFire: (down) => calls.push(down) });
	const emit = (type: string) => {
		const event = new Event(type, { cancelable: true });
		button.dispatchEvent(event);
		return event;
	};
	return { calls, emit };
}

it('never lets a press give the button focus (#220, as #315)', () => {
	const { emit } = setup();
	expect(emit('pointerdown').defaultPrevented).toBe(true);
	expect(emit('mousedown').defaultPrevented).toBe(true);
	expect(emit('contextmenu').defaultPrevented).toBe(true);
});

it('holds the trigger from the press to the release, a cancel or the finger sliding off', () => {
	for (const release of ['pointerup', 'pointercancel', 'pointerleave']) {
		const { calls, emit } = setup();
		emit('pointerdown');
		emit(release);
		expect(calls).toEqual([true, false]);
	}
});
