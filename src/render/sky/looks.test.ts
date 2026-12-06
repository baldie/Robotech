import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, LOOKS, pickLook } from './looks';

describe('pickLook', () => {
	it('reads each look from ?stars=', () => {
		expect(pickLook('?stars=a').id).toBe('a');
		expect(pickLook('?stars=b').id).toBe('b');
		expect(pickLook('?stars=c').id).toBe('c');
	});

	it('tolerates case, whitespace and other parameters', () => {
		expect(pickLook('?debug=1&stars=C').id).toBe('c');
		expect(pickLook('?stars=%20a%20').id).toBe('a');
	});

	it('falls back to the default for missing or unknown values', () => {
		for (const search of [
			'',
			'?',
			'?stars=',
			'?stars=z',
			'?stars=toString',
			'?stars=constructor',
			'?stars=__proto__',
			'?other=a'
		]) {
			expect(pickLook(search)).toBe(LOOKS[DEFAULT_LOOK]);
		}
	});
});
