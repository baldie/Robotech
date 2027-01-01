/**
 * What the rider's shots leave on Earth (#4099): a bullet hole where the hand
 * blaster's, the Cyclone's saddle gun's and its armour's rounds land, in the pool
 * the gun pod's are in (gun/holes). Engine-free, and only reads the step.
 *
 * Shot at from a few metres off and not from the air, so a mark is smaller than the
 * gun pod's and lies where the round landed, or not at all: none hangs in an open
 * doorway the round went in by, nor on a door, which moves from under it.
 *
 * Taste call (taste:materials): the size is a guess, not yet seen by David.
 */
import type { Box } from '../collision/proxy';
import type { CityLayout } from '../city/layout';
import type { HoleMark, HoleShot } from '../gun/holes';
import type { Vec3 } from '../math';
import type { RunStep } from '../run';
import { cityWorld } from '../world/city';
import { LAYER, SOLID } from '../world/layers';
import { localeOf } from '../world/locale';
import { entries } from '../world/world';
import { hangarSolids } from './alphaHangar';
import { HOME_SCALE, RAIL } from './homePlans';
import { isHomeId } from './homePrefabs';
import { townDoors } from './swingDoorStep';
import type { TownDoor } from './swingDoors';

export const RIDER_MARK: HoleMark = { size: 0.35, scatter: 0.1, on: 0.06 };

/** The rider's rounds of this step that landed on the world: not one a pane, a tree, a foe or the sky took. */
export function riderShots(step: Pick<RunStep, 'blaster' | 'armour'>): HoleShot[] {
	return [step.blaster?.shot, step.armour?.shot].flatMap((shot) =>
		shot?.lands === 'world' && !shot.pane && !shot.tree
			? [{ from: shot.from, to: shot.to, travelMs: shot.travelMs, mark: RIDER_MARK }]
			: []
	);
}

/** Whether `b` is a home's porch rail (./homePlans): one solid box, but drawn as balusters with air between. */
const isRail = ({ half: h }: Box) =>
	Math.abs(2 * Math.min(h.x, h.z) - RAIL.wide * HOME_SCALE) < 1e-3 &&
	Math.abs(2 * h.y - RAIL.tall * HOME_SCALE) < 1e-3;

/**
 * The solids a round can mark: all but the cars (gun/holes), an open place's
 * dunes, whose boxes only stand in for their slopes, and the homes' porch rails. `garage`: whose door each is.
 */
export function markSolids(layout: CityLayout): { box: Box; garage: number | undefined }[] {
	const land = new Set(layout.land?.map((m) => m.box));
	// Nor the jets under their cloths (#4362), nor the hangar's round roof: their boxes only stand in for them.
	if (layout.hangar) {
		const { roof, alpha, beta } = hangarSolids(layout.hangar);
		for (const b of [...roof, ...alpha, ...beta]) land.add(b);
	}
	return entries(cityWorld(layout), SOLID, LAYER.CAR)
		.filter(({ box, building }) => {
			const home = building !== undefined && layout.buildings[building]!.prefab;
			return !land.has(box) && !(home && isHomeId(home.id) && isRail(box));
		})
		.map(({ box, garage }) => ({ box, garage }));
}

/** Whether a round at `p` struck one of the town's swing doors: a leaf hangs just proud of its wall. */
export function onSwingDoor(doors: readonly TownDoor[], p: Vec3): boolean {
	return doors.some(({ door: { a, b, out, y0, y1 } }) => {
		if (p.y < y0 || p.y > y1) return false;
		const [dx, dz] = [p.x - a[0], p.z - a[1]];
		if (Math.abs(dx * out[0] + dz * out[1]) > 0.3) return false;
		const [wx, wz] = [b[0] - a[0], b[1] - a[1]];
		const along = (dx * wx + dz * wz) / (wx * wx + wz * wz);
		return along > 0 && along < 1;
	});
}

/** The town's swing doors; none in a place with a shell, whose doors slide. */
export const swingDoorsIn = (layout: CityLayout): TownDoor[] =>
	localeOf(layout).shell ? [] : townDoors(layout);
