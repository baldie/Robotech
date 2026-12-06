// The distant battle (thin-slice spec beat 2): a VFX fake on a camera-relative
// shell, never something you can fly to. This file is the seeded layout, kept
// free of Babylon so it can be tested in node; index.ts turns it into meshes.
import { SUN_DIRECTION } from '../lighting/looks';
import { seededRandom } from '../sky/starfield';

/**
 * Looks to compare in one click: `?battle=off`, `?battle=a`, `?battle=b`
 * (issue #60, decision card #67; card letters A/B/C are off/a/b). Anything else gets the default.
 */
export type BattleId = 'off' | 'a' | 'b';

export interface BattleLook {
	readonly id: BattleId;
	readonly name: string;
	/** Distant Zentraedi cruiser silhouettes. */
	readonly ships: number;
	/** Gunfire lanes, and tracer dashes travelling each lane at once. */
	readonly lanes: number;
	readonly dashesPerLane: number;
	/** Heavy ship-to-ship beams, each fired now and then from a cruiser bow. */
	readonly beams: number;
	/** Explosion slots; each pops once a cycle at a fresh spot near its centre. */
	readonly flashes: number;
	/** Seconds between one slot's explosions, min and max. */
	readonly flashPeriod: readonly [number, number];
	/** Half-extent of the battle, in degrees across and up. */
	readonly spread: readonly [number, number];
}

export const LOOKS: Readonly<Record<BattleId, BattleLook>> = {
	off: {
		id: 'off',
		name: 'No battle',
		ships: 0,
		lanes: 0,
		dashesPerLane: 0,
		beams: 0,
		flashes: 0,
		flashPeriod: [1, 1],
		spread: [0, 0]
	},
	a: {
		id: 'a',
		name: 'Restrained',
		ships: 3,
		lanes: 9,
		dashesPerLane: 3,
		beams: 1,
		flashes: 4,
		flashPeriod: [2.2, 4.5],
		spread: [24, 9]
	},
	b: {
		id: 'b',
		name: 'Busy',
		ships: 6,
		lanes: 26,
		dashesPerLane: 4,
		beams: 3,
		flashes: 11,
		flashPeriod: [1.1, 3],
		spread: [34, 13]
	}
};

/** The guess that ships until David answers the card. */
export const DEFAULT_BATTLE: BattleId = 'a';

/** Reads `battle=` from a URL query string; unknown or missing values fall back to the default. */
export function pickBattle(search: string): BattleLook {
	const value = new URLSearchParams(search).get('battle')?.trim().toLowerCase();
	return value && Object.hasOwn(LOOKS, value) ? LOOKS[value as BattleId] : LOOKS[DEFAULT_BATTLE];
}

export type Vec3 = readonly [number, number, number];

/**
 * Where the battle sits: ahead of the spawn heading (+Z), right of and above
 * the SDF-1 (which sits left of that heading), so the opening view frames both.
 */
export const BATTLE_CENTRE: Vec3 = normalize([0.24, -0.02, 1]);

/** Gun colours. Invented, cel-bright: the RDF fires warm tracer, the Zentraedi pink beams. */
export const RDF_TRACER: Vec3 = [1, 0.84, 0.32];
export const ZENTRAEDI_FIRE: Vec3 = [1, 0.36, 0.72];

/**
 * Line half-widths in pixels at 800 px of render height (#74: thin lines, not
 * bars). Tracers come out 1.3-1.7 px across, the heavy beams 2.2-2.8 px.
 */
export const TRACER_HALF_WIDTH: readonly [number, number] = [0.65, 0.85];
export const BEAM_HALF_WIDTH: readonly [number, number] = [1.1, 1.4];

/**
 * Which way the battle is lit from: a world direction toward the light. It is
 * the sun of the lighting pass (#77, src/render/lighting/looks.ts), which also
 * puts the cruiser hulls' lit band on top. Explosions dissolve away from it
 * into a crescent that faces it. Derived, not copied, so the two never drift.
 */
export const BATTLE_LIGHT: Vec3 = SUN_DIRECTION;

/**
 * The explosion's dissolve: a hole centred just past the rim on the side away
 * from the light, growing as the explosion ages, so it eats in from that side
 * and leaves a crescent facing the light (#74). The shader reads these numbers.
 */
export const FLASH_HOLE_OFFSET = 1.1;
export const FLASH_HOLE_GROWTH = 1.8;

/**
 * Whether an explosion still covers a point at age 0-1. The point is in units of
 * the explosion's radius; `light` is the on-screen unit direction toward the light.
 * Mirrors the flash fragment shader in index.ts.
 */
export function flashKeeps(
	x: number,
	y: number,
	age: number,
	light: readonly [number, number]
): boolean {
	if (Math.hypot(x, y) > 1) return false;
	const hx = x + light[0] * FLASH_HOLE_OFFSET,
		hy = y + light[1] * FLASH_HOLE_OFFSET;
	return Math.hypot(hx, hy) >= FLASH_HOLE_GROWTH * age ** 1.5;
}

