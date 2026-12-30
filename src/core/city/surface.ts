import type { Vec3 } from '../math';
import type { Building, CityLayout, Part, Rect } from './layout';
import { coverOf, heightOf, pileLieAt, rubbleShape, sinkPose, type RubbleShape } from './ruin';
import { wallTopAt } from './stairFrame';
import type { PlaceDef } from '../place/kinds';
import { grassAreas, overGrass } from './grass';
import { groundTop } from './ground';
import { landSurface, landTop } from '../earth/land';
import type { Surface } from '../audio/city';

/** A point this near (m) a building's surface is on it. */
export const SURFACE_REACH = 2.5;
/** On the top face, and no more than this (m) under it, is the roof; lower is the wall. */
const ROOF_BAND = 0.6;

/**
 * Whether `at` lies on a building's wall or roof (#225), or on neither:
 * the nearest of `parts` within SURFACE_REACH, the roof if the point is over
 * its footprint at its top, else the wall. Boxes only, as the collision
 * proxies are; a cylinder is its rect, a wedge its rect under its slanted roof
 * (#793), the slant its roof. `reach`: how near (m) counts as on it.
 */
export function surfaceAt(parts: readonly Part[], at: Vec3, reach = SURFACE_REACH): Surface | null {
	let best = reach;
	let found: Surface | null = null;
	for (const p of parts) {
		const dx = Math.max(p.x0 - at.x, 0, at.x - p.x1);
		const dz = Math.max(p.z0 - at.z, 0, at.z - p.z1);
		const top = wallTopAt(p, at.x, at.z);
		const dy = Math.max(p.y0 - at.y, 0, at.y - top);
		const d = Math.hypot(dx, dy, dz);
		if (d > best) continue;
		best = d;
		found = dx === 0 && dz === 0 && at.y >= top - ROOF_BAND ? 'roof' : 'wall';
	}
	return found;
}

const PARTS = new WeakMap<CityLayout, readonly Part[]>();

/** Every part of every building in `layout`, flat, kept per layout. */
export function buildingParts(layout: CityLayout): readonly Part[] {
	let parts = PARTS.get(layout);
	if (!parts) {
		parts = layout.buildings.flatMap((b) => b.parts);
		PARTS.set(layout, parts);
	}
	return parts;
}

/** One building's share of a cell: its plan, and its parts that reach into the cell. */
interface Over {
	readonly id: number;
	readonly foot: Rect;
	readonly parts: Part[];
}

/** Side (m) of the cells `buildingsOver` sorts the buildings into. */
const PART_CELL = 16;
const PART_GRID = new WeakMap<CityLayout, Map<number, Map<number, Over[]>>>();
const NONE_OVER: readonly Over[] = [];

/**
 * The buildings whose plan may cover (x, z), each with its parts that may
 * (#2493): the grid cell's share of the city, for a query asked many times a
 * frame.
 */
function buildingsOver(layout: CityLayout, x: number, z: number): readonly Over[] {
	let grid = PART_GRID.get(layout);
	if (!grid) {
		grid = new Map();
		const cell = (v: number) => Math.floor(v / PART_CELL);
		for (const [id, b] of layout.buildings.entries()) {
			const foot = coverOf(b);
			for (let i = cell(foot.x0); i <= cell(foot.x1); i++) {
				let column = grid.get(i);
				if (!column) grid.set(i, (column = new Map()));
				for (let k = cell(foot.z0); k <= cell(foot.z1); k++) {
					const parts = b.parts.filter(
						(p) => i >= cell(p.x0) && i <= cell(p.x1) && k >= cell(p.z0) && k <= cell(p.z1)
					);
					const list = column.get(k);
					if (list) list.push({ id, foot, parts });
					else column.set(k, [{ id, foot, parts }]);
				}
			}
		}
		PART_GRID.set(layout, grid);
	}
	return grid.get(Math.floor(x / PART_CELL))?.get(Math.floor(z / PART_CELL)) ?? NONE_OVER;
}

/** Seconds since building `id` started to sink (core/city/ruin `collapseClock`), or null while it stands. */
export type FallT = (id: number) => number | null;

const WRECKS = new WeakMap<CityLayout, Map<number, { shape: RubbleShape; tall: number }>>();

/** What building `id` leaves, and how tall it stood: read once. */
function wreckOf(layout: CityLayout, id: number) {
	let wrecks = WRECKS.get(layout);
	if (!wrecks) WRECKS.set(layout, (wrecks = new Map()));
	let w = wrecks.get(id);
	if (!w)
		wrecks.set(id, (w = { shape: rubbleShape(layout, id), tall: heightOf(layout.buildings[id]!) }));
	return w;
}

/** A roof this far (m) over a point still counts as under it. */
const ROOF_REACH = 0.5;

/**
 * The floor a loose thing at `at` falls to: the highest roof or deck at or
 * just over its height there, else the ground. Reads only the parts near the
 * point: every flying casing asks each frame (#2493). With `fallT`, a building
 * that has come down is where it is now (#2721): its roofs as far down as it
 * has sunk, and never under its pile.
 */
