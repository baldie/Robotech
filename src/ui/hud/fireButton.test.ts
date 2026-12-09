import { expect, it } from 'vitest';
import { bindFireButton } from './fireButton';

function setup() {
	const button = Object.assign(new EventTarget(), { hidden: true }) as unknown as HTMLElement;
	const calls: boolean[] = [];
	const fire = bindFireButton(button, { pressFire: (down) => calls.push(down) });
	const emit = (type: string) => {
		const event = new Event(type, { cancelable: true });
		button.dispatchEvent(event);
		return event;
	};
	return { calls, emit, fire, button };
}

it('never lets a press give the button focus (#220, as #315)', () => {
	const { emit } = setup();
	expect(emit('pointerdown').defaultPrevented).toBe(true);
	expect(emit('mousedown').defaultPrevented).toBe(true);
	expect(emit('contextmenu').defaultPrevented).toBe(true);
});

it('cancels the touchstart, so iOS shows no callout, selection or magnifier (#324)', () => {
	const { emit } = setup();
	expect(emit('touchstart').defaultPrevented).toBe(true);
	expect(emit('selectstart').defaultPrevented).toBe(true);
});

it('holds the trigger from the press to the release, a cancel or the finger sliding off', () => {
	for (const release of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) {
		const { calls, emit } = setup();
		emit('pointerdown');
		emit(release);
		expect(calls).toEqual([true, false]);
	}
});

it('lets go when it hides mid-press (#220 review)', () => {
	const { calls, emit, fire, button } = setup();
	fire.show(true);
	expect(button.hidden).toBe(false);
	emit('pointerdown');
	fire.show(false);
	expect(button.hidden).toBe(true);
	expect(calls).toEqual([true, false]);
	// Hiding it again says nothing more.
	fire.show(false);
	expect(calls).toEqual([true, false]);
});
