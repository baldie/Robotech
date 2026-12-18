import { describe, expect, it } from 'vitest';
import { cardQuery } from './card-query';

describe('cardQuery', () => {
	it('skips the launch intro so every panel shows the game, not the title screen (#100 review)', () => {
		expect(new URLSearchParams(cardQuery('stars=a')).get('intro')).toBe('0');
		expect(new URLSearchParams(cardQuery('stars=a')).get('stars')).toBe('a');
	});

	it('leaves an explicit intro= alone, so a card can still show the title on purpose', () => {
		expect(new URLSearchParams(cardQuery('intro=1&light=b')).get('intro')).toBe('1');
	});

	it('works with an empty query', () => {
		expect(cardQuery('')).toBe('intro=0&biomecard=off');
	});

	it('turns the biome card off unless the query names it (#2021)', () => {
		expect(new URLSearchParams(cardQuery('stars=a')).get('biomecard')).toBe('off');
		expect(new URLSearchParams(cardQuery('biomecard=on')).get('biomecard')).toBe('on');
	});
});