export function roofOrGroundUnder(layout: CityLayout, at: Vec3, fallT?: FallT): number {
	let floorY = groundTop(layout, at.x, at.z);
	const meet = (top: number) => {
		if (top <= at.y + ROOF_REACH && top > floorY) floorY = top;
	};
	for (const { id, foot, parts } of buildingsOver(layout, at.x, at.z)) {
		if (at.x < foot.x0 || at.x > foot.x1 || at.z < foot.z0 || at.z > foot.z1) continue;
		const t = fallT?.(id) ?? null;
		let drop = 0;
		if (t !== null) {
			const { shape, tall } = wreckOf(layout, id);
			drop = sinkPose(t, tall, shape.seed).drop;
			meet(pileLieAt(shape, at.x, at.z) ?? -Infinity);
		}
		for (const p of parts) {
			if (at.x < p.x0 || at.x > p.x1 || at.z < p.z0 || at.z > p.z1) continue;
			meet(wallTopAt(p, at.x, at.z) - drop);
		}
	}
	return floorY;
}

/** A foot this near (m) over a median's top or a garden roof is on it. */
const ON_GRASS = 0.8;

/**
 * What a foot at `at` comes down on (#416): grass over a patch the city draws
 * green (core/city/grass, #1038: a park's lawn, a piece of a median, a garden
 * roof); concrete everywhere else, the streets, the sidewalks, the plazas,
 * every gap in a median, the roofs (indoors is footSurface's, #1257). Glass is the
 * caller's: it is the glitter a broken pane left, not the ground
 * (core/city/glass).
 */
export function groundSurface(layout: CityLayout, at: Vec3): 'grass' | 'concrete' {
	for (const a of grassAreas(layout)) {
		if (!overGrass(a, at.x, at.z)) continue;
		// A park is an open block, nothing over its lawn, terrace or not.
		if (a.kind === 'park') return 'grass';
		// A median lies at street level: a foot up on the highway over it is not on it.
		if (a.kind === 'median' ? at.y <= a.y + ON_GRASS : Math.abs(at.y - a.y) <= ON_GRASS)
			return 'grass';
	}
	// Open land (#2891), at its own height: a roof over it is a roof.
	if (layout.land && at.y <= landTop(layout, at.x, at.z) + ON_GRASS)
		return landSurface(layout, at.x, at.z);
	return 'concrete';
}

/** A foot this far (m) inside a building's walls and more under its roof is indoors. */
const INDOORS_IN = 0.3;

/** A building's inside (#1763): a floor within its walls, under its roof. You can shoot indoors. */
export const INTERIOR_PLACE: PlaceDef<'interior'> = {
	kind: 'interior',
	within: ['street'],
	rules: { canShoot: true, indoors: true, floor: 'indoor' }
};

/** A depot's bunker room under its apron (#1763, core/city/bunker). */
export const BUNKER_PLACE: PlaceDef<'bunker'> = {
	kind: 'bunker',
	within: ['street'],
	rules: { canShoot: true, indoors: true, floor: 'indoor' }
};

/**
 * Whether `at` is down in a depot's bunker room (core/city/bunker), under its
 * apron: within the room's walls, below the street and no lower than its
 * floor (#1763: the hangar's hall, dug deeper under the same lot, is not the
 * room). A shape test only: the place it is (core/place) carries the rules.
 */
export function inBunkerRoom(b: Building, at: Vec3): boolean {
	const bunker = b.bunker;
	if (!bunker) return false;
	const room = bunker.room;
	return (
		at.y < bunker.ground - ROOF_BAND &&
		at.y >= bunker.deep - ROOF_BAND &&
		at.x > room.x0 &&
		at.x < room.x1 &&
		at.z > room.z0 &&
		at.z < room.z1
	);
}

/**
 * Whether `at` is on a floor within one of `b`'s parts: inside its walls and
 * under its roof (a roof is outdoors, ROOF_BAND). A shape test only: the
 * place it is (core/place) carries the rules.
 */
export function inBuildingParts(b: Building, at: Vec3): boolean {
	const { lot } = b;
	if (at.x < lot.x0 || at.x > lot.x1 || at.z < lot.z0 || at.z > lot.z1) return false;
	for (const p of b.parts)
		if (
			at.x > p.x0 + INDOORS_IN &&
			at.x < p.x1 - INDOORS_IN &&
			at.z > p.z0 + INDOORS_IN &&
			at.z < p.z1 - INDOORS_IN &&
			at.y >= p.y0 - ROOF_BAND &&
			at.y < wallTopAt(p, at.x, at.z) - ROOF_BAND
		)
			return true;
	return false;
}

/**
 * Whether a foot at `at` is on a floor inside a building (#1257): within a
 * part's walls, under its roof, or down in a depot's bunker room under its
 * apron. The two shape tests above, over every building.
 */
export function indoorsAt(layout: Pick<CityLayout, 'buildings'>, at: Vec3): boolean {
	for (const b of layout.buildings) {
		const { lot } = b;
		if (at.x < lot.x0 || at.x > lot.x1 || at.z < lot.z0 || at.z > lot.z1) continue;
		if (inBunkerRoom(b, at) || inBuildingParts(b, at)) return true;
	}
	return false;
}
