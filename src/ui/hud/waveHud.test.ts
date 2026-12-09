import { describe, expect, it } from 'vitest';
import { victoryPrompt, wavePips } from './waveHud';

describe('the wave pips (#447)', () => {
	it('light the wave on, fill the cleared ones, and blink the next while the ceiling rumbles', () => {
		expect(wavePips(3, 0, 'fighting')).toEqual(['on', 'ahead', 'ahead']);
		expect(wavePips(3, 0, 'quiet')).toEqual(['cleared', 'ahead', 'ahead']);
		expect(wavePips(3, 0, 'rumble')).toEqual(['cleared', 'coming', 'ahead']);
		expect(wavePips(3, 1, 'fighting')).toEqual(['cleared', 'on', 'ahead']);
		expect(wavePips(3, 2, 'won')).toEqual(['cleared', 'cleared', 'cleared']);
	});
});

describe('the victory prompt (#447)', () => {
	it('names the press for the device in hand', () => {
		expect(victoryPrompt('touch')).toBe('Tap to fly again');
		expect(victoryPrompt('mouse')).toBe('Press R to fly again');
	});
});
