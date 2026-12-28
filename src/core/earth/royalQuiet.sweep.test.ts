// The green Royal Command Battloid and the houses (#3432), in a few towns: none falls while nobody has found anybody, and it strikes only the one it is at.
import { expect, it } from 'vitest';
import { besieges, quiet } from './royalQuiet.checks';

it.each([5, 9, 21])(
	'sends its Scouts about for three minutes and brings no house down (town %i)',
	(seed) => {
		const { razed, fallen, sent, seen } = quiet(seed, 180);
		expect(seen).toBe(false);
		expect(sent).toBeGreaterThan(5);
		expect(razed).toEqual([]);
		expect(fallen).toEqual([]);
	},
	120_000
);

it.each([5, 9, 21])(
	'strikes no house but the one it is at, from any side (town %i)',
	(seed) => {
		const strays: string[] = [];
		for (let id = 0; id < 26; id += 2)
			for (const turn of [0.4, 2, 3.6, 5.2]) {
				const { on, other } = besieges(seed, id, turn, 14);
				if (other || on < 8) strays.push(`house ${id} from ${turn}: ${on} on it, ${other} beside`);
			}
		expect(strays).toEqual([]);
	},
	120_000
);

it.each([5, 9, 21])(
	'does not have an Enforcer fire at the places it sends the others to, with a Soldier about too (town %i)',
	(seed) => {
		const { razed, fallen, sent, lit, seen } = quiet(seed, 180, true);
		expect(seen).toBe(false);
		expect(sent).toBeGreaterThan(5);
		expect(lit).toBe(0);
		expect([...razed, ...fallen]).toEqual([]);
	},
	120_000
);
