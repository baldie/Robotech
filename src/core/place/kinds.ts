/**
 * The kinds of place (#1763) and what a place's rules are. Types only, so each
 * kind can declare its rules where its shape is defined (core/city/layout the
 * street, core/city/surface a building's inside and a depot's bunker room,
 * core/city/spacyHangar the U.N. Spacy hangar) and core/place gathers them.
 *
 * A new room gets its rules by saying what kind of place it is: add its kind
 * here, declare it beside its shape test, and list it in core/place PLACE_KINDS
 * (the `Record` there will not compile without it).
 */

/** Every kind of place a point can be in. The street is the root: anywhere no other place claims. */
export type PlaceKind = 'street' | 'interior' | 'bunker' | 'hangar';

/** What holds in a place: read by the run's step, the HUD and the audio, never decided by them. */
export interface PlaceRules {
	/** The pilot's and the machine's weapons fire here (#1731: not in the hangar). */
	readonly canShoot: boolean;
	/** Under a roof (#719's muffle, #1727's alert, later slices). */
	readonly indoors: boolean;
	/** What a foot comes down on here (#1257), or null for the ground's own (grass or concrete). */
	readonly floor: 'indoor' | null;
}

/** A kind of place: its rules, and the places it may lie inside (its stated nesting). */
export interface PlaceDef<K extends PlaceKind = PlaceKind> {
	readonly kind: K;
	/**
	 * The kinds this one may sit inside. A point two places claim belongs to the
	 * one nested in the other; two claims with neither nested is a layout bug
	 * (core/place's test looks for it).
	 */
	readonly within: readonly PlaceKind[];
	readonly rules: PlaceRules;
}
