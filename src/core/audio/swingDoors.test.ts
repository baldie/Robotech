import { expect, it } from 'vitest';
import { SWING_SOUND, swingGain } from './swingDoors';

it('a wooden door (#3366) is louder the harder it is shoved, and quieter further off', () => {
	const at = (speed: number, d: number) => swingGain({ kind: 'push', speed }, d);
	expect(at(SWING_SOUND.full, 1)).toBeCloseTo(SWING_SOUND.gain.push);
	expect(at(1, 1)).toBeLessThan(at(3, 1));
	expect(at(3, 20)).toBeLessThan(at(3, 5));
	expect(at(3, SWING_SOUND.far)).toBe(0);
});