export interface ShipSpec {
	/** Unit direction of the silhouette's centre. */
	readonly direction: Vec3;
	/** Angular length in degrees. */
	readonly size: number;
	/** Roll in the view plane, radians; the bow points toward -right (the SDF-1 side). */
	readonly roll: number;
	/** 0 nearest-looking to 1 farthest-looking: far ones fade into the sky. */
	readonly haze: number;
	/** Seed for its outline. */
	readonly seed: number;
}

export interface TracerSpec {
	readonly from: Vec3;
	readonly to: Vec3;
	readonly color: Vec3;
	/** Cycle offset 0-1, cycles a second, and dash length as a share of the lane. */
	readonly phase: number;
	readonly speed: number;
	readonly length: number;
	/** Share of each cycle the dash spends on the lane; below 1 leaves a quiet gap. */
	readonly sweep: number;
	/** Half-width in pixels at 800 px of render height. */
	readonly width: number;
	/** Bursts: seconds per on/off cycle, its offset 0-1, and the share spent firing. */
	readonly gatePeriod: number;
	readonly gatePhase: number;
	readonly duty: number;
	readonly intensity: number;
}

export interface FlashSpec {
	readonly centre: Vec3;
	/** Tangent half-extents of where each explosion may land, as world offsets on a unit shell. */
	readonly axisA: Vec3;
	readonly axisB: Vec3;
	readonly period: number;
	readonly phase: number;
	/** Radius in pixels at 800 px of render height. */
	readonly size: number;
	readonly seed: number;
}

export interface BattlePlan {
	readonly ships: readonly ShipSpec[];
	readonly tracers: readonly TracerSpec[];
	readonly flashes: readonly FlashSpec[];
}

const DEG = Math.PI / 180;
/** How long a heavy beam takes to lance out and retract. */
const BEAM_SECONDS = 0.7;

export function generateBattle(look: BattleLook, seed = 0x5df1): BattlePlan {
	const rnd = seededRandom(seed);
	const between = (lo: number, hi: number) => lo + (hi - lo) * rnd();
	const [right, up] = tangents(BATTLE_CENTRE);
	const [spreadX, spreadY] = look.spread;
	/** A direction offset from the centre by degrees across and up. */
	const at = (x: number, y: number): Vec3 =>
		normalize(
			add(BATTLE_CENTRE, add(scale(right, Math.tan(x * DEG)), scale(up, Math.tan(y * DEG))))
		);

	// The Zentraedi line holds the far (right) side; the RDF fights from the
	// SDF-1's side, so their fire crosses in the middle.
	const ships: ShipSpec[] = [];
	for (let i = 0; i < look.ships; i++) {
		const x = between(0.05, 1) * spreadX;
		const y = between(-0.8, 0.8) * spreadY;
		const haze = rnd();
		ships.push({
			direction: at(x, y),
			size: (6.5 - haze * 3.5) * between(0.8, 1.15),
			roll: between(-0.12, 0.12),
			haze,
			seed: Math.floor(rnd() * 0xffffffff)
		});
	}
	// Draw the farthest first so nearer silhouettes overlap them.
	ships.sort((p, q) => q.haze - p.haze);

	const tracers: TracerSpec[] = [];
	for (let lane = 0; lane < look.lanes; lane++) {
		const rdf = lane % 2 === 0;
		const fromX = (rdf ? between(-1, 0.1) : between(-0.1, 1)) * spreadX;
		const fromY = between(-1, 1) * spreadY;
		const reach = between(4, 13);
		const angle = between(-0.55, 0.55) + (rdf ? 0 : Math.PI);
		const toX = fromX + Math.cos(angle) * reach;
		const toY = fromY + Math.sin(angle) * reach;
		const from = at(fromX, fromY),
			to = at(toX, toY);
		const speed = between(0.5, 1.1),
			gatePeriod = between(1.6, 4.2),
			gatePhase = rnd(),
			duty = between(0.35, 0.65),
			width = rdf ? between(TRACER_HALF_WIDTH[0], 0.8) : between(0.7, TRACER_HALF_WIDTH[1]);
		const color = rdf ? RDF_TRACER : ZENTRAEDI_FIRE;
		for (let d = 0; d < look.dashesPerLane; d++) {
			tracers.push({
				from,
				to,
				color,
				phase: (d + between(-0.15, 0.15)) / look.dashesPerLane,
				speed,
				length: between(0.1, 0.18),
				sweep: 1,
				width,
				gatePeriod,
				gatePhase,
				duty,
				intensity: between(0.8, 1.05)
			});
		}
	}

	// Heavy beams: a long pink lance from a cruiser bow across the field, rarely.
	for (let b = 0; b < look.beams; b++) {
		const ship = ships[b % Math.max(1, ships.length)];
		const from = ship ? ship.direction : at(spreadX * 0.6, 0);
		const reach = between(18, 30);
		const angle = Math.PI + between(-0.25, 0.25);
		const [fx, fy] = offsetOf(from, right, up);
		const period = between(5, 9);
		tracers.push({
			from,
			to: at(fx + Math.cos(angle) * reach, fy + Math.sin(angle) * reach),
			color: ZENTRAEDI_FIRE,
			phase: rnd(),
			// One lance per period: it sweeps out and retracts in BEAM_SECONDS.
			speed: 1 / period,
			length: 1.6,
			sweep: BEAM_SECONDS / period,
			width: between(BEAM_HALF_WIDTH[0], BEAM_HALF_WIDTH[1]),
			gatePeriod: 1,
			gatePhase: 0,
			duty: 1,
			intensity: 1.15
		});
	}

	const flashes: FlashSpec[] = [];
	for (let f = 0; f < look.flashes; f++) {
		const x = between(-0.9, 0.9) * spreadX;
		const y = between(-0.85, 0.85) * spreadY;
		const centre = at(x, y);
		const [a, b] = tangents(centre);
		const jitter = Math.tan(between(2.5, 5) * DEG);
		flashes.push({
			centre,
			axisA: scale(a, jitter),
			axisB: scale(b, jitter * 0.6),
			period: between(look.flashPeriod[0], look.flashPeriod[1]),
			phase: rnd(),
			size: between(9, 24),
			seed: rnd() * 100
		});
	}

	return { ships, tracers, flashes };
}

