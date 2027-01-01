/**
 * Where on Earth the ground is soft enough to dig in (#3425): long grass and sand,
 * and nothing else. The streets and the pavements beside them, out to where the
 * yards' fences stand, the bare concrete between the town and the sand, whatever is
 * built or parked or has fallen there, a garage's drive, a Flower of Life: all hard.
 *
 * It is the same line the pilot's own feet are heard by (./land `landSurface`), so
 * what sounds and looks like grass is grass to a Shock Trooper too. Engine-free.
 */
import { SIDEWALK, type CityLayout, type Rect } from '../city/layout';
import type { World } from '../world/world';
import { atFlowers } from './flowers';
import { atHangar } from './alphaHangar';
import { atGarage } from './garage';
import { landSurface, landTop } from './land';
import { atMesa } from './mesa';
import type { Bulk, OpenGround, PlanGrid, Spot } from './openGround';
import { grown, openGroundOf, planGrid } from './openGround';
import { atYard } from './passage';
import { atTruck } from './trucks';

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

/** Clear of a house's lot, a drive or a plant by this much (m); how far apart a way is felt out (m). */
const CLEAR = 0.3;
const STEP = 0.25;
/** What it stands on is the land itself to within this (m): not a car, a fallen lamp or a pile. */
const FLAT = 0.05;
/** Where round a spot it is felt out. */
const ROUND = Array.from({ length: 8 }, (_, k) => {
	const a = (k / 8) * 2 * Math.PI;
	return { x: Math.sin(a), z: Math.cos(a) };
});

/** Every building's lot and a little more, found once: it is hard there whether or not the building stands. */
const lotsIn = new WeakMap<CityLayout, PlanGrid<Rect>>();
function lotsOf(layout: CityLayout): PlanGrid<Rect> {
	let found = lotsIn.get(layout);
	if (!found) {
		const lots = layout.buildings.map((b) => grown(b.lot, CLEAR));
		lotsIn.set(layout, (found = planGrid(lots, (r) => r, 32)));
	}
	return found;
}

const made = new WeakMap<OpenGround, SoftGround>();

/** `world`'s soft ground as it stands now: made again only when its open ground is. */
export function softGround(
	layout: CityLayout,
	world: World,
	fallen?: (building: number) => boolean,
	by?: Bulk
): SoftGround {
	const ground = openGroundOf(layout, world, fallen, by);
	const cached = made.get(ground);
	if (cached) return cached;
	const lots = lotsOf(layout);
	const spot = ({ x, z }: Spot) =>
		landSurface(layout, x, z) === 'grass' &&
		!onPaving(layout, { x, z }) &&
		!lots.at(x, z).some((l) => x > l.x0 && x < l.x1 && z > l.z0 && z < l.z1) &&
		!atGarage(layout.garages, x, z, CLEAR) &&
		!atTruck(layout.trucks, x, z, CLEAR) &&
		!atHangar(layout.hangar, x, z, CLEAR) &&
		!atFlowers(layout.flowers, x, z, CLEAR) &&
		!atMesa(x, z, CLEAR) &&
		!atYard(x, z) &&
		Math.abs(ground.height(x, z) - landTop(layout, x, z)) < FLAT;
	const at = (p: Spot, by = 0) => {
		if (!spot(p)) return false;
		// Its middle clear of what stands there, as a Scout's is; that is further than `by`.
		const free = ground.free(p);
		if (Math.hypot(free.x - p.x, free.z - p.z) > 1e-6) return false;
		return !by || ROUND.every((o) => spot({ x: p.x + o.x * by, z: p.z + o.z * by }));
	};
	const soft: SoftGround = {
		ground,
		at,
		along(a, b, by = 0) {
			const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / STEP));
			for (let k = 0; k <= n; k++)
				if (!at({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n }, by))
					return false;
			return true;
		}
	};
	made.set(ground, soft);
	return soft;
}
