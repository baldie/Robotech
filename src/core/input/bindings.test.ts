import { describe, expect, it } from 'vitest';
import { controlRows, FLIGHT_KEYS, KEYS, keyName, keyOf, PAD, padOf } from './bindings';

describe('the binding table (#99)', () => {
	it('names keys the way a player reads them', () => {
		expect(keyName('KeyW')).toBe('W');
		expect(keyName('ArrowUp')).toBe('↑');
		expect(keyName('ShiftRight')).toBe('Shift');
		expect(keyName('Escape')).toBe('Esc');
		expect(keyName('Space')).toBe('Space');
		expect(keyOf('pitchForward')).toBe('W');
		expect(padOf('rollLeft')).toBe('LB');
		expect(padOf('menu')).toBe('Start');
	});
	it('flies on the flight keys only: Esc, Space and Enter stay the page’s', () => {
		for (const code of ['KeyW', 'KeyS', 'ArrowLeft', 'KeyA', 'KeyR', 'KeyF', 'ShiftLeft'])
			expect(FLIGHT_KEYS.has(code)).toBe(true);
		for (const code of ['Escape', 'Space', 'Enter', 'Tab'])
			expect(FLIGHT_KEYS.has(code)).toBe(false);
	});
	it('gives no key two flight jobs', () => {
		const flight = [...FLIGHT_KEYS];
		const uses = flight.map(
			(code) =>
				Object.entries(KEYS).filter(
					([action, codes]) =>
						!['menu', 'replay', 'launch'].includes(action) &&
						(codes as readonly string[]).includes(code)
				).length
		);
		expect(uses.every((n) => n === 1)).toBe(true);
	});
	it('closes the menu with the button that opens it', () => {
		expect(PAD.back).toContain(PAD.menu[0]);
	});
});

describe('controlRows (#128)', () => {
	it('lists every device for each action, from the table', () => {
		const rows = controlRows('drag', false);
		expect(rows.map((r) => r.action)).toEqual([
			'Turn',
			'Nose down / up',
			'Roll',
			'Throttle',
			'Boost',
			'Menu'
		]);
		const pitch = rows[1]!;
		expect(pitch.keys).toBe('W / S · ↑ ↓');
		expect(rows[2]).toMatchObject({ keys: 'A / D', pad: 'LB / RB' });
		expect(rows[5]).toMatchObject({ keys: 'Esc', pad: 'Start', touch: 'Menu button' });
		for (const row of rows) for (const cell of Object.values(row)) expect(cell).not.toBe('');
	});
	it('follows the invert toggle and the touch scheme', () => {
		expect(controlRows('drag', true)[1]!.keys).toBe('S / W · ↓ ↑');
		expect(controlRows('drag', false)[1]!.pad).toBe('Left stick forward / back');
		expect(controlRows('drag', true)[1]!.pad).toBe('Left stick back / forward');
		expect(controlRows('tilt', false)[0]!.touch).toBe('Tilt left / right');
		expect(controlRows('drag', false)[0]!.touch).toBe('Drag left / right');
	});
});
