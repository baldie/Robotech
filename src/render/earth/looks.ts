// Earth in the backdrop (#153), kept free of Babylon so it can be tested in
// node; index.ts draws a look. David: "When you are facing the SDF-1, the
// earth should loom large behind it."
//
// The planet is a backdrop like the stars: a direction and an angular size,
// never a place you can fly to. The SDF-1 is in orbit (Canon.md, Timeline), so
// Earth fills a great part of the sky. Where it sits is chosen for the two
// moments the player faces the ship: the opening view, which looks back along
// bearing -115, 15 up (battle/plan.ts), and flying back after the launch,
// which looks along about -120. The spawn view (`?intro=0`, bearing 0) does not
// see it.
//
// Lit by SUN_DIRECTION, the same sun as the hull (Decisions/0013), so the
// terminator always agrees with the light on the ship.
//
// A taste call (constitution §2: guess, ship reversibly, log it). `?earth=off`
// is the game before #153; the others are the candidates on its decision card.
import { SUN_DIRECTION } from '../lighting/looks';
import { bearing } from '../battle/plan';
import { normalize, type Vec3 } from '../vec3';

export type EarthId = 'off' | 'a' | 'b';

export interface EarthLook {
	readonly id: EarthId;
	readonly name: string;
	/** Compass bearing (0 = +Z, 90 = +X) and elevation of the planet's centre, degrees. */
	readonly yaw: number;
	readonly pitch: number;
	/** Half the angle the planet spans, degrees: 60 is a low orbit, 20 a high one. */
	readonly angularRadius: number;
	/** The surface point nearest the viewer, the middle of the disc, degrees. */
	readonly lat: number;
	readonly lon: number;
	/** Turns the globe about the line of sight; 0 keeps north toward world up. Degrees. */
	readonly roll: number;
}

export const EARTHS: Readonly<Record<EarthId, EarthLook | null>> = {
	off: null,
	// Low orbit, like the reference David gave: the limb arcs across the open
	// sky left of the ship and runs on behind it, and the planet fills the
	// lower half of the view. Its centre is far below, so the part in frame is
	// the day side, toward the sun.
	//
	// Over the Gulf of Mexico (#170). At (8 N, 150 E) the frame held only the
	// open western Pacific, so all a player saw was cloud on blue: no land.
	// From here the opening frame holds Mexico, the Gulf and the Caribbean, and
	// flying round brings in Florida and Central America.
	a: {
		id: 'a',
		name: 'Low orbit: the limb behind the ship',
		yaw: -125,
		pitch: -35,
		angularRadius: 62,
		lat: 12,
		lon: -90,
		roll: 0
	},
	// High orbit: the whole globe, a disc 44 degrees across in the open sky
	// beside the ship's left arm, the terminator and the night side's lights
	// in view.
	b: {
		id: 'b',
		name: 'High orbit: the whole globe beside the ship',
		yaw: -122,
		pitch: 12,
		angularRadius: 26,
		lat: 20,
		lon: 175,
		roll: 0
	}
};

/** The guess that ships until David answers the card (#153). */
export const DEFAULT_EARTH: EarthId = 'a';

/** Reads `earth=` from a URL query string; unknown or missing values fall back to the default. */
export function pickEarth(search: string): EarthLook | null {
	const value = new URLSearchParams(search).get('earth')?.trim().toLowerCase();
	return value && Object.hasOwn(EARTHS, value) ? EARTHS[value as EarthId] : EARTHS[DEFAULT_EARTH];
}

/** How far the atmosphere's glow reaches past the limb, in Earth radii. Taste call. */
export const ATMOSPHERE = 0.025;

/**
 * The blue haze over the surface (#170): a thin floor where the ground faces
 * the viewer, thickening toward the limb. The floor was 0.12, which washed the
 * dark ocean to the pale blue of thin cloud, so the two could not be told apart.
 */
export const HAZE = { floor: 0.04, limb: 0.7, power: 4 } as const;

/** How much haze lies over a point seen at `graze` (0 head on, 1 edge on), before the dusk fade. */
export function haze(graze: number): number {
	return Math.min(1, Math.max(0, HAZE.floor + graze ** HAZE.power * HAZE.limb));
}

/**
 * The cloud map's cover is eased through these edges (#170): the faint veils
 * below the lower one clear away, so open sea reads as sea, and the cores
 * above the upper one are solid.
 */
export const CLOUD_EDGES = [0.1, 0.9] as const;

/** How much a cloud map value covers the ground: the shader's smoothstep through CLOUD_EDGES. */
export function cloudCover(value: number): number {
	const t = Math.min(1, Math.max(0, (value - CLOUD_EDGES[0]) / (CLOUD_EDGES[1] - CLOUD_EDGES[0])));
	return t * t * (3 - 2 * t);
}

const DEG = Math.PI / 180;

/** Unit direction from the viewer to the planet's centre. */
export function earthCentre(look: EarthLook): Vec3 {
	return bearing(look.yaw, look.pitch);
}

/**
 * The planet's centre in Earth radii from the viewer. The shader traces a ray
 * against a unit sphere this far off, so every number it works with is near 1
 * whatever distance the mesh is drawn at: no precision lost to kilometres.
 */
export function earthDistance(look: EarthLook): number {
	return 1 / Math.sin(look.angularRadius * DEG);
}

