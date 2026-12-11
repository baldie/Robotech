/**
 * The fighter's landing gear (#229): it comes down on its own when the craft is
 * slow and low over a surface, and tucks away when it speeds up or climbs. No
 * control: the player never thinks about it.
 *
 * Engine-free and stepped on the run's fixed steps (core/run.ts). The renderer
 * (render/gear.ts) turns the parts by `gearPose`.
 *
 * The parts are the VF-1's own: the asset pipeline keeps the source rig's gear
 * bones as pivot nodes in the baked slice (tools/assets/config.ts,
 * `articulate`), named as `GEAR_PARTS` below. As authored, the gear is down and
 * every door is shut, so "down" turns only the doors and "up" only the legs.
 */
import { localTop, type Box } from '../collision/proxy';
import { clamp, rotateVector, smoothstep, type Quat, type Vec3 } from '../math';

export interface GearTuning {
	/** The gear comes down at or below this speed (m/s) ... */
	deploySpeed: number;
	/** ... when also this close (m) above a surface. */
	deployHeight: number;
	/** It goes up at or above this speed (m/s) ... */
	retractSpeed: number;
	/** ... or this high (m). The gaps to the deploy figures are the hysteresis. */
	retractHeight: number;
	/**
	 * Within this height (m) the craft is on its wheels, and the gear stays down
	 * at any speed: the catapult stroke. The parked craft rides 3 m above the
	 * deck (intro/launch.ts); in flight the 7 m graze sphere keeps it higher.
	 */
	groundHeight: number;
	/** Seconds for a full cycle, up to down or down to up. */
	cycleSeconds: number;
}

/**
 * Taste call, every number a guess (#229). The flight model's floor is 40 m/s
 * and its 50% cruise 120 (flight/model.ts), so "slow" sits low in that range:
 * the gear comes down only with the throttle near idle, and goes away again
 * well before cruise. Heights are a few craft lengths (14.23 m).
 */
export const defaultGearTuning: GearTuning = {
	deploySpeed: 70,
	deployHeight: 40,
	retractSpeed: 90,
	retractHeight: 60,
	groundHeight: 6,
	cycleSeconds: 1.5
};

/** `?gear=off` (or `0`, `false`) keeps the model as authored: gear down, doors shut, no motion. */
export function pickGear(search: string): GearTuning | null {
	const raw = new URLSearchParams(search).get('gear')?.trim().toLowerCase();
	return raw === 'off' || raw === '0' || raw === 'false' ? null : { ...defaultGearTuning };
}

/**
 * Clearance (m) from `p` straight down to the nearest surface beneath it:
 * the top of a proxy box whose footprint it is over. Infinity with nothing
 * beneath. A box `p` is inside is no ground: the proxies bound their meshes
 * loosely, and a craft inside one (the breach's plug, #239 review) is not
 * sitting on it. An axis-aligned box counts by its extent; one turned about +y
 * only (the highway's spans and barriers) by its true footprint, so a narrow
 * barrier does not claim the road beside it. Any other tilt counts by its
 * world-aligned extent, which is generous. A sloped box (#793, a slanted
 * roof) is ground at its slant, not at the top of its box.
 */
export function heightAbove(boxes: readonly Box[], p: Vec3): number {
	let best = Infinity;
	for (const b of boxes) {
		const q = b.orientation;
		if (Math.abs(q.x) < 1e-9 && Math.abs(q.z) < 1e-9) {
			// Turned about +y only: the point's offset in the box's own frame.
			const yaw = 2 * Math.atan2(q.y, q.w);
			const dx = p.x - b.center.x,
				dz = p.z - b.center.z;
			const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
			const lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
			if (Math.abs(lx) > b.half.x || Math.abs(lz) > b.half.z) continue;
			// Under a slanted roof (#793), the slant where it stands.
			const top = b.center.y + localTop(b, lx, lz);
			if (p.y < top) continue;
			best = Math.min(best, p.y - top);
			continue;
		}
		const reach = (axis: Vec3) => {
			const v = rotateVector(b.orientation, axis);
			return { x: Math.abs(v.x), y: Math.abs(v.y), z: Math.abs(v.z) };
		};
		const ax = reach({ x: b.half.x, y: 0, z: 0 });
		const ay = reach({ x: 0, y: b.half.y, z: 0 });
		const az = reach({ x: 0, y: 0, z: b.half.z });
		const rx = ax.x + ay.x + az.x;
		const ry = ax.y + ay.y + az.y;
		const rz = ax.z + ay.z + az.z;
		if (Math.abs(p.x - b.center.x) > rx || Math.abs(p.z - b.center.z) > rz) continue;
		const top = b.center.y + ry;
		if (p.y < top) continue;
		best = Math.min(best, p.y - top);
	}
	return best;
}

