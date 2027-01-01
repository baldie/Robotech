/**
 * Every pickup in Macross City, by kind (#556). David, 2026-12-09: "all
 * pickup items should appear on the player's radar, but use different colors.
 * and they should have loot beams that are not larger than 1 story (so they
 * don't stick out of rooftops)".
 *
 * One list a frame of what is still to take: protoculture crystals placed in
 * the buildings, the run's supplies at the roadside, the depots' toolkit racks,
 * and Minmei's tape (or the stereo, while it is carried). The radar (./radar)
 * marks each in its kind's colour and shape; render/city/lootBeams stands a
 * beam of the same colour on each, a storey tall at most.
 *
 * Engine-free and free of the city's code: the HUD imports it at boot.
 */
import type { SupplyKind } from '../meters/supplies';

export type LootKind = 'protoculture' | 'ordnance' | 'cassette' | 'toolkit' | 'beacon';

export const LOOT_KINDS: readonly LootKind[] = [
	'protoculture',
	'ordnance',
	'cassette',
	'toolkit',
	'beacon'
];

/**
 * What the radar marks: a pickup by its kind, a foe (#654), the spare
 * Veritech waiting at its bay (#676), or the stereo in its radio shop (#690).
 */
export type RadarKind = LootKind | 'foe' | 'spare' | 'stereo' | 'salvage' | 'alpha';

/** A radar mark's shape on the pilot's storey: told apart by shape as well as colour. */
export type LootShape =
	| 'dot'
	| 'diamond'
	| 'ring'
	| 'star'
	| 'plus'
	| 'wedge'
	| 'fighter'
	| 'boombox'
	| 'cross'
	| 'garage'
	| 'cyclone'
	| 'nut';

/*
 * Taste call (taste:ui, #556; a guess not yet seen by David, Taste.md): one
 * colour and one shape a kind, so colour is never the only cue. Bright on
 * the scope's near-black face (CIELAB L* 49 to 100 against its 5) and on the
 * city's greys, each with the scope's black ink round it. The stencils lead:
 * protoculture keeps the scope's amber (#434), ordnance its yellow;
 * Minmei's tape is pink; a toolkit white. Red on the radar is
 * for enemies only (#1138, David), and loot.test.ts holds every mark but the
 * foe 30° of hue off its red.
 * Simulated for protanopia, deuteranopia and tritanopia (Machado 2009, full
 * severity), no two are closer than Î”E 13 (loot.test.ts holds it), and the
 * closest pairs (amber and yellow; yellow and white for tritanopes) differ in
 * lightness and in shape.
 */
export const LOOT_LOOK: Readonly<Record<LootKind, { colour: string; shape: LootShape }>> = {
	protoculture: { colour: '#ffb43c', shape: 'dot' },
	ordnance: { colour: '#fff76b', shape: 'diamond' },
	cassette: { colour: '#ffa3e6', shape: 'star' },
	toolkit: { colour: '#ffffff', shape: 'plus' },
	// The targeting beacon (#927): a target's X, in a mint no other mark has (taste:ui guess, not yet seen by David).
	beacon: { colour: '#3dffc8', shape: 'cross' }
};

/*
 * Taste call (taste:ui, #654; a guess not yet seen by David): the enemy on the
 * radar is a wedge in the red-pink of the HUD's spotted `!` (#469, theme.css),
 * the colour the game already uses for a Zentraedi that has you. No pickup is
 * a wedge, and loot.test.ts holds it Î”E 13 from every pickup's colour under
 * the same three simulations.
 */
export const FOE_LOOK: { readonly colour: string; readonly shape: LootShape } = {
	colour: '#ff5a6e',
	shape: 'wedge'
};

/*
 * Taste call (taste:ui, #676; a guess, not yet seen by David): the spare
 * Veritech on the radar is the fighter's plan, the same symbol as its mark on
 * screen (ui/hud/machineMark, theme.css), in a deep amber. The screen mark's
 * own amber is protoculture's on the scope, so the radar's is darker and more
 * orange: still the spare's family, but loot.test.ts holds it Î”E 13 from every
 * pickup and the foe under the same three simulations (the nearest, about 15,
 * is protoculture for a deuteranope, and the shape tells those two apart).
 */
export const SPARE_LOOK: { readonly colour: string; readonly shape: LootShape } = {
	colour: '#e08000',
	shape: 'fighter'
};

