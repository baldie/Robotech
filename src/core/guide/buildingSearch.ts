/**
 * Witnessed building search (#2115): when a Regult watches the player cross
 * into a building and loses sight, it retains the last observed entrance and
 * checks reachable viewpoints (the entrance, windows, or another entrance)
 * before giving up and returning to wander.
 *
 * Sensory-only: entry is recorded only on a visible crossing (the pod had
 * direct sight on the previous step and saw the player cross into a lot).
 * Once recorded, hidden occupancy is never read: staying indoors and slipping
 * out unseen yield the exact same belief and choices until new evidence
 * arrives. Elapsed search time (`searchMs`) is tracked separately from alert
 * time-since-contact and is never reset per tick.
 *
 * Engine-free and deterministic.
 */
import type { Rect } from '../city/layout';
import type { Vec3 } from '../math';
import { clearLine } from './alert';
import { buildingsNear, isFallen, type RoamWorld } from './roam';
import { doorOf, toRect } from './tactics';

export const BUILDING_SEARCH = {
	/** Max distance (m) from a building's lot on the last visible step for a crossing to count. */
	entryReach: 14,
	/** Total elapsed search time (ms) before giving up and returning to wander. */
	maxMs: 22000,
	/** Time (ms) spent checking each viewpoint before moving to the next. */
	dwellMs: 2500,
	/**
	 * Time (ms) it may spend walking to one viewpoint (#2473) before it skips
	 * it as out of reach and makes for the next.
	 */
	reachMs: 8000,
	/** Distance (m) from a viewpoint to count as arrived. */
	viewpointThere: 16,
	/** Stand-off distance (m) outside a building face for a viewpoint. */
	standOff: 16,
	/** Eye height (m) used when checking line of sight from a viewpoint. */
	eye: 6,
	/** A new player sound this far (m) from the entrance interrupts the search. */
	interruptMoved: 40
} as const;

export type BuildingSearchTuning = typeof BUILDING_SEARCH;

export interface BuildingViewpoint {
	/** Where the pod walks to check this viewpoint. */
	readonly at: Vec3;
	/** The entrance or window point on the building face it looks toward. */
	readonly look: Vec3;
}

export interface BuildingSearch {
	/** Index into `RoamWorld.buildings`. */
	readonly building: number;
	/** Last observed entrance (pushed just outside the building's lot). */
	readonly entrance: Vec3;
	/** Reachable viewpoints around the witnessed building. */
	readonly viewpoints: readonly BuildingViewpoint[];
	/** Current viewpoint index. */
	readonly index: number;
	/** Elapsed dwell time (ms) at the current viewpoint. */
	readonly dwellMs: number;
	/** Time (ms) spent making for the current viewpoint without reaching it (#2473). */
	readonly legMs: number;
	/** Total elapsed search time (ms), tracked separately from alert contact timers. */
	readonly searchMs: number;
	/** Whether the local search is active. */
	readonly active: boolean;
}

/** Evidence exposed to the Gen 2 experiment (#2133) without forcing a learned outcome. */
export interface BuildingEvidence {
	readonly witnessedBuilding: number | null;
	readonly entrance: Vec3 | null;
	readonly searchMs: number;
	readonly viewpoint: Vec3 | null;
}

export interface BuildingSearchInput {
	readonly world: RoamWorld;
	readonly eye: Vec3;
	readonly wasSeeing: boolean;
	readonly sees: boolean;
	readonly wasAt: Vec3 | null;
	readonly now: 'unaware' | 'heard' | 'spotted' | undefined;
	readonly at: Vec3 | null;
	readonly worldSound: boolean;
	readonly shot: boolean;
	/**
	 * Building index crossed into on a visible crossing (non-null ONLY when
	 * `wasSeeing && !sees` and the quarry crossed into that building's shelter).
	 * Never read once a search is active.
	 */
	readonly crossedBuilding: number | null;
	/** Stronger orders, danger/retreat, or parked-machine priority interrupts the search. */
	readonly interrupted: boolean;
	readonly dtMs: number;
}

