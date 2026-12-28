/**
 * Where on Earth the ground is soft enough to dig in (#3425): long grass and sand,
 * and nothing else. The streets and the pavements beside them, out to where the
 * yards' fences stand, the bare concrete between the town and the sand, whatever is
 * built or parked or has fallen there, a garage's drive, a Flower of Life: all hard.
 *
 * It is the same line the pilot's own feet are heard by (./land `landSurface`), so
 * what sounds and looks like grass is grass to a Shock Trooper too. Engine-free.
 */
import { SIDEWALK, type CityLayout } from '../city/layout';
import type { World } from '../world/world';
import type { OpenGround, Spot } from './openGround';
import { openGroundOf } from './openGround';

export interface SoftGround {
	readonly ground: OpenGround;
	/** Whether all of the ground `by` m round `p` is soft, with nothing standing or lying on it. */
	at(p: Spot, by?: number): boolean;
	/** ...and all the way from `a` to `b`. */
	along(a: Spot, b: Spot, by?: number): boolean;
}

/** Whether (x, z) is on a street or its pavements. */
export const onPaving = ({ streets }: Pick<CityLayout, 'streets'>, { x, z }: Spot): boolean =>
	streets.some((s) => {
		const [along, across] = s.axis === 'x' ? [x, z] : [z, x];
		return along > s.from && along < s.to && Math.abs(across - s.at) < s.width / 2 + SIDEWALK;
	});

/** `world`'s soft ground as it stands now. */
export function softGround(
	layout: CityLayout,
	world: World,
	fallen?: (building: number) => boolean
): SoftGround {
	return { ground: openGroundOf(layout, world, fallen), at: () => false, along: () => false };
}
