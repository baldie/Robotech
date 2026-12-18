import { describe, expect, it } from 'vitest';
import { padEdit, PAD_LETTERS, prefillName } from './nameEdit';

describe('the high-score name on a pad (#1589)', () => {
	it('turns the letter under the caret, adding one at the end', () => {
		expect(padEdit({ text: '', caret: 0 }, 'up')).toEqual({ text: 'A', caret: 0 });
		expect(padEdit({ text: '', caret: 0 }, 'down')).toEqual({ text: '-', caret: 0 });
		expect(padEdit({ text: 'MAX', caret: 1 }, 'up')).toEqual({ text: 'MBX', caret: 1 });
		// Lower case reads as its capital.
		expect(padEdit({ text: 'max', caret: 0 }, 'up')).toEqual({ text: 'Nax', caret: 0 });
		// Wraps at the ends.
		const last = PAD_LETTERS.at(-1)!;
		expect(padEdit({ text: last, caret: 0 }, 'up')).toEqual({ text: ' ', caret: 0 });
	});

	it("moves the caret, never past the end or the name's length", () => {
		expect(padEdit({ text: 'AB', caret: 0 }, 'left').caret).toBe(0);
		expect(padEdit({ text: 'AB', caret: 1 }, 'right').caret).toBe(2);
		expect(padEdit({ text: 'AB', caret: 2 }, 'right').caret).toBe(2);
		const full = 'ABCDEFGHIJKLMNOP';
		expect(padEdit({ text: full, caret: 15 }, 'right').caret).toBe(15);
	});

	it('deletes the letter before the caret, or the first', () => {
		expect(padEdit({ text: 'ABC', caret: 2 }, 'delete')).toEqual({ text: 'AC', caret: 1 });
		expect(padEdit({ text: 'ABC', caret: 0 }, 'delete')).toEqual({ text: 'BC', caret: 0 });
		expect(padEdit({ text: '', caret: 0 }, 'delete')).toEqual({ text: '', caret: 0 });
	});

	it('opens with the multiplayer name, else the last name, else nothing', () => {
		expect(prefillName('Max', 'Rick')).toBe('Max');
		expect(prefillName('  ', 'Rick')).toBe('Rick');
		expect(prefillName(null, null)).toBe('');
		expect(prefillName('A very long pilot name', null)).toBe('A very long pilo');
	});
});
