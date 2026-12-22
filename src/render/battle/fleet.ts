// The 3D warships of the backdrop battle (#155): where each sits, how it is
// turned, and which slice of depth it draws into. Kept free of Babylon so it
// can be tested in node; hulls.ts turns it into meshes.
//
// The battle is a camera-relative shell (index.ts), so the eye is always at
// its centre. Sliding a vertex along its own ray from the eye then changes
// nothing on screen, only its depth: that is what lets a 4 km hull 38 degrees
// long keep real self-occlusion while it, and every ship behind it, fits in
// the few hundred metres between the gunfire shell and the stars.
import { CAMERA_NEAR } from '../../core/sdf1';
import { seededRandom } from '../sky/starfield';
import { normalize, type Vec3 } from '../vec3';
import { tangents, type ShipSpec } from './plan';

/**
 * `?hulls=`: the old silhouettes (flat), the generated flagship on every ship
 * in one of two paints (a, b; gen is a, today's look before #212), or David's
 * downloaded flagship model on the hero ships with the generated hull on the
 * rest (n in its own paint, ng recoloured to #163's grey-green).
 */
export type HullsId = 'flat' | 'a' | 'b' | 'gen' | 'n' | 'ng';

/** Which model the hero ships, the nearest and largest, are drawn from. */
export type HeroHull = 'generated' | 'nupetiet';

export interface HullsLook {
	readonly id: HullsId;
	readonly name: string;
	/** Draws the 3D model; false keeps the flat silhouettes. */
	readonly model: boolean;
	/** Multiplies the generated hull's base colour: the paint candidates. */
	readonly tint: Vec3;
	/** The hero ships' model: the generated flagship, or the downloaded one (#212). */
	readonly heroes: HeroHull;
	/**
	 * Recolours the downloaded model: its map's brightness times this colour,
	 * whose luminance is 1. Null draws the paint as its author made it.
	 */
	readonly heroPaint: Vec3 | null;
}

/**
 * #163's grey-green as a recolour: the generated hull's mean base colour
 * (sRGB 96, 106, 89), linearised and divided by its luminance, so the
 * downloaded hull keeps its own light and dark and takes this hue.
 */
export const GREY_GREEN_PAINT: Vec3 = [0.866, 1.066, 0.74];

const GREY_GREEN: Vec3 = [1, 1, 1];

export const HULLS: Readonly<Record<HullsId, HullsLook>> = {
	flat: {
		id: 'flat',
		name: 'Flat silhouettes (before #155)',
		model: false,
		tint: [1, 1, 1],
		heroes: 'generated',
		heroPaint: null
	},
	a: {
		id: 'a',
		name: 'Lit 3D, grey-green',
		model: true,
		tint: GREY_GREEN,
		heroes: 'generated',
		heroPaint: null
	},
	b: {
		id: 'b',
		name: 'Lit 3D, dark gunmetal',
		model: true,
		tint: [0.62, 0.66, 0.74],
		heroes: 'generated',
		heroPaint: null
	},
	gen: {
		id: 'gen',
		name: 'Generated hull on every ship (before #212)',
		model: true,
		tint: GREY_GREEN,
		heroes: 'generated',
		heroPaint: null
	},
	n: {
		id: 'n',
		name: 'Downloaded flagship for the heroes, its own paint',
		model: true,
		tint: GREY_GREEN,
		heroes: 'nupetiet',
		heroPaint: null
	},
	ng: {
		id: 'ng',
		name: 'Downloaded flagship for the heroes, grey-green',
		model: true,
		tint: GREY_GREEN,
		heroes: 'nupetiet',
		heroPaint: GREY_GREEN_PAINT
	}
};

/** The guess that ships until David answers the card (#212); #163 chose a, which gen keeps. */
export const DEFAULT_HULLS: HullsId = 'n';

/** Reads `hulls=` from a URL query string; unknown or missing values fall back to the default. */
export function pickHulls(search: string): HullsLook {
	const value = new URLSearchParams(search).get('hulls')?.trim().toLowerCase();
	return value && Object.hasOwn(HULLS, value) ? HULLS[value as HullsId] : HULLS[DEFAULT_HULLS];
}

/** Where the ships' centres sit before their depth is remapped. Any radius would do. */
export const POSE_RADIUS = 4700;

const DEG = Math.PI / 180;

/**
 * How a ship is turned out of the view plane, in degrees. Yaw swings the bow
 * toward the viewer (positive) or away, so the hull shows its length in
 * depth; pitch tips the crown toward the viewer, so the sunlit top shows.
 */
export interface Attitude {
	readonly yaw: number;
	readonly pitch: number;
}

/** The hero's attitude: bow a little toward the viewer, crown tipped to the sun. Taste call (#155). */
export const HERO_ATTITUDE: Attitude = { yaw: 24, pitch: 14 };

/** A seeded attitude for an ordinary ship: never end-on, never belly-up. */
export function attitudeOf(seed: number): Attitude {
	const rnd = seededRandom(seed ^ 0x3d5);
	return { yaw: -28 + 56 * rnd(), pitch: 4 + 18 * rnd() };
}

export interface ShipPose {
	/** Centre, in world space relative to the eye. */
	readonly position: Vec3;
	/** World directions of the model's bow (+X), crown (+Y) and the third axis (+Z = bow x crown). */
	readonly bow: Vec3;
	readonly crown: Vec3;
	readonly side: Vec3;
	/** Uniform scale from model metres to shell metres. */
	readonly scale: number;
}

