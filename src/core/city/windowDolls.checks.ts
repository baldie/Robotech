// What windowDolls.test.ts and windowDolls.sweep.test.ts share (#2713).
import { createMode, tapForm, type ModeState } from '../guardian/guardian';
import { interiorFor } from './interior';
import { macrossCity } from './levels';

export const SEEDS = [3, 8, 21];
export const cities = SEEDS.map((seed) => macrossCity(seed));

export const battloid = (): ModeState => ({
	...tapForm(createMode()),
	form: 'battloid',
	progress: 1,
	stand: 1,
	grounded: true
});

/** The pickups' world as the protoculture reads it: the city's insides, built as asked. */
export const worldOf = (layout: ReturnType<typeof macrossCity>) => ({
	layout,
	interior: (id: number) => interiorFor(layout, id),
	at: () => [] as number[]
});
/** A clock that says each slice spent the whole budget: one slice a call. */
export const ticking = () => {
	let t = 0;
	return () => (t += 10);
};
