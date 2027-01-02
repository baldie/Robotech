/**
 * The gun pod (#220): the VF-1's GU-11, fired in Guardian and in Battloid, the
 * same gun in both bodies. Canon.md has the pod: a three-barrelled 55 mm
 * gatling, 1,200 rounds a minute.
 *
 * Hold the trigger and it fires at the canon rate down the line the camera
 * looks along: from the eye through the reticle (#397). A round hits only
 * what that line passes through (#1032): the target's hit sphere
 * (`targetRadius`), or the world first. There is no aim help: the player
 * aims. `?aimhelp=on` (debug) brings back the old cones (`assist*`), which
 * found the target near the line. Each round flies at `roundSpeed` and lands
 * when it gets there: on a building or the street (an impact), on the
 * intruder (a hit for the damage model, core/combat/damage), or nowhere past
 * `range`. A building's broken pane is no wall (#2349, guide/glassRounds): a
 * round flies in through it, and out through a broken one across the room,
 * to whatever is beyond; a wall, a frame, a floor or intact glass still stops
 * it.
 *
 * Only in Guardian or Battloid, fully down on its legs, or in Fighter all the
 * way folded (#547, `gunReady`): never mid-transform. In Fighter the pod rides
 * under the fuselage (Canon.md) and fires straight down the nose (`fighterAim`),
 * never where the mouse points (#360): the pilot aims the whole aircraft, and
 * the rounds carry its speed. Like the walker's, they hit only what the nose's
 * line crosses (#1032).
 *
 * Engine-free, on the run's fixed steps. Every number in GUN past the rate is
 * a taste guess (pacing), in this one place.
 */
import { ray, rayDistance, type Occluders } from '../world/occlusion';
import { roundEnd, type Windows } from '../guide/glassRounds';
import type { FlightState } from '../flight/model';
import type { ModeState } from '../guardian/mode';
import { add, dot, length, rotateVector, sub, type Vec3 } from '../math';

export const GUN = {
	/** Canon (Canon.md, the GU-11): 1,200 rounds a minute, one every 50 ms. */
	roundsPerMinute: 1200,
	/** Metres: past this a round is spent, and nothing marks where. About four city blocks. */
	range: 900,
	/** Metres a second a round, and its tracer, flies: a street's length in a tenth of a second. */
	roundSpeed: 1500,
	/**
	 * The aim help (#1032): off. A round hits only what its line passes
	 * through. `?aimhelp=on` (debug, `withAimHelp`) turns on the cones below.
	 */
	aimHelp: false as boolean,
	/** With the aim help, the cone that finds the intruder: degrees either side of the line ahead... */
	assistYawDeg: 4,
	/** ...and up or down off it: the player cannot pitch, so it is wide. */
	assistPitchDeg: 40,
	/** The Queadluun-Rau's hit sphere, metres (it is about 17 m tall, Canon.md). */
	targetRadius: 7,
	/**
	 * With the aim help, in Fighter (#547), the cone round the nose that finds the intruder,
	 * degrees off it any way: the pilot points the whole aircraft, so it is
	 * the walker's side-to-side width, not its tall one. Taste guess (pacing).
	 */
	fighterAssistDeg: 4,
	/** The camera's jolt per round (core/collision/shake, metres of aim): the kick. */
	kick: 0.05
} as const;

/**
 * Where the pod's muzzle rides in Fighter (#547), metres in the craft's own
 * frame: right of the centreline, below the pivot, ahead of it. Canon.md puts
 * the pod under the central fuselage; this is where the hero rig's own clip
 * holds it at the Fighter end, measured headless. The line starts a little
 * ahead of the barrels as drawn, and stays there: it is the rules' (#4386).
 */
export const FIGHTER_MUZZLE = { right: 2.7, up: -0.4, ahead: 2.2 } as const;
/** Where the barrels end as drawn, on that same line (#4386): what the flash and the tracers leave. */
export const FIGHTER_BARRELS = { ...FIGHTER_MUZZLE, ahead: 0.37 } as const;

export type GunTuning = typeof GUN;

/** The gun with today's old aim help back on (#1032, `?aimhelp=on`, debug only). */
export function withAimHelp(t: GunTuning = GUN): GunTuning {
	return { ...t, aimHelp: true };
}