export interface GearState {
	/** Where the gear is headed. */
	readonly down: boolean;
	/** 0 stowed, 1 fully down. */
	readonly extension: number;
}

function wantDown(was: boolean, speed: number, height: number, t: GearTuning): boolean {
	if (height <= t.groundHeight) return true;
	if (speed <= t.deploySpeed && height <= t.deployHeight) return true;
	if (speed >= t.retractSpeed || height >= t.retractHeight) return false;
	return was;
}

/** Already where it should be: down on the deck, up in free flight. */
export function createGear(speed: number, height: number, t: GearTuning): GearState {
	const down = wantDown(false, speed, height, t);
	return { down, extension: down ? 1 : 0 };
}

export function stepGear(
	state: GearState,
	speed: number,
	height: number,
	dtMs: number,
	t: GearTuning
): GearState {
	const down = wantDown(state.down, speed, height, t);
	const travel = dtMs / 1000 / t.cycleSeconds;
	const extension = clamp(state.extension + (down ? travel : -travel), 0, 1);
	return { down, extension };
}

/** The pivot nodes the pipeline keeps in the slice; names shared with tools/assets/config.ts. */
export const GEAR_PARTS = [
	'Gear.Nose',
	'Gear.Main',
	'GearDoor.NoseFront',
	'GearDoor.NoseL',
	'GearDoor.NoseR',
	'GearDoor.MainL',
	'GearDoor.MainR'
] as const;
export type GearPart = (typeof GEAR_PARTS)[number];

const X: Vec3 = { x: 1, y: 0, z: 0 };
const Z: Vec3 = { x: 0, y: 0, z: 1 };
const QUARTER = Math.PI / 2;
/**
 * How far a leg folds toward its bay: 48 degrees, not a full quarter turn.
 * The legs are longer than their bays, so folded further they break through
 * the belly and the top of the leg pods (rendered close up, #239 review). Below
 * this they are hidden behind shut doors (`legsShown`), so the fold reads as
 * going into the bay without ever being seen inside the skin.
 */
const LEG_FOLD = (48 * Math.PI) / 180;

/**
 * Each part's turn away from the model as authored, in the glTF's own frame
 * (+y up, nose toward -z), right-handed. Legs: the turn when folded (LEG_FOLD). Doors: the
 * turn when open. Hinges were measured on the source rig: every door hinges on
 * its outboard (or forward) edge, and each bay lies to one side of its leg's
 * hinge, which picks the way the leg swings: the nose leg aft, the main legs
 * forward. Signs are checked by gear.test.ts against which way each part moves.
 */
const SWING: Record<GearPart, { axis: Vec3; angle: number }> = {
	'Gear.Nose': { axis: X, angle: -LEG_FOLD },
	'Gear.Main': { axis: X, angle: LEG_FOLD },
	'GearDoor.NoseFront': { axis: X, angle: QUARTER },
	'GearDoor.NoseL': { axis: Z, angle: QUARTER },
	'GearDoor.NoseR': { axis: Z, angle: -QUARTER },
	'GearDoor.MainL': { axis: Z, angle: -QUARTER },
	'GearDoor.MainR': { axis: Z, angle: QUARTER }
};

/** The share of the cycle the doors take; the legs take the rest, doors open throughout. */
const DOORS = 0.3;

function turn(axis: Vec3, angle: number): Quat {
	if (angle === 0) return { x: 0, y: 0, z: 0, w: 1 };
	const s = Math.sin(angle / 2);
	return { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(angle / 2) };
}

export interface GearPose {
	readonly turn: Record<GearPart, Quat>;
	/** False while the legs are stowed behind shut doors: nothing to draw. */
	readonly legsShown: boolean;
}

/**
 * The parts at `extension` (0 stowed, 1 down). Coming down, the doors open,
 * then the legs swing out; going up, the reverse.
 */
export function gearPose(extension: number): GearPose {
	const open = smoothstep(0, DOORS, extension);
	const stowed = 1 - smoothstep(DOORS, 1, extension);
	const pose = {} as Record<GearPart, Quat>;
	for (const part of GEAR_PARTS) {
		const { axis, angle } = SWING[part];
		const amount = part.startsWith('GearDoor.') ? open : stowed;
		pose[part] = turn(axis, angle * amount);
	}
	return { turn: pose, legsShown: extension > DOORS };
}
