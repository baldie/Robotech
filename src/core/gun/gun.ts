/**
 * The gun pod (#220): the VF-1's GU-11, fired in Guardian and in Battloid, the
 * same gun in both bodies. Canon.md has the pod: a three-barrelled 55 mm
 * gatling, 1,200 rounds a minute.
 *
 * Hold the trigger and it fires at the canon rate down the line the camera
 * looks along: from the eye, level, straight down the street ahead. The
 * player turns to aim and never pitches, so a target above or below that line
 * is found by a narrow cone round it (`assist*`): the gun finds the intruder
 * when the player has it ahead. Each round flies at `roundSpeed` and lands
 * when it gets there: on a building or the street (an impact), on the
 * intruder (a hit for the damage model, core/combat/damage), or nowhere past
 * `range`.
 *
 * Only in Guardian or Battloid, fully down on its legs (`gunReady`): never in
 * Fighter, never mid-transform.
 *
 * Engine-free, on the run's fixed steps. Every number in GUN past the rate is
 * a taste guess (pacing), in this one place.
 */
import { raycast, type Box } from '../collision/proxy';
import type { ModeState } from '../guardian/mode';
import { dot, length, sub, type Vec3 } from '../math';

export const GUN = {
	/** Canon (Canon.md, the GU-11): 1,200 rounds a minute, one every 50 ms. */
	roundsPerMinute: 1200,
	/** Metres: past this a round is spent, and nothing marks where. About four city blocks. */
	range: 900,
	/** Metres a second a round, and its tracer, flies: a street's length in a tenth of a second. */
	roundSpeed: 1500,
	/** The cone that finds the intruder: degrees either side of the line ahead... */
	assistYawDeg: 4,
	/** ...and up or down off it: the player cannot pitch, so it is wide. */
	assistPitchDeg: 40,
	/** The Queadluun-Rau's hit sphere, metres (it is about 17 m tall, Canon.md). */
	targetRadius: 7,
	/** The camera's jolt per round (core/collision/shake, metres of aim): the kick. */
	kick: 0.05
} as const;

export type GunTuning = typeof GUN;

/** A ray: where the gun's line starts (the camera's eye) and which way, a unit vector. */
export interface Aim {
	readonly origin: Vec3;
	readonly direction: Vec3;
}

/** A round in flight. */
interface Round {
	/** Ms left before it lands. */
	readonly leftMs: number;
	/** Whether it lands on the target. */
	readonly onTarget: boolean;
}

export interface GunState {
	/** Ms until the next round may fire; never below 0 while the trigger is up. */
	readonly waitMs: number;
	readonly rounds: readonly Round[];
	/** Rounds fired so far: the tracers' pool turns over on it. */
	readonly fired: number;
}

/** A round fired this step, for the renderer: where it lands and when. */
export interface Shot {
	/** Where it lands, or where it is spent at `range`. */
	readonly to: Vec3;
	/** Ms it flies before it lands. */
	readonly travelMs: number;
	/** What it lands on: the target, the world (a building, the street), or nothing. */
	readonly lands: 'target' | 'world' | 'none';
}

export interface GunWorld {
	/** What stops a round: the city's boxes. */
	readonly boxes: readonly Box[];
	/** The one thing to hit (the intruder's centre), or null. */
	readonly target: Vec3 | null;
}

export interface GunStep {
	readonly gun: GunState;
	readonly shots: readonly Shot[];
	/** Rounds that landed on the target this step. */
	readonly hits: number;
}

export function createGun(): GunState {
	return { waitMs: 0, rounds: [], fired: 0 };
}

/** The gun fires only from Guardian or Battloid, on its legs: never Fighter, never mid-transform. */
export function gunReady(mode: ModeState | null): boolean {
	return !!mode && mode.form !== 'fighter' && mode.progress >= 1;
}

/** Ms between rounds. */
export const roundInterval = (t: GunTuning = GUN) => 60000 / t.roundsPerMinute;