/**
 * Turns a planned ship into a pose for a model `length` metres long. The ship
 * keeps the angular length the plan gave its silhouette (plan.ts: `size` is
 * the length at the shell, R tan(size)), measured along the view plane, so a
 * yawed hull is scaled up to make up for the length it turns into depth.
 */
export function shipPose(ship: ShipSpec, attitude: Attitude, length: number): ShipPose {
	const d = ship.direction;
	const [right, up] = tangents(d);
	const c = Math.cos(ship.roll),
		s = Math.sin(ship.roll);
	// The silhouette's +x (stern) in the view plane, and its up.
	const along: Vec3 = add(scale(right, c), scale(up, s));
	const over: Vec3 = add(scale(right, -s), scale(up, c));
	const toEye: Vec3 = scale(d, -1);
	const yaw = attitude.yaw * DEG,
		pitch = attitude.pitch * DEG;
	// Bow is -along, swung toward the eye by yaw.
	const bow = normalize(add(scale(along, -Math.cos(yaw)), scale(toEye, Math.sin(yaw))));
	let crown = normalize(add(scale(over, Math.cos(pitch)), scale(toEye, Math.sin(pitch))));
	// Square the crown up against the bow.
	crown = normalize(sub(crown, scale(bow, dot(crown, bow))));
	const side = cross(bow, crown);
	const span = POSE_RADIUS * Math.tan(ship.size * DEG);
	const visible = Math.max(Math.cos(yaw), 0.5);
	return {
		position: scale(d, POSE_RADIUS),
		bow,
		crown,
		side,
		scale: span / visible / length
	};
}

/**
 * The nearest and farthest any point of a posed box can be from the eye.
 * `half` is the model's half-extent along its own bow, crown and side axes.
 * The nearest point can lie inside a face, so it is a box distance, not a corner.
 */
export function radialRange(pose: ShipPose, half: Vec3): [number, number] {
	const axes = [pose.bow, pose.crown, pose.side];
	const h = half.map((v) => v * pose.scale);
	// The eye, in the box's own frame.
	const local = axes.map((a) => -dot(pose.position, a));
	const nearest = Math.hypot(
		...local.map((l, i) => {
			const clamped = Math.min(Math.max(l, -h[i]!), h[i]!);
			return l - clamped;
		})
	);
	let far = 0;
	for (let mask = 0; mask < 8; mask++) {
		let p: Vec3 = pose.position;
		for (let i = 0; i < 3; i++) p = add(p, scale(axes[i]!, (mask >> i) & 1 ? h[i]! : -h[i]!));
		far = Math.max(far, Math.hypot(...p));
	}
	return [nearest, far];
}

/**
 * The depth buffer's step `d` metres from the eye: 24 bits over the
 * camera's near plane (scene.ts), so about d² / (near · 2²⁴). WebGL gives 24
 * bits wherever it gives a depth buffer at all in practice.
 */
export function depthStep(d: number): number {
	return (d * d) / (CAMERA_NEAR * 2 ** 24);
}

/** Room between two ships' slices: ten depth steps at the back of the band (#155 review). */
export const DEPTH_GAP = 6;

/**
 * Splits the depth between `near` and `far` into one slice per ship, back
 * to front across every front: the haziest (farthest-looking) ships deepest,
 * the heroes nearest, so where two hulls overlap the nearer-looking one
 * always wins. Each slice is sized by the ship's angular length: the heroes
 * get the most depth precision. Returned in plan order.
 */
export function depthSlices(
	ships: readonly Pick<ShipSpec, 'size' | 'haze' | 'hero'>[],
	near: number,
	far: number,
	gap = DEPTH_GAP
): [number, number][] {
	const weights = ships.map((s) => Math.max(s.size, 3));
	const total = weights.reduce((a, b) => a + b, 0);
	const room = far - near - gap * Math.max(ships.length - 1, 0);
	const order = ships
		.map((_, i) => i)
		.sort((i, j) => {
			const p = ships[i]!,
				q = ships[j]!;
			if (!!p.hero !== !!q.hero) return p.hero ? 1 : -1;
			return q.haze - p.haze || i - j;
		});
	const slices: [number, number][] = new Array(ships.length);
	let at = far;
	for (const i of order) {
		const width = (room * weights[i]!) / total;
		slices[i] = [at - width, at];
		at -= width + gap;
	}
	return slices;
}

/**
 * Where a point `r` from the eye lands once its ship's [from] range is
 * squeezed into its [to] slice. The vertex shader in hulls.ts does the same.
 */
export function remapRadius(r: number, from: [number, number], to: [number, number]): number {
	const k = Math.min(Math.max((r - from[0]) / Math.max(from[1] - from[0], 1e-6), 0), 1);
	return to[0] + (to[1] - to[0]) * k;
}

function add(a: Vec3, b: Vec3): Vec3 {
	return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function sub(a: Vec3, b: Vec3): Vec3 {
	return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function scale(a: Vec3, s: number): Vec3 {
	return [a[0] * s, a[1] * s, a[2] * s];
}
function dot(a: Vec3, b: Vec3): number {
	return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function cross(a: Vec3, b: Vec3): Vec3 {
	return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
