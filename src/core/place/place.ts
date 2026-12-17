/**
 * One place lookup (#1763): what place a point is in, and that place's rules.
 * Same move as the collision and shadow overhauls (#1650): place rules stop
 * being bolted onto separate `inX` checks. The `inX` geometry helpers stay,
 * as the shape tests underneath; the rules come only from the place's kind,
 * declared where the kind is defined (core/place/kinds).
 *
 * `placeAt` answers for a point; `stepPlaces` keeps each pilot's place on the
 * run, on the fixed tick, so the step, the HUD and the audio only read it.
 * Plain data, keyed by pilot id (multiplayer-safe, #835): no clock, no
 * randomness, the same world and point give the same place.
 */
import type { Vec3 } from '../math';
import { STREET_PLACE, type Building, type CityLayout } from '../city/layout';
import { BUNKER_PLACE, INTERIOR_PLACE, inBuildingParts, inBunkerRoom } from '../city/surface';
import { HANGAR_PLACE, inSpacyPlace, type SpacyHangar } from '../city/spacyHangar';
import type { PlaceDef, PlaceKind, PlaceRules } from './kinds';

export type { PlaceDef, PlaceKind, PlaceRules } from './kinds';

/** Every kind of place, with its rules and stated nesting. A kind missing here does not compile. */
export const PLACE_KINDS: { readonly [K in PlaceKind]: PlaceDef<K> } = {
	street: STREET_PLACE,
	interior: INTERIOR_PLACE,
	bunker: BUNKER_PLACE,
	hangar: HANGAR_PLACE
};

/** What the lookup needs of the world: the buildings and the hangar, plain data. */
export interface PlaceWorld {
	readonly buildings: readonly Building[];
	readonly hangar?: SpacyHangar | null;
	/** Every depot's hangar (#1771). */
	readonly hangars?: readonly SpacyHangar[];
}

/** What of the world moves (#1731): the hangar's deck away from the street opens its shaft. */
export interface PlaceLive {
	readonly deckDown?: boolean;
	/** The building of the hangar whose deck `deckDown` is (#1771): absent, every hangar's. */
	readonly deckAt?: number;
}

/** A place: its kind, its rules, and the building it belongs to, if any. */
export interface Place {
	readonly kind: PlaceKind;
	readonly rules: PlaceRules;
	readonly building: number | null;
}

const worlds = new WeakMap<object, PlaceWorld>();

/** The lookup's world for a city's layout, made once per layout. */
export function placeWorld(layout: Pick<CityLayout, 'buildings' | 'spacyHangar'>): PlaceWorld {
	let world = worlds.get(layout);
	if (!world) {
		world = {
			buildings: layout.buildings,
			hangar: layout.spacyHangar ?? null,
			hangars: layout.spacyHangar ? [layout.spacyHangar] : []
		};
		worlds.set(layout, world);
	}
	return world;
}

/** A place claiming a point: its kind, and its building. */
export interface Claim {
	readonly kind: Exclude<PlaceKind, 'street'>;
	readonly building: number | null;
}

/**
 * Every place but the street that claims `at` (a pilot's soles, a machine's
 * feet), from the shape tests: in the order buildings, then the hangar.
 */
export function placeClaims(world: PlaceWorld, at: Vec3, live: PlaceLive = {}): Claim[] {
	const claims: Claim[] = [];
	world.buildings.forEach((b, i) => {
		const { lot } = b;
		if (at.x < lot.x0 || at.x > lot.x1 || at.z < lot.z0 || at.z > lot.z1) return;
		if (inBunkerRoom(b, at)) claims.push({ kind: 'bunker', building: i });
		if (inBuildingParts(b, at)) claims.push({ kind: 'interior', building: i });
	});
	if (inSpacyPlace(world.hangar, at, !!live.deckDown))
		claims.push({ kind: 'hangar', building: world.hangar!.building });
	return claims;
}

/** Whether kind `a` is declared to sit inside `b`, directly or through others. */
export function nestedIn(
	a: PlaceKind,
	b: PlaceKind,
	seen: ReadonlySet<PlaceKind> = new Set()
): boolean {
	if (seen.has(a)) return false;
	const within = PLACE_KINDS[a].within;
	if (within.includes(b)) return true;
	const next = new Set(seen).add(a);
	return within.some((w) => nestedIn(w, b, next));
}

const placeOf = (kind: PlaceKind, building: number | null): Place => ({
	kind,
	rules: PLACE_KINDS[kind].rules,
	building
});

/**
 * The innermost place at `at` with its rules: the claim nested in every other,
 * else the street. Claims with no stated nesting between them (a layout bug,
 * tested for) resolve to the first in `placeClaims`' order, so the answer is
 * always the same.
 */
export function placeAt(world: PlaceWorld, at: Vec3, live: PlaceLive = {}): Place {
	const claims = placeClaims(world, at, live);
	if (!claims.length) return placeOf('street', null);
	let best = claims[0]!;
	for (const c of claims) if (c !== best && nestedIn(c.kind, best.kind)) best = c;
	return placeOf(best.kind, best.building);
}

// ---------------------------------------------------------------------------
// Each pilot's place, on the run.

/** A pilot's seat (core/net/mp SeatId): single player is seat 1. */
export type PilotId = number;
export const SOLO_PILOT: PilotId = 1;

/** A pilot's place, stored on the run each tick. Plain and serializable. */
export interface PilotPlace {
	readonly kind: PlaceKind;
	readonly building: number | null;
	/**
	 * The trigger held since the pilot was last somewhere that cannot shoot
	 * (#1731): nothing fires until it is let go, so a trigger held through the
	 * lift's ride up does not fire on its own at the top.
	 */
	readonly latched: boolean;
}

/**
 * A pilot's place for this tick: where they now are (`place`), and whether
 * the trigger (`trigger`, held now) is still latched from a place that could
 * not shoot.
 */
export function stepPilotPlace(
	place: Place,
	was: PilotPlace | undefined,
	trigger: boolean
): PilotPlace {
	const latched = !place.rules.canShoot || (trigger && !!was?.latched);
	if (was && was.kind === place.kind && was.building === place.building && was.latched === latched)
		return was;
	return { kind: place.kind, building: place.building, latched };
}

/** The rules of a stored place. */
export function rulesOf(p: Pick<PilotPlace, 'kind'>): PlaceRules {
	return PLACE_KINDS[p.kind].rules;
}

/**
 * Whether pilot `id`'s weapons fire now (#1731): their place lets them, and
 * no trigger is latched from one that did not. True with no place stored (a
 * world with no places: space, the deck).
 */
export function canShootNow(
	places: Readonly<Record<PilotId, PilotPlace>> | undefined,
	id: PilotId = SOLO_PILOT
): boolean {
	const p = places?.[id];
	return !p || (rulesOf(p).canShoot && !p.latched);
}
