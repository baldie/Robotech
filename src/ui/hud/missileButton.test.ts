import { expect, it } from 'vitest';
import { bindMissileButton } from './missileButton';

function setup() {
	const released: number[] = [];
	const button = Object.assign(new EventTarget(), {
		hidden: true,
		releasePointerCapture: (id: number) => released.push(id)
	}) as unknown as HTMLElement;
	let presses = 0;
	const missile = bindMissileButton(button, { pressMissile: () => presses++ });
	const emit = (type: string, init: Record<string, unknown> = {}) => {
		const event = Object.assign(new Event(type, { cancelable: true }), init);
		button.dispatchEvent(event);
		return event;
	};
	return { emit, missile, button, released, presses: () => presses };
}

it('never lets a press give the button focus, nor a long press a callout (#221, as #220)', () => {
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

it('launches once a press', () => {
	const { emit, presses } = setup();
	emit('pointerdown');
	emit('pointerup');
	expect(presses()).toBe(1);
	emit('pointerdown');
	expect(presses()).toBe(2);
});

it('lets the pointer go when it hides mid-press', () => {
	const { emit, missile, button, released } = setup();
	missile.show(true);
	expect(button.hidden).toBe(false);
	emit('pointerdown', { pointerId: 7 });
	emit('gotpointercapture', { pointerId: 7 });
	missile.show(false);
	expect(button.hidden).toBe(true);
	expect(released).toEqual([7]);
});

it('names itself for what the bay holds (#1298)', () => {
	const { missile, button } = setup();
	missile.bay('dumbfire');
	expect(button.textContent).toBe('Heavy Rocket');
	missile.bay('salvo');
	expect(button.textContent).toBe('Swarm Missiles');
});
