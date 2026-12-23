// What depots.test.ts and depots.sweep.test.ts share (#2713).
import { macrossCity } from '../city/levels';
import { Ruins } from '../city/ruin';
import { footOf } from './depots';

export const layout = macrossCity(7);

/** Harms building `id` by `amount` with gun rounds on its footprint's middle: the one building a round lands on. */
export function harm(ruins: Ruins, id: number, amount: number) {
	const b = ruins.layout.buildings[id]!;
	const f = footOf(b);
	const at = { x: (f.x0 + f.x1) / 2, y: b.parts[0]!.y0 + 1, z: (f.z0 + f.z1) / 2 };
	for (let i = 0; i < Math.round(amount); i++) ruins.hit('round', at, 0);
	ruins.step(0);
}
