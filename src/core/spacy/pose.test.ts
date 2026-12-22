import { describe, expect, it } from 'vitest';
import { pickShotLift } from './pose';

describe('?shotlift= (#1478)', () => {
	it('reads how far down the deck starts, clamped; null without the word', () => {
		expect(pickShotLift('')).toBeNull();
		expect(pickShotLift('?shotlift=')).toBeNull();
		expect(pickShotLift('?shotlift=x')).toBeNull();
		expect(pickShotLift('?shotlift=0.4')).toBe(0.4);
		expect(pickShotLift('?shotlift=3')).toBe(1);
		expect(pickShotLift('?shotlift=-1')).toBe(0);
	});
});
