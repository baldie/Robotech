import { expect, it } from 'vitest';
import { ARMOUR, createArmour } from '../../core/drive/armour';
import { MISSILE } from '../../core/missile/missile';
import { armourLoaded } from './armourBars';
import { bindMissileButton, missilesLoaded } from './missileButton';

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

it('dims and fills as the armour reloads, with no Veritech on Earth to have pods (#3275)', () => {
	const classes = new Set<string>();
	const style = new Map<string, string>();
	const button = Object.assign(new EventTarget(), {
		classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) },
		style: { setProperty: (k: string, v: string) => style.set(k, v) }
	}) as unknown as HTMLElement;
	const missile = bindMissileButton(button, { pressMissile: () => {} });
	const armour = createArmour();
	const shown = (reloadMs: number, queued = 0) => {
		const missiles = { ...armour.missiles, reloadMs, queued };
		const loaded = armourLoaded({ armour: { ...armour, missiles } }, ARMOUR);
		const k = missilesLoaded(loaded, null, false);
		if (k !== null) missile.loaded(k);
		return [classes.has('reloading'), style.get('--reload')];
	};
	expect(shown(0, 2), 'the salvo leaving').toEqual([true, '0']);
	expect(shown(2500), 'half way').toEqual([true, '0.5']);
	expect(shown(0), 'ready').toEqual([false, '1']);
});

it('shows the Veritech’s pods when no armour is ridden, and nothing with neither (#221, #442)', () => {
	const pods = (reloadMs: number, queued = 0) => ({ reloadMs, queued });
	expect(missilesLoaded(null, pods(MISSILE.reloadMs / 2), false)).toBe(0.5);
	expect(missilesLoaded(null, pods(0, 1), false)).toBe(0);
	expect(missilesLoaded(null, pods(0), true)).toBe(0);
	expect(missilesLoaded(null, null, false)).toBeNull();
});
