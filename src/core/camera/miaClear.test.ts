/** The MIA camera never swings into a building as it turns to the killer (#3090). */
import { describe, expect, it } from 'vitest';
import { boxAt, miaCity, miaEyes, type Kill } from './miaClear.checks';

/** The issue's kill: a Battloid by building 493 of city 1, shot from its side over a clear line. */
const KILL: Kill = {
	at: { x: 412.39, y: 11.37, z: 202.36 },
	yaw: 2.6113,
	from: { x: 323.43, y: 9, z: 63.75 },
	form: 'battloid'
};
const STEPS = Array.from({ length: 41 }, (_, i) => i / 40);

describe('the MIA swing beside a building (#3090)', () => {
	const city = miaCity(1);

	it('starts in the open and ends in the open', () => {
		const { before, drawn } = miaEyes(city, KILL, [1]);
		expect(boxAt(city.solid, before.eye)).toBeNull();
		expect(boxAt(city.solid, drawn[0]!.eye)).toBeNull();
	});

	it('is in no building at any moment of the swing', () => {
		const { drawn } = miaEyes(city, KILL, STEPS);
		expect(drawn.filter((v) => boxAt(city.solid, v.eye))).toEqual([]);
	});
});
