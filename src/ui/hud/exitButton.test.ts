import { expect, it } from 'vitest';
import { bindExitButton } from './exitButton';

function setup(column: Record<string, boolean> = {}) {
	const released: number[] = [];
	const slots: string[] = [];
	const doc = { getElementById: (id: string) => (id in column ? { hidden: !column[id] } : null) };
	const button = Object.assign(new EventTarget(), {
		hidden: true,
		textContent: '',
		ownerDocument: doc,
		style: { setProperty: (_: string, v: string) => slots.push(v) },
		releasePointerCapture: (id: number) => released.push(id)
	}) as unknown as HTMLElement;
	let presses = 0;
	const exit = bindExitButton(button, { pressExit: () => presses++ });
	const emit = (type: string, init: Record<string, unknown> = {}) => {
		const event = Object.assign(new Event(type, { cancelable: true }), init);
		button.dispatchEvent(event);
		return event;
	};
	return { emit, exit, button, released, slots, presses: () => presses };
}

it('never takes focus or brings up a callout (#222, as the thumb column)', () => {
	const { emit } = setup();
	for (const type of [
		'pointerdown',
		'mousedown',
		'contextmenu',
		'touchstart',
		'selectstart',
		'dragstart'
	])
		expect(emit(type).defaultPrevented).toBe(true);
});

it('presses once a tap', () => {
	const { emit, presses } = setup();
	emit('pointerdown');
	emit('pointerup');
	expect(presses()).toBe(1);
});

it('reads Get out or Get in, and hides with nothing on offer', () => {
	const { exit, button } = setup();
	exit.show('out');
	expect(button.hidden).toBe(false);
	expect(button.textContent).toBe('Get out');
	exit.show('in');
	expect(button.textContent).toBe('Get in');
	exit.show(null);
	expect(button.hidden).toBe(true);
});

it('sits one slot above the thumb buttons showing, at the foot with none', () => {
	const shown = setup({ transform: true, battloid: false, fire: true });
	shown.exit.show('out');
	expect(shown.slots.at(-1)).toBe('2');
	const alone = setup({ transform: false, battloid: false, fire: false });
	alone.exit.show('in');
	expect(alone.slots.at(-1)).toBe('0');
});

it('lets go of its pointer when hidden mid-press', () => {
	const { emit, exit, released } = setup();
	exit.show('out');
	emit('gotpointercapture', { pointerId: 7 });
	exit.show(null);
	expect(released).toEqual([7]);
});

it('says when it is held and let go (#446: hold to repair), and lets go when hidden', () => {
	const held: boolean[] = [];
	const button = Object.assign(new EventTarget(), {
		hidden: true,
		textContent: '',
		ownerDocument: { getElementById: () => null },
		style: { setProperty: () => {} }
	}) as unknown as HTMLElement;
	const exit = bindExitButton(button, { pressExit: () => {}, holdExit: (on) => held.push(on) });
	exit.show('repair');
	expect(button.textContent).toBe('Hold: repair');
	button.dispatchEvent(
		Object.assign(new Event('pointerdown', { cancelable: true }), { pointerId: 3 })
	);
	expect(held).toEqual([true]);
	button.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 3 }));
	expect(held).toEqual([true, false]);
	button.dispatchEvent(
		Object.assign(new Event('pointerdown', { cancelable: true }), { pointerId: 4 })
	);
	exit.show(null);
	expect(held.at(-1)).toBe(false);
	exit.show('kit');
	expect(button.textContent).toBe('Take repair kit');
});

it("reads Take cover and Leave cover for Battloid's cover (#689), and a tap presses it", () => {
	const { exit, button, emit, presses } = setup();
	exit.show('cover');
	expect(button.hidden).toBe(false);
	expect(button.textContent).toBe('Take cover');
	emit('pointerdown');
	expect(presses()).toBe(1);
	exit.show('rise');
	expect(button.textContent).toBe('Leave cover');
});

it("reads Reach in for Battloid's reach (#701), and a tap presses it", () => {
	const { exit, button, emit, presses } = setup();
	exit.show('reach');
	expect(button.hidden).toBe(false);
	expect(button.textContent).toBe('Reach in');
	emit('pointerdown');
	expect(presses()).toBe(1);
});

it('reads Grapple for a battle pod close in front of Battloid (#703), and a tap presses it', () => {
	const { exit, button, emit, presses } = setup();
	exit.show('grapple');
	expect(button.hidden).toBe(false);
	expect(button.textContent).toBe('Grapple');
	emit('pointerdown');
	expect(presses()).toBe(1);
});
