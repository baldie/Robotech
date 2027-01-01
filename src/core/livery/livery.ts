/**
 * A player's colour on their own parts (#1578, multiplayer spec section 7.1,
 * #1550 A). Red is everyone's colour today, so red is the identity: any other
 * colour turns the hue by as much as it takes red to that colour, keeping
 * lightness and saturation, so a texture's grain and wear survive.
 *
 * One pure function here; the shaders mirror it (render/city/pilotLivery for
 * the pilot's helmet stripe). The Veritech's parts wait on #1551. A seat's
 * colour (`#rrggbb`, core/net/mp/colour) reads as a livery by `liveryOf` (#1737).
 */
import { SEAT_COLOURS } from './colours';

export type Rgb = readonly [number, number, number];

/** One of the five seat colours by name, or a generated colour by its hue (degrees). */
export type Livery = (typeof SEAT_COLOURS)[number]['name'] | { readonly hue: number };

/** The five by name, in seat order. */
export const LIVERY_NAMES: readonly string[] = SEAT_COLOURS.map((c) => c.name);

/** A UV rectangle of the pilot's atlas (glTF UV: v from the image's top). */
export interface AtlasRegion {
	readonly name: string;
	readonly u0: number;
	readonly v0: number;
	readonly u1: number;
	readonly v1: number;
}

/**
 * The helmet's stripe on the pilot's atlas (assets/source/pilot-trellis,
 * tools/pilot/rig.ts): the helmet's block, top middle, whose red chevron and
 * two side marks are the stripe. The atlas's other reds (the badge, the
 * lenses, the dots on the sleeves) lie outside it. The shipped atlas is held
 * to it by render/city/pilotLivery.test.
 */
export const HELMET_STRIPE: AtlasRegion = {
	name: 'helmet stripe',
	u0: 0.34,
	v0: 0,
	u1: 0.72,
	v1: 0.14
};

/**
 * The helmet's square of the Earth pilot's sheet (assets/source/earth-pilot, #3401;
 * SQUARES in tools/assets/blender/earth_pilot.py): its shell is the red in it.
 */
export const CVR3_SHELL: AtlasRegion = {
	name: 'CVR-3 helmet shell',
	u0: 0,
	v0: 0.56,
	u1: 0.44,
	v1: 1
};

/** A stripe texel's least chroma (max - min): the visor's slate and the white are under it. */
export const STRIPE_CHROMA = 0.2;
/** A stripe texel's hue is at most this far from red (degrees). */
export const STRIPE_HUE = 30;

/** Hue (degrees, 0..360), saturation and lightness (0..1) of a colour. */
export function toHsl([r, g, b]: Rgb): Rgb {
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const l = (max + min) / 2;
	const d = max - min;
	if (d === 0) return [0, 0, l];
	const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
	const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
	return [h * 60, s, l];
}

/** The colour of a hue (degrees), saturation and lightness. */
export function fromHsl([h, s, l]: Rgb): Rgb {
	if (s === 0) return [l, l, l];
	const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
	const p = 2 * l - q;
	const t = (((h / 360) % 1) + 1) % 1;
	const channel = (x: number) => {
		const k = ((x % 1) + 1) % 1;
		if (k < 1 / 6) return p + (q - p) * 6 * k;
		if (k < 1 / 2) return q;
		if (k < 2 / 3) return p + (q - p) * (2 / 3 - k) * 6;
		return p;
	};
	return [channel(t + 1 / 3), channel(t), channel(t - 1 / 3)];
}

const hexRgb = (hex: string): Rgb => [
	parseInt(hex.slice(1, 3), 16) / 255,
	parseInt(hex.slice(3, 5), 16) / 255,
	parseInt(hex.slice(5, 7), 16) / 255
];

const RED_HUE = toHsl(hexRgb(SEAT_COLOURS[0]!.hex))[0];

/** How far a livery turns red's hue (degrees, 0..360): 0 for red. */
export function liveryShift(livery: Livery): number {
	const hue =
		typeof livery === 'object'
			? livery.hue
			: toHsl(hexRgb(SEAT_COLOURS.find((c) => c.name === livery)?.hex ?? SEAT_COLOURS[0]!.hex))[0];
	return (((hue - RED_HUE) % 360) + 360) % 360;
}

/**
 * A seat's colour (`#rrggbb`) as a livery (#1737): one of the five by name,
 * any other by its hue, red for anything unreadable.
 */
export function liveryOf(hex: string): Livery {
	const want = hex.trim().toLowerCase();
	const named = SEAT_COLOURS.find((c) => c.hex === want);
	if (named) return named.name;
	if (!/^#[0-9a-f]{6}$/.test(want)) return 'red';
	return { hue: toHsl(hexRgb(want))[0] };
}

/**
 * This page's own seat colour (`#rrggbb`) from the roster (#3649), as the other
 * pages see it: null in single player, before a seat, or for a seat not on the
 * roster (so single player keeps the Veritech's original yellow accents).
 */
export function seatColour(
	seat: {
		readonly you: number | null;
		readonly roster: readonly { readonly id: number; readonly colour: string }[];
	} | null
): string | null {
	const mine = seat && seat.you !== null ? seat.roster.find((r) => r.id === seat.you) : undefined;
	return mine?.colour ?? null;
}

/**
 * This page's own livery (#2343): its seat's colour from the roster, as the
 * other pages see it (#1737), so the local pilot's helmet matches. Red, today's,
 * in single player, before a seat, or for a seat not on the roster.
 */
export function seatLivery(
	seat: {
		readonly you: number | null;
		readonly roster: readonly { readonly id: number; readonly colour: string }[];
	} | null
): Livery {
	const colour = seatColour(seat);
	return colour ? liveryOf(colour) : 'red';
}

/**
 * The local pilot's livery kept to its seat's colour (#4430), every frame, as
 * the Veritech's accents are (#3649): put out for idling and seated again, a page
 * can come back in another colour. `worn` is what it wears now; `stage`, if there
 * is one, puts on a new one. Returns the livery worn from here: with no seat, `worn`.
 */
export function syncOwnLivery(
	seat: Parameters<typeof seatColour>[0],
	worn: Livery,
	stage: { wear(livery: Livery): void } | null
): Livery {
	const colour = seatColour(seat);
	if (!colour) return worn;
	const next = liveryOf(colour);
	// By value: a generated colour is a new object each time it is read.
	if (liveryShift(next) === liveryShift(worn)) return worn;
	stage?.wear(next);
	return next;
}

/** `rgb` in the livery's colour: its hue turned as red's would be, lightness and saturation kept. */
export function recolour(rgb: Rgb, livery: Livery): Rgb {
	const shift = liveryShift(livery);
	if (shift === 0) return [rgb[0], rgb[1], rgb[2]];
	const [h, s, l] = toHsl(rgb);
	return fromHsl([h + shift, s, l]);
}

/** Whether a texel of a pilot's atlas takes the player's colour: in the region `r`, and red. */
export function onStripe(u: number, v: number, rgb: Rgb, r: AtlasRegion = HELMET_STRIPE): boolean {
	if (u < r.u0 || u > r.u1 || v < r.v0 || v > r.v1) return false;
	if (Math.max(...rgb) - Math.min(...rgb) < STRIPE_CHROMA) return false;
	const [h] = toHsl(rgb);
	return Math.min(h, 360 - h) <= STRIPE_HUE;
}
