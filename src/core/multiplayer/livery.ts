/* eslint-disable @typescript-eslint/no-unused-vars -- typed stubs; the code commit fills them in */
/**
 * A player's colour on their own parts (#1578, multiplayer spec section 7.1,
 * #1550 A): one pure function the shaders mirror. Stub: the tests come first.
 */
import { SEAT_COLOURS } from '../net/mp/colour';

export type Rgb = readonly [number, number, number];

/** One of the five seat colours by name, or a generated colour by its hue (degrees). */
export type Livery = (typeof SEAT_COLOURS)[number]['name'] | { readonly hue: number };

/** The five by name, in seat order. */
export const LIVERY_NAMES: readonly string[] = [];

/** A UV rectangle of the pilot's atlas (glTF UV: v from the image's top). */
export interface AtlasRegion {
	readonly name: string;
	readonly u0: number;
	readonly v0: number;
	readonly u1: number;
	readonly v1: number;
}

/** The helmet's stripe on the pilot's atlas. */
export const HELMET_STRIPE: AtlasRegion = { name: '', u0: 0, v0: 0, u1: 0, v1: 0 };

/** Hue (degrees, 0..360), saturation and lightness (0..1) of a colour. */
export function toHsl(rgb: Rgb): Rgb {
	return rgb;
}

/** How far a livery turns red's hue (degrees): 0 for red. */
export function liveryShift(_livery: Livery): number {
	return 1;
}

/** `rgb` in the livery's colour: its hue turned as red's would be, lightness and saturation kept. */
export function recolour(_rgb: Rgb, _livery: Livery): Rgb {
	return [0, 0, 0];
}

/** Whether a texel of the pilot's atlas is the stripe: in the region, and red. */
export function onStripe(_u: number, _v: number, _rgb: Rgb): boolean {
	return true;
}

/** `?livery=blue|green|yellow|purple` (Options > Experimental > Livery colour); red otherwise. */
export function pickLivery(_search: string): Livery {
	return { hue: -1 };
}
