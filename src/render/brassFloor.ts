/**
 * What the GU-11's brass lies on (#4491): typed stub, today's floor.
 */
import type { CityLayout } from '../core/city/layout';
import { roofOrGroundUnder, type FallT } from '../core/city/surface';
import type { FloorAt } from '../core/gun/casings';
import type { SpacyLift } from '../core/spacy/lift';

export interface BrassGround {
	readonly layout: CityLayout;
	readonly fallT?: FallT | undefined;
	readonly lift?: SpacyLift | null;
}

export interface BrassFloor {
	readonly floorAt: FloorAt;
	readonly moving: boolean;
	readonly rides: boolean;
}

export function brassFloor({ layout, fallT }: BrassGround, _was?: BrassFloor | null): BrassFloor {
	return {
		floorAt: (x, z, y) => roofOrGroundUnder(layout, { x, y, z }, fallT),
		moving: !!fallT,
		rides: false
	};
}