/** Where `aim` would land a round now: the target, the world, or nothing in range. */
export function aimAt(aim: Aim, world: GunWorld, t: GunTuning = GUN): Shot {
	const { origin, direction } = aim;
	const wall = raycast(world.boxes, origin, direction, t.range);
	const target = world.target;
	if (target) {
		const to = sub(target, origin);
		const distance = length(to);
		if (distance > 1e-6 && distance <= t.range + t.targetRadius) {
			const along = dot(to, direction);
			// Straight on: the line passes through the sphere.
			const miss = Math.sqrt(Math.max(0, distance * distance - along * along));
			const direct = along > 0 && miss <= t.targetRadius;
			if (direct || inCone(direction, to, distance, t)) {
				const unit = { x: to.x / distance, y: to.y / distance, z: to.z / distance };
				const reach = Math.max(0, distance - t.targetRadius);
				// Unless a building stands in the way.
				const blocked = raycast(world.boxes, origin, unit, reach);
				if (blocked === null) {
					const at = {
						x: origin.x + unit.x * reach,
						y: origin.y + unit.y * reach,
						z: origin.z + unit.z * reach
					};
					return { to: at, travelMs: (reach / t.roundSpeed) * 1000, lands: 'target' };
				}
			}
		}
	}
	const reach = wall ?? t.range;
	return {
		to: {
			x: origin.x + direction.x * reach,
			y: origin.y + direction.y * reach,
			z: origin.z + direction.z * reach
		},
		travelMs: (reach / t.roundSpeed) * 1000,
		lands: wall === null ? 'none' : 'world'
	};
}

/** Whether `to` (at `distance`) is inside the cone round the level line `direction`. */
function inCone(direction: Vec3, to: Vec3, distance: number, t: GunTuning): boolean {
	if (distance > t.range) return false;
	// Bearing, on the ground plane.
	const flat = Math.hypot(to.x, to.z);
	const ahead = Math.hypot(direction.x, direction.z);
	if (flat < 1e-6 || ahead < 1e-6) return false;
	const cosYaw = (to.x * direction.x + to.z * direction.z) / (flat * ahead);
	// The sphere's own width widens the cone at short range.
	const slack = Math.atan(t.targetRadius / flat);
	const yaw = Math.acos(Math.min(1, cosYaw));
	if (yaw > (t.assistYawDeg * Math.PI) / 180 + slack) return false;
	const pitch = Math.abs(Math.atan2(to.y, flat) - Math.atan2(direction.y, ahead));
	return pitch <= (t.assistPitchDeg * Math.PI) / 180 + slack;
}

/**
 * One fixed step: the rounds in flight land, and with the trigger held and
 * the gun ready, new rounds fire at the canon rate, the first at once.
 */
export function stepGun(
	gun: GunState,
	trigger: boolean,
	ready: boolean,
	aim: Aim | null,
	world: GunWorld,
	dtMs: number,
	t: GunTuning = GUN
): GunStep {
	let hits = 0;
	const flying: Round[] = [];
	for (const round of gun.rounds) {
		const leftMs = round.leftMs - dtMs;
		if (leftMs > 0) flying.push({ ...round, leftMs });
		else if (round.onTarget && world.target) hits++;
	}
	const firing = trigger && ready && aim !== null;
	let waitMs = gun.waitMs;
	const shots: Shot[] = [];
	let fired = gun.fired;
	const interval = roundInterval(t);
	// A hair of slack, so 50 ms of 60 Hz steps is three steps, not four.
	while (firing && waitMs <= 1e-6) {
		const shot = aimAt(aim, world, t);
		shots.push(shot);
		fired++;
		waitMs += interval;
		// A round that lands inside this step (point blank) lands now.
		if (shot.travelMs <= 0) {
			if (shot.lands === 'target') hits++;
		} else flying.push({ leftMs: shot.travelMs, onTarget: shot.lands === 'target' });
	}
	waitMs -= dtMs;
	// Let go, it is ready again as soon as the rate allows, and no sooner.
	if (!firing) waitMs = Math.max(0, waitMs);
	return { gun: { waitMs, rounds: flying, fired }, shots, hits };
}
