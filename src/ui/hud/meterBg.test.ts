import { describe, expect, it } from 'vitest';
import { pickMeterBg } from './meterBg';

describe('pickMeterBg (#2844, #3020)', () => {
	it('is translucent with no word, and black is the kill switch', () => {
		expect(pickMeterBg('')).toBe('translucent');
		expect(pickMeterBg('?x=1&meterbg=translucent')).toBe('translucent');
		expect(pickMeterBg('?meterbg=black')).toBe('black');
		expect(pickMeterBg('?meterbg=BLACK')).toBe('black');
	});
	it('no longer knows invisible, nor any other word', () => {
		expect(pickMeterBg('?meterbg=invisible')).toBe('translucent');
		expect(pickMeterBg('?meterbg=clear')).toBe('translucent');
	});
});
