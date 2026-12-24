import { describe, expect, it } from 'vitest';
import { pickMeterBg } from './meterBg';

describe('pickMeterBg (#2844)', () => {
	it('is black with no word, so today looks the same', () => {
		expect(pickMeterBg('')).toBe('black');
		expect(pickMeterBg('?meterbg=black')).toBe('black');
	});
	it('reads translucent and invisible', () => {
		expect(pickMeterBg('?meterbg=translucent')).toBe('translucent');
		expect(pickMeterBg('?x=1&meterbg=invisible')).toBe('invisible');
	});
	it('reads any other word as black', () => {
		expect(pickMeterBg('?meterbg=clear')).toBe('black');
	});
});
