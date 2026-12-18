import { describe, expect, it } from 'vitest';
import { noCard } from './noCard';

describe('noCard (#2021)', () => {
	it('turns the biome card off for a check', () => {
		expect(noCard('')).toBe('biomecard=off');
		expect(noCard('intro=0&at=street')).toBe('intro=0&at=street&biomecard=off');
	});

	it('leaves a query that names the card alone', () => {
		expect(noCard('biomecard=on&intro=0')).toBe('biomecard=on&intro=0');
		expect(noCard('intro=0&biomecard=off')).toBe('intro=0&biomecard=off');
	});
});