/** `?aimhelp=on` (#1032): the old cones back, a debug kill switch. Off by default. */
export function pickAimHelp(search: string): boolean {
	return new URLSearchParams(search).get('aimhelp')?.trim() === 'on';
}

/** A ray: where the gun's line starts (the camera's eye) and which way, a unit vector. */
export interface Aim {
	readonly origin: Vec3;
	readonly direction: Vec3;
	/** M/s the round inherits along its line from what fires it (#547: a fighter's speed). */
	readonly carry?: number;
	/**
	 * With the aim help (#1032, `GUN.aimHelp`), a round cone this many degrees
	 * about the line finds the intruder (#547, Fighter's), in place of the
	 * walker's wide one about a level line. Ignored without it.
	 */
	readonly assistDeg?: number;
	/**
	 * Where the round actually leaves the machine (the gun pod's muzzle, world
	 * space, #2108). When set, occlusion is checked from the muzzle as well as
	 * the camera's eye, so a walker behind a building corner cannot shoot
	 * through the wall even when its over-the-shoulder camera sees past it.
	 */
	readonly muzzle?: Vec3;
	/**
	 * The machine's pivot (craft position, kept outside walls by graze, #2108):
	 * used to clip an unclipped seat eye that sits inside a building box and to
	 * stop a barrel poked into a wall.
	 */
	readonly pivot?: Vec3;
	/**
	 * The walker seat's pull-in shoulder anchor (#4579), matching `ChaseView.shoulder`
	 * so `clipAim` pulls `origin` along the exact same `pivot -> shoulder -> origin`
	 * path that `clipBoom` pulls the drawn camera along (#4578).
	 */
	readonly shoulder?: Vec3;
}

/**
 * How a round was fired (#1486, #2722): the shooter's line and its target
 * then, not where the gun points or the foe stands when it lands.
 */
export interface FiredLine {
	/** Where it was fired from: the shooter's position then. */
	readonly from: Vec3;
	/** Which way, a unit vector. */
	readonly direction: Vec3;
	/** Where its target was (`GunWorld.target`), or null for none. */
	readonly target: Vec3 | null;
}

/** A round in flight. */
interface Round extends FiredLine {
	/** Ms left before it lands. */
	readonly leftMs: number;
	/** Whether it lands on the target. */
	readonly onTarget: boolean;
	/** The world's `tag` when it was fired (#971 S2): the id of the foe it was fired at (#1540), or -1. */
	readonly tag: number;
}

export interface GunState {
	/** Ms until the next round may fire; never below 0 while the trigger is up. */
	readonly waitMs: number;
	readonly rounds: readonly Round[];
	/** Rounds fired so far: the tracers' pool turns over on it. */
	readonly fired: number;
	/**
	 * Where the last round fired was going (#4077), kept once it has landed: another
	 * player's page points the drawn gun there. No rule reads it. Absent: none fired yet.
	 */
	readonly last?: Vec3;
}

/** A round fired this step, for the renderer: where it lands and when. */
export interface Shot {
	/** Where it lands, or where it is spent at `range`. */
	readonly to: Vec3;
	/** Ms it flies before it lands. */
	readonly travelMs: number;
	/** What it lands on: the target, the world (a building, the street), or nothing. */
	readonly lands: 'target' | 'world' | 'none';
	/**
	 * The intact pane it stopped on, when its windows said (#2349, `GunWorld.windows`):
	 * broken by it. Absent: something else, or the run had no windows to read.
	 */
	readonly pane?: string;
	/** A standing tree stopped it (#480, city/street): `to` is on the tree. Absent: none did. */
	readonly tree?: true;
}

export interface GunWorld {
	/** What stops a round (#971 S2: MASKS.playerRound): the city's boxes, the SDF-1's hull; null for nothing. */
	readonly occluders: Occluders | null;
	/** The one thing to hit (the intruder's centre), or null. */
	readonly target: Vec3 | null;
	/**
	 * Which foe `target` is (#971 S2): its stable id (#1540, body/foes `idOf`),
	 * never its slot, carried by each round fired at it, so a round lands on
	 * the foe it was fired at, not whichever is picked or in its old slot the
	 * step it lands. Absent or -1: no foe (space's intruder), and such a round
	 * lands only on a target there the step it lands.
	 */
	readonly tag?: number;
	/**
	 * The city's panes and the run's broken ones (#2349, core/run `Run.broken`):
	 * a round flies in and out through broken glass (guide/glassRounds
	 * `roundEnd`). Absent or null (space, `?foeglass=off`): every building is
	 * a solid box to it, as before.
	 */
	readonly windows?: Windows | null;
}

