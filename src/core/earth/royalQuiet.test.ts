// The green Royal Command Battloid and the houses (#3432), a sample: the towns over are in royalQuiet.sweep.test.ts.
import { expect, it } from 'vitest';
import { besieges, quiet } from './royalQuiet.checks';

it('brings no house down while nobody has found anybody', () => {
	const { razed, fallen, sent, seen } = quiet(9, 60);
	expect(seen).toBe(false);
	expect(sent).toBeGreaterThan(1);
	expect(razed).toEqual([]);
	expect(fallen).toEqual([]);
});

it('does not have an Enforcer fire at the places it sends the others to', () => {
	const { fallen, sent, lit, seen } = quiet(9, 60, true);
	expect(seen).toBe(false);
	expect(sent).toBeGreaterThan(1);
	expect(lit).toBe(0);
	expect(fallen).toEqual([]);
});

it.each([3.6, 5.2])('strikes the house it is at, and none beside it (from %f)', (turn) => {
	const { on, other } = besieges(5, 6, turn, 14);
	expect(on).toBeGreaterThan(8);
	expect(other).toBe(0);
});