const flat = (a: { x: number; z: number }, b: { x: number; z: number }) =>
	Math.hypot(a.x - b.x, a.z - b.z);

const inLot = (w: RoamWorld, x: number, z: number): boolean =>
	buildingsNear(w, x, z).some((k) => {
		const { lot } = w.buildings[k]!;
		return x > lot.x0 && x < lot.x1 && z > lot.z0 && z < lot.z1;
	});

/**
 * Reachable viewpoints around `building` starting with the witnessed `entrance`
 * and then other faces (windows / alternate entrances). Blocked viewpoints are
 * skipped so the pod never stares at a wall.
 */
export function buildingViewpoints(
	w: RoamWorld,
	building: number,
	entrance: Vec3,
	t: BuildingSearchTuning = BUILDING_SEARCH
): readonly BuildingViewpoint[] {
	const b = w.buildings[building];
	if (!b) return [{ at: entrance, look: entrance }];
	const lot: Rect = b.lot;
	const lo = { x: w.xs[0]!, z: w.zs[0]! };
	const hi = { x: w.xs[w.xs.length - 1]!, z: w.zs[w.zs.length - 1]! };
	const cx = (lot.x0 + lot.x1) / 2;
	const cz = (lot.z0 + lot.z1) / 2;
	const y = entrance.y;
	const out = t.standOff;

	// Build candidate (at, look) pairs: witnessed entrance first, then the four faces.
	const candidates: BuildingViewpoint[] = [];
	const pushFace = (atX: number, atZ: number, lookX: number, lookZ: number) => {
		candidates.push({ at: { x: atX, y, z: atZ }, look: { x: lookX, y, z: lookZ } });
	};
	// Push entrance out along its outward normal.
	const dx = entrance.x < lot.x0 ? -1 : entrance.x > lot.x1 ? 1 : 0;
	const dz = entrance.z < lot.z0 ? -1 : entrance.z > lot.z1 ? 1 : 0;
	pushFace(entrance.x + dx * out, entrance.z + dz * out, entrance.x, entrance.z);
	// Other faces (windows / alternate entrances).
	pushFace(cx, lot.z0 - out, cx, lot.z0 - 1);
	pushFace(lot.x1 + out, cz, lot.x1 + 1, cz);
	pushFace(cx, lot.z1 + out, cx, lot.z1 + 1);
	pushFace(lot.x0 - out, cz, lot.x0 - 1, cz);

	const clear: BuildingViewpoint[] = [];
	for (const c of candidates) {
		if (c.at.x < lo.x || c.at.x > hi.x || c.at.z < lo.z || c.at.z > hi.z) continue;
		if (inLot(w, c.at.x, c.at.z)) continue;
		if (clear.some((k) => flat(k.at, c.at) < 10)) continue;
		const eye = { x: c.at.x, y: c.at.y + t.eye, z: c.at.z };
		const look = { x: c.look.x, y: c.look.y + 1.4, z: c.look.z };
		if (!clearLine(w, eye, look)) continue;
		clear.push(c);
	}
	if (clear.length === 0) return [{ at: entrance, look: entrance }];
	// A walk round the building (#2473): from the witnessed entrance, each next
	// the nearest left, so it goes round a corner rather than through the block.
	const kept = [clear[0]!];
	const left = clear.slice(1);
	while (left.length > 0) {
		const from = kept[kept.length - 1]!.at;
		let best = 0;
		for (let k = 1; k < left.length; k++)
			if (flat(left[k]!.at, from) < flat(left[best]!.at, from)) best = k;
		kept.push(left.splice(best, 1)[0]!);
	}
	return kept;
}

/**
 * Detect a visible crossing into a building: only when the pod had direct
 * sight on the previous step (`wasSeeing`), lost sight this step (`!sees`),
 * was near the building's lot, and had a clear line to the entrance.
 */