/*
 * Taste call (taste:ui, #3730; a guess not yet seen by David, Taste.md): the
 * parked Cyclone on Earth's radar is a side-profile motorcycle silhouette in a
 * bright sky-blue echoing the bike's pale blue-green paint (#3408). Distinct
 * from amber protoculture cells, red-pink Invid and the deep-amber spare
 * garage, and loot.test.ts holds it ΔE 13 from every other radar mark under
 * all three colour-vision simulations and well off the foe's red hue.
 */
export const CYCLONE_LOOK: { readonly colour: string; readonly shape: 'cyclone' } = {
	colour: '#3eb0ff',
	shape: 'cyclone'
};

/*
 * Taste call (taste:ui, #690; a guess, not yet seen by David): the stereo on
 * the radar is Minmei's tape's pink (#556), the two ends of one errand, told
 * apart by shape: the tape a star, the stereo a boombox (a body wider than
 * tall, two speaker holes and a handle). No other mark is that shape; its
 * colour is the tape's, so loot.test.ts holds it Î”E 13 from every other
 * pickup, the foe and the spare, as the tape is.
 */
export const STEREO_LOOK: { readonly colour: string; readonly shape: LootShape } = {
	colour: LOOT_LOOK.cassette.colour,
	shape: 'boombox'
};

/*
 * Taste call (taste:ui, #4098; a guess, not yet seen by David): a salvage point
 * on Earth's radar (scrap still to take) is a violet hex nut (#9b6bff): wreckage and
 * hardware, never a pickup, so no beam and no blip. No other mark is violet or
 * a hexagon; loot.test.ts holds it ΔE 13 from every other mark under the three
 * colour-vision simulations and off the foe's red hue.
 */
export const SALVAGE_LOOK: { readonly colour: string; readonly shape: LootShape } = {
	colour: '#9b6bff',
	shape: 'nut'
};

/*
 * Taste call (taste:ui, #4362; a guess, not yet seen by David): the hangar with the
 * Alpha Fighter in it, once its cloth is off, is a jet from above in the spare
 * Veritech's deep amber (#676): a machine of yours, waiting. Macross City's spare is
 * never on the same scope, and Earth's spare garage is that colour in another shape.
 */
export const ALPHA_LOOK: { readonly colour: string; readonly shape: LootShape } = SPARE_LOOK;

/**
 * Always shown on the radar (#998): the kinds the pilot must always be able to
 * find in a city this size, whatever the distance. On the scope each is held
 * on its edge in its direction however far off, its pip solid, and within
 * range is on the scope like any contact; steady (always lit, never blinking
 * with the ping) and never a blip. From the cockpit, where there is no scope,
 * each has a flight mark on screen (ui/hud/shopMark). The spare Veritech
 * (#676), Minmei's disc and the stereo (#690), the targeting beacon (#998), and
 * the Alpha Fighter's hangar on Earth (#4362).
 *
 * One property a kind, so a new kind is a decision here, not a special case
 * in the radar: every RadarKind must say yes or no.
 */
export const ALWAYS_SHOWN: Readonly<Record<RadarKind, boolean>> = {
	protoculture: false,
	ordnance: false,
	toolkit: false,
	foe: false,
	cassette: true,
	stereo: true,
	salvage: false,
	spare: true,
	beacon: true,
	alpha: true
};

/** The kinds always shown on the radar (#998), in one list. */
export const ALWAYS_SHOWN_KINDS: readonly RadarKind[] = (
	Object.keys(ALWAYS_SHOWN) as RadarKind[]
).filter((k) => ALWAYS_SHOWN[k]);

/** How the radar draws a kind (#556, #654, #676, #690). */
export const radarLook = (
	kind: RadarKind
): { readonly colour: string; readonly shape: LootShape } =>
	kind === 'foe'
		? FOE_LOOK
		: kind === 'spare'
			? SPARE_LOOK
			: kind === 'stereo'
				? STEREO_LOOK
				: kind === 'salvage'
					? SALVAGE_LOOK
					: kind === 'alpha'
						? ALPHA_LOOK
						: LOOT_LOOK[kind];

/** A kind's colour as sRGB, 0 to 1 a channel, for a shader. */
export function lootRgb(kind: LootKind): [number, number, number] {
	const h = LOOT_LOOK[kind].colour;
	return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
}

/** What a supply is on the radar: the guided salvo's crate and the dumbfire's are both ordnance. */
// Every supply kind is ordnance since the shield pack went (#1517); the argument stays for a new kind.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function lootOfSupply(_kind: SupplyKind): LootKind {
	return 'ordnance';
}

