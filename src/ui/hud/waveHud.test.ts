import { describe, expect, it } from 'vitest';
import { earthVictoryChoices, victoryChoices, waveCounter, wavePips } from './waveHud';

describe('the wave pips (#447)', () => {
	it('light the wave on, fill the cleared ones, and blink the next while the ceiling rumbles', () => {
		expect(wavePips(3, 0, 'fighting')).toEqual(['on', 'ahead', 'ahead']);
		expect(wavePips(3, 0, 'quiet')).toEqual(['cleared', 'ahead', 'ahead']);
		expect(wavePips(3, 0, 'rumble')).toEqual(['cleared', 'coming', 'ahead']);
		expect(wavePips(3, 1, 'fighting')).toEqual(['cleared', 'on', 'ahead']);
		expect(wavePips(3, 2, 'won')).toEqual(['cleared', 'cleared', 'cleared']);
	});
});

describe('the Victory choice (#1590)', () => {
	it('offers Endless; the next level is hidden while there is one biome', () => {
		expect(victoryChoices(null).map((c) => c.id)).toEqual(['endless', 'again']);
		expect(victoryChoices(null)[0]!.label).toBe('Go for high score (Endless wave)');
	});

	it('shows Continue to next level once a next biome exists', () => {
		const ids = victoryChoices('next-biome').map((c) => c.id);
		expect(ids).toContain('next');
		expect(victoryChoices('next-biome').find((c) => c.id === 'next')!.label).toBe(
			'Continue to next level'
		);
	});

	it('counts the wave in endless, from one', () => {
		expect(waveCounter(3)).toBe('Wave 4');
		expect(waveCounter(6)).toBe('Wave 7');
	});

	it('on Earth (#3411), offers Finish and Endless, with no Continue to next level or Fly again', () => {
		expect(earthVictoryChoices()).toEqual([
			{ id: 'finish', label: 'Finish' },
			{ id: 'endless', label: 'Go for high score (Endless wave)' }
		]);
	});
});
