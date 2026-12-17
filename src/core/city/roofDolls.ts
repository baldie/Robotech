/**
 * Rooftop dolls (#1822, David, 2026-12-16: "it might be worthwhile for us to
 * start putting them in more hard to reach places like rooftops"): a Minmei
 * doll (#576) on a roof a pilot can climb to, in the clear apron before the
 * stair's headhouse door (#409, city/stairFrame `roofAccess`), where a
 * Guardian or a Battloid can also set down beside it. Each glints, the way
 * window dolls do (#1483), so it is seen from the street and from the air.
 *
 * Where they can stand follows the city: seeded from the layout's seed and
 * spread by #439's rule 1 (city/placement `spread`), so no two roofs that hold
 * one are neighbours. Which of them hold a doll now is the run's (core/economy
 * /dolls): a few at the start, more as waves are cleared.
 *
 * With the Endless economy only (Options > Experimental, #255). Engine-free.
 */
import { seeded } from '../breach/random';
import { CITY, type CityLayout } from './layout';
import { spread } from './placement';
import type { Pickup } from './protoculture';
import { roofAccess } from './stairFrame';

/*
 * Taste call (pacing, #1822; a guess, not yet seen by David): roofs that can
 * hold a doll keep this much clear ground between their lots, so a glint is
 * a detour of its own, never two on one block.
 */
export const ROOF_DOLLS = {
	/** Clear ground between the lots of two roofs that can hold a doll (m). */
	spacing: 45,
	/** The doll stands this far out from the headhouse door, along the apron (m): in sight as the door opens. */
	out: 1.8,
	/** And this far inside the city's walls (m), as window dolls are (#1483). */
	wallClear: 40
} as const;

/** A rooftop doll: one of its building's pickups, on the roof (`floor` -1). */
export type RoofDoll = Pickup & { readonly kind: 'roof' };

/** The roof's floor index on a rooftop doll. */
export const ROOF_FLOOR = -1;

/** A rooftop doll's id: `<building>.r`. */
export const roofDollId = (building: number): string => `${building}.r`;

export const isRoofDollId = (id: string): boolean => id.endsWith('.r');

const cache = new WeakMap<CityLayout, readonly RoofDoll[]>();

/**
 * Every roof in the city that can hold a doll (#1822), in building order:
 * a stair comes out on it (#409), and its lot keeps `ROOF_DOLLS.spacing`
 * from every other such lot. The same for the same city; worked out once a
 * layout (a roof's frame is a few hundred microseconds).
 */
export function roofDolls(layout: CityLayout): readonly RoofDoll[] {
	let out = cache.get(layout);
	if (out) return out;
	const access = layout.buildings.map((b, id) => roofAccess(layout.seed, id, b));
	const ids = layout.buildings.map((_, i) => i).filter((i) => access[i] !== null);
	const rnd = seeded(((layout.seed * 31 + 1822) ^ 0x2c1b3c6d) >>> 0);
	const picked = spread(ids, (i) => layout.buildings[i]!.lot, rnd, {
		spacing: ROOF_DOLLS.spacing,
		// Inside the city's walls (#1483's margin), never against the hold's end.
		where: (i) => {
			const [x, z] = access[i]!.door;
			const m = ROOF_DOLLS.wallClear;
			return x > CITY.x0 + m && x < CITY.x1 - m && z > CITY.z0 + m && z < CITY.z1 - m;
		}
	});
	out = picked.map((id) => {
		const a = access[id]!;
		return {
			id: roofDollId(id),
			kind: 'roof' as const,
			building: id,
			floor: ROOF_FLOOR,
			x: a.door[0] + a.out[0] * ROOF_DOLLS.out,
			y: a.y,
			z: a.door[1] + a.out[1] * ROOF_DOLLS.out
		};
	});
	cache.set(layout, out);
	return out;
}