/** A run's supply as the radar and the beams see it (#1138: the one mapping, tested over every kind). */
export function supplyLoot(s: {
	readonly id: number;
	readonly kind: SupplyKind;
	readonly x: number;
	readonly y: number;
	readonly z: number;
}): LootPoint {
	return { id: `supply.${s.id}`, kind: lootOfSupply(s.kind), x: s.x, y: s.y, z: s.z };
}

/**
 * The loot beams (#556): one thin column of light on each pickup, its kind's
 * colour, as tall as the storey it lies on allows (render/city/lootBeams).
 * Taste guesses (ui), not yet seen by David.
 */
export const LOOT_BEAMS = {
	/** The most drawn at once, nearest the eye first: two triangles each, from the effects' slice (#519). */
	cap: 32,
	/** Its width (m)... */
	width: 0.7,
	/** ...widened this much a metre away, so a far one still reads from the air. */
	widen: 0.004,
	/** Beams are drawn within this of the eye (m): the supplies' own reach. */
	reach: 500,
	/** The eye moves this far (m) before the nearest are picked again. */
	restep: 6,
	/**
	 * Up close it sharpens (#838). The beam adds its light, which over a pale
	 * wall indoors summed past white, and the bloom spread the clipped column
	 * into a blur. Nearer than `far` it turns from adding light to covering
	 * what is behind it, its colour held under `peak`, so it can never be
	 * brighter than that or the wall: nothing clips, nothing blooms, and its
	 * hard core and bands stay crisp. Fully so within `near`; narrower too.
	 * Taste guess (colour-lighting), not yet seen by David.
	 */
	sharp: {
		/** Fully sharp within this of the eye (m)... */
		near: 4,
		/** ...as it always was beyond this (m), smoothly between. */
		far: 14,
		/** Its width when fully sharp (m). */
		width: 0.45,
		/** How much of what is behind the beam it covers, at its full alpha. */
		cover: 0.8,
		/** The brightest its colour may be, as displayed luma: under the bloom's threshold. */
		peak: 0.88
	}
} as const;

/**
 * The beams in the Earth town (#3185): the city's shape and height, drawn for
 * daylight and for a pilot on foot. Added light vanishes against a low sun's
 * peach sky, so there a beam covers what is behind it, with a darker edge,
 * until it is near enough to sharpen as the city's does. Taste guesses (ui),
 * not yet seen by David.
 */
export const TOWN_BEAMS = {
	/** It fades out from this far off (m) to nothing at about where the radar's rim stops marking (onfoot/radar). */
	fade: [100, 150],
	/** How much of what is behind its core it covers, and its edge does. */
	core: 0.95,
	rim: 0.75,
	/** The edge's colour: its amber, in shade. */
	edge: [0.62, 0.3, 0.03]
} as const;

const smoothstep = (e0: number, e1: number, x: number): number => {
	const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
	return t * t * (3 - 2 * t);
};

/**
 * How sharp a beam `d` metres from the eye is (#838): 1 within
 * `LOOT_BEAMS.sharp.near`, 0 beyond `far`, smooth between. The shader in
 * render/city/lootBeams.ts computes the same.
 */
export const beamSharpness = (d: number): number =>
	1 - smoothstep(LOOT_BEAMS.sharp.near, LOOT_BEAMS.sharp.far, d);

type Rgb = readonly [number, number, number];

