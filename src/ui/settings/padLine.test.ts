import { describe, expect, it } from 'vitest';
import { padLine } from './padLine';

const pad = (id: string, mapping = 'standard', connected = true) => ({ id, mapping, connected });

describe('the menu’s gamepad line (#3048)', () => {
	it('says nothing with no pad: empty slots, and one that has gone', () => {
		expect(padLine([])).toBe('');
		expect(padLine([null, null])).toBe('');
		expect(padLine([pad('Gone', 'standard', false)])).toBe('');
	});
	it('names a pad the game reads', () => {
		expect(padLine([null, pad('Xbox 360 Controller')])).toBe('Xbox 360 Controller: ready');
	});
	it('says so when the browser gives a pad no standard layout, so the game cannot read it', () => {
		const said = padLine([pad('USB Joystick', '')]);
		expect(said).toContain('USB Joystick');
		expect(said).toMatch(/cannot read/);
		expect(said).not.toMatch(/ready/);
	});
	it('names every pad, one a line, and one with no name', () => {
		expect(padLine([pad('A'), pad('', '')]).split('\n')).toEqual([
			'A: ready',
			expect.stringMatching(/^Unnamed gamepad: .*cannot read/)
		]);
	});
});