export function witnessedCrossing(
	w: RoamWorld,
	eye: Vec3,
	wasSeeing: boolean,
	sees: boolean,
	wasAt: Vec3 | null,
	shelteredBuilding: number | null,
	t: BuildingSearchTuning = BUILDING_SEARCH
): { readonly building: number; readonly entrance: Vec3 } | null {
	if (!wasSeeing || sees || !wasAt || shelteredBuilding === null || isFallen(w, shelteredBuilding))
		return null;
	const b = w.buildings[shelteredBuilding];
	if (!b) return null;
	if (toRect(b.lot, wasAt) > t.entryReach) return null;
	const ref = toRect(b.lot, wasAt) > 0 ? wasAt : eye;
	const entrance = doorOf(b.lot, ref, 2);
	const doorTarget = { x: entrance.x, y: entrance.y + 1.4, z: entrance.z };
	if (!clearLine(w, eye, doorTarget)) return null;
	return { building: shelteredBuilding, entrance };
}

/** Where the active building search walks now, or null if inactive. */
export function buildingSearchGoal(s: BuildingSearch | undefined): Vec3 | null {
	if (!s || !s.active) return null;
	return s.viewpoints[s.index]?.at ?? s.entrance;
}

/** Evidence snapshot for the Gen 2 experiment (#2133). */
export function buildingEvidenceOf(s: BuildingSearch | undefined): BuildingEvidence {
	return {
		witnessedBuilding: s?.active ? s.building : null,
		entrance: s?.active ? s.entrance : null,
		searchMs: s?.active ? s.searchMs : 0,
		viewpoint: buildingSearchGoal(s)
	};
}

/** One fixed step of a pod's witnessed building search. */
export function stepBuildingSearch(
	was: BuildingSearch | undefined,
	i: BuildingSearchInput,
	t: BuildingSearchTuning = BUILDING_SEARCH
): BuildingSearch | undefined {
	// Danger, orders, or a direct re-sighting (e.g. witnessed exit) interrupts.
	if (i.interrupted) return undefined;
	if (was && isFallen(i.world, was.building)) return undefined;
	if (i.now === 'spotted' && i.sees) return undefined;
	if (
		was &&
		i.now === 'heard' &&
		i.at &&
		!i.worldSound &&
		(i.shot || flat(i.at, was.entrance) > t.interruptMoved)
	) {
		return undefined;
	}

	if (!was) {
		const crossing = witnessedCrossing(
			i.world,
			i.eye,
			i.wasSeeing,
			i.sees,
			i.wasAt,
			i.crossedBuilding,
			t
		);
		if (!crossing) return undefined;
		const viewpoints = buildingViewpoints(i.world, crossing.building, crossing.entrance, t);
		return {
			building: crossing.building,
			entrance: crossing.entrance,
			viewpoints,
			index: 0,
			dwellMs: 0,
			legMs: 0,
			searchMs: 0,
			active: true
		};
	}

	const searchMs = was.searchMs + i.dtMs;
	if (searchMs >= t.maxMs) return undefined;
	const vp = was.viewpoints[was.index];
	if (!vp) return undefined;

	if (flat(i.eye, vp.at) <= t.viewpointThere) {
		const look = { x: vp.look.x, y: vp.look.y + 1.4, z: vp.look.z };
		const blocked = !clearLine(i.world, i.eye, look);
		const dwellMs = was.dwellMs + i.dtMs;
		if (blocked || dwellMs >= t.dwellMs) {
			const nextIndex = was.index + 1;
			if (nextIndex >= was.viewpoints.length) return undefined;
			return { ...was, index: nextIndex, dwellMs: 0, legMs: 0, searchMs };
		}
		return { ...was, dwellMs, searchMs };
	}

	// Out of reach (#2473): it does not spend the whole search on one viewpoint.
	const legMs = was.legMs + i.dtMs;
	if (legMs >= t.reachMs) {
		const nextIndex = was.index + 1;
		if (nextIndex >= was.viewpoints.length) return undefined;
		return { ...was, index: nextIndex, dwellMs: 0, legMs: 0, searchMs };
	}
	return { ...was, legMs, searchMs };
}