/**
 * Degrees of arc on the globe from the facing point to the horizon: all of the
 * planet this viewer can ever see, whichever way they turn. acos(1 / distance).
 */
export function horizonArc(look: EarthLook): number {
	return 90 - look.angularRadius;
}

/** Half the angle the drawn cap covers: the disc plus the atmosphere's glow, with a margin. */
export function capAngle(look: EarthLook): number {
	const limb = Math.asin(Math.min(1, (1 + ATMOSPHERE * 1.5) / earthDistance(look))) / DEG;
	return Math.min(89, limb + 1);
}

/** A point on the globe from latitude and longitude: x toward 0 E, z toward 90 E, y north. */
export function surfacePoint(lat: number, lon: number): Vec3 {
	const c = Math.cos(lat * DEG);
	return [c * Math.cos(lon * DEG), Math.sin(lat * DEG), c * Math.sin(lon * DEG)];
}

type Mat3 = [Vec3, Vec3, Vec3];

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/**
 * The rotation from world directions into the globe's own frame (surfacePoint's
 * axes), as rows. It turns the surface point (lat, lon) to face the viewer, with
 * the globe's north toward world up, turned by `roll`.
 *
 * Built from two matching bases: at the sub-viewer point, its outward normal,
 * east and north in the globe's frame, against the same three in the world.
 * East is the viewer's right with north up, which is `cross(up, forward)` in
 * Babylon's left-handed world, so the map is never mirrored.
 */
export function earthFrame(look: EarthLook): Mat3 {
	const lat = look.lat * DEG,
		lon = look.lon * DEG;
	const p0 = surfacePoint(look.lat, look.lon);
	const e0: Vec3 = [-Math.sin(lon), 0, Math.cos(lon)];
	const n0: Vec3 = [-Math.sin(lat) * Math.cos(lon), Math.cos(lat), -Math.sin(lat) * Math.sin(lon)];

	const forward = earthCentre(look);
	const f = scale(forward, -1);
	// World up, made square to the line of sight, then rolled about it.
	let up = normalize(sub([0, 1, 0], scale(f, f[1])));
	const side = normalize(cross(up, forward));
	const r = look.roll * DEG;
	up = normalize([
		up[0] * Math.cos(r) + side[0] * Math.sin(r),
		up[1] * Math.cos(r) + side[1] * Math.sin(r),
		up[2] * Math.cos(r) + side[2] * Math.sin(r)
	]);
	const east = normalize(cross(up, forward));

	// world -> globe = [p0 e0 n0] * [f east up]^T: each world vector is split
	// into its f, east and up parts, which become p0, e0 and n0 parts.
	const rows: Vec3[] = [0, 1, 2].map((i) => {
		const pick = (v: Vec3) => v[i]!;
		return [
			pick(p0) * f[0] + pick(e0) * east[0] + pick(n0) * up[0],
			pick(p0) * f[1] + pick(e0) * east[1] + pick(n0) * up[1],
			pick(p0) * f[2] + pick(e0) * east[2] + pick(n0) * up[2]
		];
	});
	return rows as Mat3;
}

/** Applies a frame from earthFrame to a world direction. */
export function toGlobe(frame: Mat3, v: Vec3): Vec3 {
	return [dot(frame[0], v), dot(frame[1], v), dot(frame[2], v)];
}

/** The frame as GLSL wants a mat3: column-major, so `frame * v` in the shader is toGlobe. */
export function frameUniform(frame: Mat3): Float32Array {
	const out = new Float32Array(9);
	for (let col = 0; col < 3; col++)
		for (let row = 0; row < 3; row++) out[col * 3 + row] = frame[row]![col]!;
	return out;
}

/** Below this, a direction is taken to be on the pole, where longitude has no value. */
export const POLE_EPSILON = 1e-6;

/**
 * The map coordinates of a direction in the globe's frame, as the fragment
 * shader computes them: u is longitude (0 E at 0.5, east increasing), v is
 * latitude (north at 1, Babylon's default invertY puts the image's top there).
 */
export function globeUv(g: Vec3): [number, number] {
	const gx = Math.abs(g[0]) + Math.abs(g[2]) < POLE_EPSILON ? POLE_EPSILON : g[0];
	const u = Math.atan2(g[2], gx) / (2 * Math.PI) + 0.5;
	const v = Math.asin(Math.max(-1, Math.min(1, g[1]))) / Math.PI + 0.5;
	return [u, v];
}

/**
 * Where a view ray from the viewer meets the globe: its outward unit normal in
 * world space, or null for a miss. The same trace as the fragment shader in
 * index.ts, kept here so tests can say what is drawn where.
 */
export function traceEarth(look: EarthLook, ray: Vec3): Vec3 | null {
	const v = normalize(ray);
	const d = earthDistance(look);
	const centre = scale(earthCentre(look), d);
	const b = dot(v, centre);
	const h = b * b - (d * d - 1);
	if (b <= 0 || h < 0) return null;
	const t = b - Math.sqrt(h);
	return normalize(sub(scale(v, t), centre));
}

/** How lit a point on the globe is: 1 where the sun is overhead, below 0 on the night side. */
export function sunlight(normal: Vec3): number {
	return dot(normal, SUN_DIRECTION);
}
