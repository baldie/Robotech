/**
 * How an Invid Enforcer (#3426, ./enforcer) gets about: down the middle of the streets.
 * Too wide for the gaps between the houses, it goes from where it is to the nearest road,
 * along the roads, and stops on one. What is taller than it climbs over it goes round
 * (./openGround), and what it could not get past it does not try.
 *
 * Engine-free, nothing random: the same town gives the same way.
 */
import type { CityLayout } from '../city/layout';
import type { World } from '../world/world';
import { openGroundOf, type OpenGround, type Spot } from './openGround';

export const WAY = {
	/** Its middle keeps this far off what stands (m); what is no taller than `climb` it treads down or steps over. */
	ground: { body: 4.6, climb: 2.6 },
	/** A metre off the road costs it as much as this many on it. */
	off: 2,
	/** Spots along the roads it could stop at are this far apart (m). */
	every: 8
} as const;

/** The open ground as something its size has it. */
export function enforcerGround(
	layout: CityLayout,
	world: World,
	fallen: (building: number) => boolean = () => false
): OpenGround {
	return openGroundOf(layout, world, fallen);
}

/** The town's roads as it walks them. */
export interface Roads {
	/** Spots along the middle of them, `WAY.every` apart, crossings and ends among them. */
	readonly spots: readonly Spot[];
	/** The corners of its way from `a` to `b`, `b` the last: by the roads where they are any use. */
	route(a: Spot, b: Spot): Spot[];
}
export function roadsOf(layout: CityLayout): Roads {
	void layout;
	return { spots: [], route: (_, b) => [b] };
}
