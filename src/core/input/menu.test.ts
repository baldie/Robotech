import { describe, expect, it } from 'vitest';
import { createPadMenu, stepFocus } from './menu';

function pad(pressed: number[] = [], y = 0, x = 0) {
	return {
		connected: true,
		mapping: 'standard',
		axes: [x, y, 0, 0],
		buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) }))
	};
}

describe('createPadMenu (#99)', () => {
	it('fires each intent once per press', () => {
		const menu = createPadMenu();
		expect(menu.poll([pad([13])])).toEqual(['down']);
		expect(menu.poll([pad([13])])).toEqual([]);
		expect(menu.poll([pad()])).toEqual([]);
		expect(menu.poll([pad([13])])).toEqual(['down']);
		expect(menu.poll([pad([0])])).toEqual(['confirm']);
		expect(menu.poll([pad([1])])).toEqual(['back']);
	});
	it('reads Start as both menu and back, so one button opens and closes', () => {
		const menu = createPadMenu();
		expect(menu.poll([pad([9])]).sort()).toEqual(['back', 'menu']);
		// Still held: the press that opened the menu cannot close it.
		expect(menu.poll([pad([9])])).toEqual([]);
	});
	it('takes the stick as up and down, with a release band against jitter', () => {
		const menu = createPadMenu();
		expect(menu.poll([pad([], -0.8)])).toEqual(['up']);
		expect(menu.poll([pad([], -0.4)])).toEqual([]);
		expect(menu.poll([pad([], -0.7)])).toEqual([]);
		expect(menu.poll([pad([], 0)])).toEqual([]);
		expect(menu.poll([pad([], 0.9)])).toEqual(['down']);
	});
	it('has nothing to say to the d-pad’s left and right: the menu has no slider (#3022)', () => {
		const menu = createPadMenu();
		for (const button of [14, 15]) expect(menu.poll([pad([button])])).toEqual([]);
	});
	it('ignores missing and non-standard pads', () => {
		const menu = createPadMenu();
		expect(menu.poll([null, { ...pad([0]), mapping: '' }])).toEqual([]);
	});
});

describe('stepFocus', () => {
	it('wraps at both ends and starts from the right end', () => {
		expect(stepFocus(0, 3, 'down')).toBe(1);
		expect(stepFocus(2, 3, 'down')).toBe(0);
		expect(stepFocus(0, 3, 'up')).toBe(2);
		expect(stepFocus(-1, 3, 'down')).toBe(0);
		expect(stepFocus(-1, 3, 'up')).toBe(2);
		expect(stepFocus(0, 0, 'down')).toBe(-1);
	});
});
