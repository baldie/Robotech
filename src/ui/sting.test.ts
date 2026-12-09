import { describe, expect, it } from 'vitest';
import { pickSting } from './sting';

describe('the spotted sting (#449)', () => {
	it('is the drop unless the Options choice says otherwise', () => {
		expect(pickSting('')).toBe('drop');
		expect(pickSting('?sting=stab')).toBe('stab');
		expect(pickSting('?sting=heart')).toBe('heart');
		expect(pickSting('?sting=nonsense')).toBe('drop');
	});
});