/** A convex piece of a silhouette, in ship units (length 1, bow at -x), and its tone. */
export interface ShipPiece {
	readonly points: readonly (readonly [number, number])[];
	/** 0 shadow tone, 1 lit tone. */
	readonly tone: 0 | 1;
}

/**
 * A long Zentraedi-cruiser outline from convex pieces: a tapering hull, a split
 * prow, a dorsal tower, fins. Not any one canon class; it has to read as a
 * hostile warship at a few degrees across, and nothing more.
 */
export function shipOutline(seed: number): ShipPiece[] {
	const rnd = seededRandom(seed);
	const between = (lo: number, hi: number) => lo + (hi - lo) * rnd();
	const h = between(0.075, 0.1); // hull half-height
	const prow = between(0.1, 0.16); // prong length
	const tower = between(0.08, 0.14);
	const towerX = between(0.02, 0.18);
	return [
		// Hull: long hexagon, fattest behind the middle.
		{
			tone: 0,
			points: [
				[-0.5 + prow, -h * 0.7],
				[0.05, -h],
				[0.44, -h * 0.75],
				[0.5, 0],
				[0.44, h * 0.8],
				[0.05, h],
				[-0.5 + prow, h * 0.75]
			]
		},
		// Split prow: upper and lower prongs.
		{
			tone: 0,
			points: [
				[-0.5 + prow, h * 0.1],
				[-0.5 + prow, h * 0.75],
				[-0.5, h * 0.35]
			]
		},
		{
			tone: 0,
			points: [
				[-0.5 + prow, -h * 0.7],
				[-0.5 + prow, -h * 0.1],
				[-0.5 + prow * 0.15, -h * 0.5]
			]
		},
		// Dorsal tower and the ventral keel.
		{
			tone: 0,
			points: [
				[towerX - 0.07, h * 0.9],
				[towerX + 0.09, h * 0.9],
				[towerX + 0.05, h + tower],
				[towerX - 0.03, h + tower * 0.9]
			]
		},
		{
			tone: 0,
			points: [
				[-0.12, -h * 0.9],
				[0.3, -h * 0.85],
				[0.22, -h * 1.55],
				[-0.04, -h * 1.45]
			]
		},
		// Tail fins.
		{
			tone: 0,
			points: [
				[0.36, h * 0.6],
				[0.5, h * 0.2],
				[0.54, h * 2.1]
			]
		},
		{
			tone: 0,
			points: [
				[0.38, -h * 0.5],
				[0.5, -h * 0.2],
				[0.53, -h * 1.7]
			]
		},
		// The lit band along the top of the hull: the cel key-light terminator.
		{
			tone: 1,
			points: [
				[-0.5 + prow, h * 0.42],
				[0.05, h * 0.38],
				[0.44, h * 0.48],
				[0.44, h * 0.8],
				[0.05, h],
				[-0.5 + prow, h * 0.75]
			]
		},
		{
			tone: 1,
			points: [
				[towerX - 0.07, h * 0.9],
				[towerX - 0.02, h * 0.9],
				[towerX - 0.0, h + tower * 0.92],
				[towerX - 0.03, h + tower * 0.9]
			]
		}
	];
}

/** Where a direction sits relative to the battle centre, in degrees across and up. */
function offsetOf(d: Vec3, right: Vec3, up: Vec3): [number, number] {
	const z = dot(d, BATTLE_CENTRE);
	return [Math.atan(dot(d, right) / z) / DEG, Math.atan(dot(d, up) / z) / DEG];
}

/** Right and up unit vectors perpendicular to a direction (world up is +Y). */
export function tangents(d: Vec3): [Vec3, Vec3] {
	const right = normalize(cross([0, 1, 0], d));
	return [right, cross(d, right)];
}

function add(a: Vec3, b: Vec3): Vec3 {
	return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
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
export function normalize(a: Vec3): Vec3 {
	const l = Math.hypot(a[0], a[1], a[2]);
	return [a[0] / l, a[1] / l, a[2] / l];
}