export interface GunStep {
	readonly gun: GunState;
	readonly shots: readonly Shot[];
	/** Rounds that landed on the target this step. */
	readonly hits: number;
	/** Each hit's `tag` (#971 S2): the id of the foe its round was fired at (#1540). */
	readonly tags: readonly number[];
	/** Each hit's line (#1486, #2722), beside `tags`: how its round was fired. */
	readonly lines: readonly FiredLine[];
}

export function createGun(): GunState {
	return { waitMs: 0, rounds: [], fired: 0 };
}

/**
 * The gun fires from Guardian or Battloid on its legs, and, with `fighter`
 * (#547; `?fightergun=off` for none), from Fighter all the way folded: never
 * mid-transform, either way.
 */
export function gunReady(mode: ModeState | null, fighter = false): boolean {
	if (!mode) return false;
	if (mode.form === 'fighter') return fighter && mode.progress <= 0;
	return mode.progress >= 1;
}

/** The pod's muzzle in Fighter (#547), world space: `FIGHTER_MUZZLE` on the craft, or `FIGHTER_BARRELS`. */
export function fighterMuzzle(
	pose: FlightState,
	at: typeof FIGHTER_MUZZLE | typeof FIGHTER_BARRELS = FIGHTER_MUZZLE
): Vec3 {
	const { right, up, ahead } = at;
	return add(pose.position, rotateVector(pose.orientation, { x: right, y: up, z: ahead }));
}

/**
 * The gun's line in Fighter (#547): from the pod's muzzle straight down the
 * nose, boresighted, pitch and roll and all. The round carries the craft's
 * speed, and hits what the nose's line crosses (#1032).
 */
export function fighterAim(pose: FlightState, t: GunTuning = GUN): Aim {
	return {
		origin: fighterMuzzle(pose),
		direction: rotateVector(pose.orientation, { x: 0, y: 0, z: 1 }),
		carry: Math.max(0, pose.speed),
		assistDeg: t.fighterAssistDeg
	};
}

/** Ms between rounds. */
export const roundInterval = (t: GunTuning = GUN) => 60000 / t.roundsPerMinute;

/**
 * Whether the line from `origin` along unit `direction` passes through the
 * hit sphere about `target` (#1032), ahead of it and within `range`.
 */
export function crosses(origin: Vec3, direction: Vec3, target: Vec3, t: GunTuning = GUN): boolean {
	const to = sub(target, origin);
	const distance = length(to);
	if (distance <= 1e-6) return true;
	if (distance > t.range + t.targetRadius) return false;
	const along = dot(to, direction);
	const miss = Math.sqrt(Math.max(0, distance * distance - along * along));
	return along > 0 && miss <= t.targetRadius;
}

/**
 * Keeps an aim's camera `origin` outside buildings (#2108): when a wall lies on
 * the line from `aim.pivot` to `aim.origin` (the unclipped chase seat inside or
 * behind a building box), pulls `origin` back onto `pivot`'s side of that wall
 * so `occlusion.ray` never skips the box via `holds(box, from)`. Idempotent.
 */
export function clipAim(aim: Aim, occluders: Occluders | null): Aim {
	if (!occluders || !aim.pivot) return aim;
	const shoulder = aim.shoulder ?? aim.pivot;
	let anchor = shoulder;
	if (aim.shoulder) {
		const sHit = ray(occluders, aim.pivot, shoulder, 'playerRound');
		if (sHit) {
			const sSpan = length(sub(shoulder, aim.pivot));
			if (sSpan > 1e-6) {
				const keep = Math.max(0, sHit.distance - Math.min(0.5, sHit.distance * 0.5)) / sSpan;
				anchor = {
					x: aim.pivot.x + (shoulder.x - aim.pivot.x) * keep,
					y: aim.pivot.y + (shoulder.y - aim.pivot.y) * keep,
					z: aim.pivot.z + (shoulder.z - aim.pivot.z) * keep
				};
			}
		}
	}
	const want: Vec3 =
		anchor === shoulder
			? aim.origin
			: {
					x: anchor.x + (aim.origin.x - shoulder.x),
					y: anchor.y + (aim.origin.y - shoulder.y),
					z: anchor.z + (aim.origin.z - shoulder.z)
				};
	const hit = ray(occluders, anchor, want, 'playerRound');
	if (!hit) return anchor === shoulder ? aim : { ...aim, origin: want };
	const span = length(sub(want, anchor));
	if (span <= 1e-6) return { ...aim, origin: anchor };
	const keep = Math.max(0, hit.distance - Math.min(0.5, hit.distance * 0.5)) / span;
	return {
		...aim,
		origin: {
			x: anchor.x + (want.x - anchor.x) * keep,
			y: anchor.y + (want.y - anchor.y) * keep,
			z: anchor.z + (want.z - anchor.z) * keep
		}
	};
}