/** Displayed luma (Rec. 709 weights) of an sRGB colour. */
export const luma = ([r, g, b]: Rgb): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * The displayed frame where a beam lies (#838), as the shader and its blend
 * (premultiplied, Porter-Duff over) make it: `rgb` the kind's colour, `a` the
 * beam's alpha there (core or rim, band, haze), `behind` what was drawn
 * behind it, `k` its sharpness. At `k` 0 it adds `rgbÂ·aÂ²`, exactly the
 * additive blend it always had; at 1 it covers, in its colour held under
 * `LOOT_BEAMS.sharp.peak`.
 */
export function beamPixel(rgb: Rgb, a: number, behind: Rgb, k: number): Rgb {
	const { cover, peak } = LOOT_BEAMS.sharp;
	const gain = Math.min(1, peak / Math.max(luma(rgb), 1e-3));
	const over = a * cover;
	return rgb.map(
		(c, i) => c * (a * a * (1 - k) + gain * over * k) + behind[i]! * (1 - k * over)
	) as unknown as Rgb;
}

/** The most triangles the beams ever draw: their share of the effects' slice. */
export const lootBeamTriangles = (): number => 2 * LOOT_BEAMS.cap;

/** One pickup still to take: y is the floor it lies on. */
export interface LootPoint {
	readonly id: string;
	readonly kind: LootKind;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/**
	 * Used where it stands, never picked up (#896): the stereo in the radio
	 * shop. It stays a target, but no beam stands on it: a beam says "pick me up".
	 */
	readonly inPlace?: boolean;
}

/**
 * Whether a beam stands on it (#896, David: "remove loot beam for boombox -
 * the player cannot pick the boombox up, so it sends the wrong signal"):
 * every pickup, never what is used in place.
 */
export const takesBeam = (p: LootPoint): boolean => !p.inPlace;

/**
 * Minmei's errand as loot (#556, #690): the tape, a pickup, or the stereo it
 * goes into, used in place (#896), so the stereo gets no beam.
 */
export function cassetteLoot(t: { id: string; x: number; y: number; z: number }): LootPoint {
	const p: LootPoint = { id: t.id, kind: 'cassette', x: t.x, y: t.y, z: t.z };
	return t.id.startsWith('cassette.stereo') ? { ...p, inPlace: true } : p;
}

const off = (search: string, key: string) => {
	const raw = new URLSearchParams(search).get(key)?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return raw === 'off' || raw === '0' || raw === 'false';
};

/** The loot beams (#556): standard; `?lootbeam=off` is the debug kill switch. */
export const pickLootBeams = (search: string): boolean => !off(search, 'lootbeam');

/** The beam sharpening up close (#838): standard; `?beam=old` is the debug kill switch. */
export const pickSharpBeam = (search: string): boolean =>
	new URLSearchParams(search).get('beam')?.trim().toLowerCase() !== 'old';

/**
 * Every item's beam (#840, David: "all items should have a loot beam"):
 * standard, and the protoculture a fallen building threw onto its rubble
 * (#531) gets one too, where before only the floors it was placed on did,
 * standing in the air over the pile. `?beams=all-off` is the debug kill
 * switch: the set before.
 */
export const pickEveryBeam = (search: string): boolean =>
	new URLSearchParams(search).get('beams')?.trim().toLowerCase() !== 'all-off';

/** The protoculture a run reads for the beams (core/onfoot/protoculture). */
export interface ProtocultureSource {
	known(building: number): readonly { id: string; x: number; y: number; z: number }[] | null;
	loose(
		x: number,
		z: number,
		reach: number
	): readonly { id: string; x: number; y: number; z: number }[];
	readonly collected: ReadonlySet<string>;
}

/**
 * The protoculture still to take, as loot: what is placed in the `buildings`
 * standing and, with `every` (#840), what lies on the rubble of those that
 * fell (`fallen`), never what the fall buried. Without `every`, the set before
 * #840: every placed floor, fallen or not.
 */
export function protoculturePoints(
	proto: ProtocultureSource,
	buildings: number,
	fallen: (building: number) => boolean,
	every: boolean
): LootPoint[] {
	const points: LootPoint[] = [];
	const seen = new Set<string>();
	const add = (p: { id: string; x: number; y: number; z: number }) => {
		if (proto.collected.has(p.id) || seen.has(p.id)) return;
		seen.add(p.id);
		points.push({ id: p.id, kind: 'protoculture', x: p.x, y: p.y, z: p.z });
	};
	for (let id = 0; id < buildings; id++) {
		if (every && fallen(id)) continue;
		for (const p of proto.known(id) ?? []) add(p);
	}
	if (every) for (const p of proto.loose(0, 0, Infinity)) add(p);
	return points;
}

/**
 * Every pickup on the radar in its own colour (#556): standard;
 * `?radarloot=off` is the debug kill switch, and the scope is as it was (#415):
 * protoculture and the cassette only, all amber.
 */
export const pickRadarLoot = (search: string): boolean => !off(search, 'radarloot');

/**
 * The `cap` points nearest `eye` within `reach` metres (in 3D), nearest
 * first, of those that take a beam (`takesBeam`, #896). The beams draw these.
 */
export function nearestLoot(
	points: readonly LootPoint[],
	eye: { x: number; y: number; z: number },
	cap: number,
	reach: number
): LootPoint[] {
	const near: { p: LootPoint; d: number }[] = [];
	for (const p of points) {
		if (!takesBeam(p)) continue;
		const d = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
		if (d <= reach) near.push({ p, d });
	}
	near.sort((a, b) => a.d - b.d);
	return near.slice(0, cap).map((n) => n.p);
}
