/**
 * The town as a Shock Trooper gets about in it (#4289): what it fits between, walks under,
 * climbs over and lands on goes by its own size (./scout `TROOPER_GROUND`), not a Scout's.
 * Kept as those are, and made again only when they are.
 */
import type { CityLayout } from '../city/layout';
import type { World } from '../world/world';
import { TROOPER_GROUND } from './scout';
import { skyOf, type Sky } from './scoutFly';
import { softGround, type SoftGround } from './softGround';

interface Town {
	readonly layout: CityLayout;
	readonly world: World;
}

export const trooperSky = ({ layout, world }: Town, fallen?: (building: number) => boolean): Sky =>
	skyOf(layout, world, fallen, TROOPER_GROUND.body, TROOPER_GROUND);

export const trooperSoft = (
	{ layout, world }: Town,
	fallen?: (building: number) => boolean
): SoftGround => softGround(layout, world, fallen, TROOPER_GROUND);
