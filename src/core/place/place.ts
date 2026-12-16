/**
 * One place lookup (#1763): typed stubs for the test-first commit (#1557).
 * The next commit fills them in.
 */
import type { Vec3 } from '../math';
import type { Building, CityLayout } from '../city/layout';
import type { SpacyHangar } from '../city/spacyHangar';

export type PlaceKind = 'street' | 'interior' | 'bunker' | 'hangar';
export interface PlaceRules {
	readonly canShoot: boolean;
	readonly indoors: boolean;
	readonly floor: 'indoor' | null;
}
export interface PlaceDef<K extends PlaceKind = PlaceKind> {
	readonly kind: K;
	readonly within: readonly PlaceKind[];
	readonly rules: PlaceRules;
}
const STUB: PlaceDef = {
	kind: 'street',
	within: ['street'],
	rules: { canShoot: true, indoors: false, floor: null }
};
export const PLACE_KINDS = { street: STUB, interior: STUB, bunker: STUB, hangar: STUB } as {
	readonly [K in PlaceKind]: PlaceDef<K>;
};
export interface PlaceWorld {
	readonly buildings: readonly Building[];
	readonly hangar: SpacyHangar | null;
}
export interface PlaceLive {
	readonly deckDown?: boolean;
}
export interface Place {
	readonly kind: PlaceKind;
	readonly rules: PlaceRules;
	readonly building: number | null;
}
export interface Claim {
	readonly kind: Exclude<PlaceKind, 'street'>;
	readonly building: number | null;
}
export function placeWorld(layout: Pick<CityLayout, 'buildings' | 'spacyHangar'>): PlaceWorld {
	return { buildings: layout.buildings, hangar: layout.spacyHangar ?? null };
}
export function placeClaims(_world: PlaceWorld, _at: Vec3, _live: PlaceLive = {}): Claim[] {
	return [
		{ kind: 'interior', building: 0 },
		{ kind: 'bunker', building: 0 }
	];
}
export function nestedIn(_a: PlaceKind, _b: PlaceKind): boolean {
	return false;
}
export function placeAt(_world: PlaceWorld, _at: Vec3, _live: PlaceLive = {}): Place {
	return { kind: 'street', rules: STUB.rules, building: null };
}
export type PilotId = number;
export const SOLO_PILOT: PilotId = 1;
export interface PilotPlace {
	readonly kind: PlaceKind;
	readonly building: number | null;
	readonly latched: boolean;
}
export function stepPilotPlace(
	_place: Place,
	_was: PilotPlace | undefined,
	_trigger: boolean
): PilotPlace {
	return { kind: 'street', building: null, latched: false };
}
export function canShootNow(
	_places: Readonly<Record<PilotId, PilotPlace>> | undefined,
	_id: PilotId = SOLO_PILOT
): boolean {
	return true;
}