/** Where `aim` would land a round now: the target, the world, or nothing in range. */
export function aimAt(rawAim: Aim, world: GunWorld, t: GunTuning = GUN): Shot {
	const aim = clipAim(rawAim, world.occluders);
	const { origin, direction } = aim;
	const speed = t.roundSpeed + (aim.carry ?? 0);
	const met = stopOn(world, origin, direction, t.range);
	const wall = met?.distance ?? null;
	let reach = wall ?? t.range;
	let lands: Shot['lands'] = wall === null ? 'none' : 'world';
	let to: Vec3 = {
		x: origin.x + direction.x * reach,
		y: origin.y + direction.y * reach,
		z: origin.z + direction.z * reach
	};
	const target = world.target;
	if (target) {
		const v = sub(target, origin);
		const distance = length(v);
		if (distance > 1e-6 && distance <= t.range + t.targetRadius) {
			const along = dot(v, direction);
			// Straight on: the line passes through the sphere and hits no wall before it (#2108).
			const direct = crosses(origin, direction, target, t) && (wall === null || wall >= along);
			// The old aim help (#1032), only with `?aimhelp=on`.
			const assisted =
				t.aimHelp &&
				(aim.assistDeg === undefined
					? inCone(direction, v, distance, t)
					: inRound(direction, v, distance, aim.assistDeg, t));
			if (direct || assisted) {
				const unit = { x: v.x / distance, y: v.y / distance, z: v.z / distance };
				// Check all the way to the target's centre so a wall within targetRadius
				// in front of a foe behind cover still blocks the shot (#2108).
				const blocked = stop(world, origin, unit, distance);
				if (blocked === null) {
					reach = Math.max(0, distance - t.targetRadius);
					to = {
						x: origin.x + unit.x * reach,
						y: origin.y + unit.y * reach,
						z: origin.z + unit.z * reach
					};
					lands = 'target';
				}
			}
		}
	}
	// Check from the machine's actual gun muzzle (#2108): a walker behind a building
	// corner cannot fire through the wall even when the chase camera sees past it.
	if (world.occluders && aim.muzzle) {
		if (aim.pivot) {
			const barrel = ray(world.occluders, aim.pivot, aim.muzzle, 'playerRound');
			if (barrel) return { to: barrel.point, travelMs: 0, lands: 'world' };
		}
		const muzzleEnd = lands === 'target' && target ? target : to;
		const muzzleHit = lineStop(world, aim.muzzle, muzzleEnd, lands === 'world' ? 0.05 : 0);
		if (muzzleHit) {
			return {
				to: muzzleHit.point,
				travelMs: (muzzleHit.distance / speed) * 1000,
				lands: 'world'
			};
		}
	}
	const travelMs = (reach / speed) * 1000;
	return lands === 'world' && met?.pane
		? { to, travelMs, lands, pane: met.pane }
		: { to, travelMs, lands };
}

/** The run's windows when any of them is broken (#2349): with none, a plain ray says the same, cheaper. */
const openWindows = (world: GunWorld): Windows | null =>
	world.windows && world.windows.broken.size > 0 ? world.windows : null;

/**
 * Where the gun's round down `direction` first meets the world (#971 S2:
 * MASKS.playerRound), or null; in through a broken pane and on (#2349).
 */
function stop(world: GunWorld, origin: Vec3, direction: Vec3, max: number): number | null {
	return stopOn(world, origin, direction, max)?.distance ?? null;
}

