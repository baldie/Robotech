// The signs and shop boards of thirty cities (#3001): signText.test.ts is the sample.
import { describe, expect, it } from 'vitest';
import { checkArt, checkBoards } from './signText.checks';

const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);

describe('the signs of thirty cities (#3001)', () => {
	it('draw each shop board edge to edge in the cell its mesh shows', () => {
		expect(checkBoards(SEEDS).size).toBeGreaterThan(4);
	}, 60_000);
	it(
		'fit the board, its posters, the shop boards and the roof signs unstretched',
		() => checkArt(SEEDS),
		60_000
	);
});
