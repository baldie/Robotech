// What ruinContents.test.ts and ruinContents.sweep.test.ts share (#2713).
import { macrossCity } from './levels';
import { pickupGuess } from './protoculture';

export const layout = macrossCity(5, { hull: false });
/** Buildings that hold protoculture, by the roll. */
export const hiding = layout.buildings
	.map((_, id) => id)
	.filter((id) => pickupGuess(layout, id).length > 0)
	.slice(0, 12);
export const own = (id: number) =>
	pickupGuess(layout, id).map((f) => ({
		id: `${id}.${f.floor}`,
		kind: 'crystal' as const,
		floor: f.floor
	}));