/** `stop`, and the intact pane it stopped on, when the windows say (#2349). */
function stopOn(
	world: GunWorld,
	origin: Vec3,
	direction: Vec3,
	max: number
): { readonly distance: number; readonly pane?: string } | null {
	if (!world.occluders) return null;
	const windows = openWindows(world);
	if (!windows) {
		const distance = rayDistance(world.occluders, origin, direction, max, 'playerRound');
		return distance === null ? null : { distance };
	}
	const to = {
		x: origin.x + direction.x * max,
		y: origin.y + direction.y * max,
		z: origin.z + direction.z * max
	};
	const end = roundEnd(world.occluders, origin, to, 'playerRound', windows);
	if (end.reached) return null;
	const distance = length(sub(end.point, origin));
	return end.hit ? { distance, pane: end.hit } : { distance };
}

/**
 * Where a round from `from` toward `to` first stops short of it (`short`
 * metres before it, so what stands at `to` does not hide itself), or null if
 * it gets there; through broken panes as `stop` (#2349).
 */
function lineStop(
	world: GunWorld,
	from: Vec3,
	to: Vec3,
	short: number
): { readonly point: Vec3; readonly distance: number } | null {
	if (!world.occluders) return null;
	const windows = openWindows(world);
	if (!windows) {
		const hit = ray(world.occluders, from, to, 'playerRound', short > 0 ? { short } : undefined);
		return hit ? { point: hit.point, distance: hit.distance } : null;
	}
	const span = sub(to, from);
	const total = length(span);
	if (total <= short) return null;
	const k = (total - short) / total;
	const end = roundEnd(
		world.occluders,
		from,
		{ x: from.x + span.x * k, y: from.y + span.y * k, z: from.z + span.z * k },
		'playerRound',
		windows
	);
	return end.reached ? null : { point: end.point, distance: length(sub(end.point, from)) };
}

/** Whether `to` (at `distance`) is within `deg` of `direction` any way round (#547). */
function inRound(direction: Vec3, to: Vec3, distance: number, deg: number, t: GunTuning): boolean {
	if (distance > t.range) return false;
	const cos = dot(direction, to) / distance;
	// The sphere's own width widens the cone at short range.
	const slack = Math.atan(t.targetRadius / distance);
	return Math.acos(Math.max(-1, Math.min(1, cos))) <= (deg * Math.PI) / 180 + slack;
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
	const tags: number[] = [];
	const lines: FiredLine[] = [];
	const flying: Round[] = [];
	for (const round of gun.rounds) {
		const leftMs = round.leftMs - dtMs;
		if (leftMs > 0) flying.push({ ...round, leftMs });
		// A round fired at a foe (#1540) lands for it: whether that foe is still
		// up is the run's to say, by its id. An untagged one needs a target now.
		else if (round.onTarget && (round.tag >= 0 || world.target)) {
			hits++;
			tags.push(round.tag);
			lines.push({ from: round.from, direction: round.direction, target: round.target });
		}
	}
	const tag = world.tag ?? -1;
	const firing = trigger && ready && aim !== null;
	let waitMs = gun.waitMs;
	const shots: Shot[] = [];
	let { fired, last } = gun;
	const interval = roundInterval(t);
	// A hair of slack, so 50 ms of 60 Hz steps is three steps, not four.
	while (firing && waitMs <= 1e-6) {
		const shot = aimAt(aim, world, t);
		const line: FiredLine = {
			from: aim.origin,
			direction: aim.direction,
			target: world.target
		};
		shots.push(shot);
		last = shot.to;
		fired++;
		waitMs += interval;
		// A round that lands inside this step (point blank) lands now.
		if (shot.travelMs <= 0) {
			if (shot.lands === 'target') {
				hits++;
				tags.push(tag);
				lines.push(line);
			}
		} else
			flying.push({
				leftMs: shot.travelMs,
				onTarget: shot.lands === 'target',
				tag,
				...line
			});
	}
	waitMs -= dtMs;
	// Let go, it is ready again as soon as the rate allows, and no sooner.
	if (!firing) waitMs = Math.max(0, waitMs);
	const after: GunState = { waitMs, rounds: flying, fired, ...(last && { last }) };
	return { gun: after, shots, hits, tags, lines };
}
