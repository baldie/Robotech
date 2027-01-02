/**
 * The Cyclone in armour (#2915; the design is #2734 and #2746): one press of
 * Transform and it folds round its rider into a small Battloid, on its own
 * feet, with a gun and forearm missiles. It is how you fight the Invid, and it
 * drinks Protoculture the whole time. Another press and it is a motorcycle again.
 *
 * It is a state of the ridden Cyclone (`Drive.armour`), not a thing of its
 * own, so its tank, its rider, losing it and what the Invid feel of it are the
 * bike's. Here is what armour is: the change, the legs, the guns and the blows it
 * takes. ./armourStep has its part of `stepRun`.
 *
 * Engine-free, on the run's fixed steps, loaded with the driving. Every number
 * is Scout's pick or the builder's guess (taste:pacing), to change by playing it.
 */
import type { FlightState } from '../flight/model';
import { add, approach, clamp, scale, sub, type Quat, type Vec3 } from '../math';
import { createMissiles, MISSILE, type MissileState, type MissileTuning } from '../missile/missile';
import {
	BLASTER,
	createBlaster,
	squareUp,
	type Blaster,
	type BlasterTuning
} from '../onfoot/blaster';
import {
	lookFrom,
	PILOT,
	turnBetween,
	type FootIntent,
	type Pilot,
	type PilotTuning
} from '../onfoot/pilot';
import type { Slash } from './armBlade';
import { BOOT_DROP } from './bootDrop';
import type { Drive } from './drive';
import type { SkidTuning } from './skid';

/** `T` with its numbers and switches free to change: another weapon's table. */
export type Loose<T> = {
	readonly [K in keyof T]: T[K] extends number
		? number
		: T[K] extends boolean
			? boolean
			: T[K] extends readonly number[]
				? readonly number[]
				: Loose<T[K]>;
};

export const ARMOUR = {
	/** Ms from motorcycle to armour, and back: David's (#3298), twice as fast as it first was. */
	changeMs: 750,
	/** It starts to stand up once it rolls no faster than this (m/s): it brakes down to it first. */
	standUnder: 8,
	/** What it burns, against riding: the tank goes this many times as fast. */
	burn: 2.5,
	/** And how much further off the Invid feel it (../earth/feel): never louder than now. */
	felt: 1.4,
	/** From this far into the change (0..1) it takes the blows for its rider. */
	guards: 0.5,
	/** Ms after a blow when nothing more lands, and how hard (m/s) it is knocked back. */
	grace: 700,
	knock: 6,
	/**
	 * Its legs: the pilot's own walk (../onfoot/pilot) at its size. As tall as its
	 * model stands (2.0 m; Canon.md has 2.5, and David has settled neither).
	 */
	legs: {
		...PILOT,
		height: 2,
		headroom: 1.9,
		radius: 0.45,
		// Twice a pilot's (#3303, David: "a lot faster"). A chasing Scout (7, #3417) is left well behind.
		jog: 10,
		sprint: 16,
		// It is heavy: a third of a second to its speed, and a few metres to stop from it.
		accelerate: 6.5,
		friction: 4.5,
		turnRate: 9,
		// Its jump (#3299, #3596): an immediate hop from its feet, then up to `jump.burnMs` of thrust while jump stays held.
		jumpSpeed: 8.5,
		gravity: 30,
		// Enough to come down on the roof it jumped beside; no friction, so a run carries on.
		airAccelerate: 1.5,
		// Loose air speed cap (#4573): 1.5x sprint, so hopping well gains a little without passing the bike; higher speed from a skid is kept.
		airCap: 24,
		// No edge stops it: it walks off a roof as it jumped onto it.
		ledge: Infinity,
		landFull: 28,
		strideLength: 2.4,
		sprintStrideLength: 3.3,
		walkStrideLength: 0.8
	} as PilotTuning,
	/**
	 * The thrusters on its back (#3299, #3596, David: "jump with thrusters from their
	 * back ... up to three stories high"): they burn for as long as jump stays held, up
	 * to `burnMs`, at `thrust` m/s² up against `legs.gravity`. A quick tap is a short hop
	 * (~1.2–2 m); releasing early cuts the burn at once; a full hold reaches ~13.8 m, over
	 * a three-storey roof's parapet (13.2) and short of a fourth storey (16). A jump, never
	 * a hover: one burn, from its feet only, and holding past `burnMs` adds nothing.
	 *
	 * Down from as fast as `hard` (m/s, matching `BOOT_DROP.hard`, #4573), its knees take
	 * it for `bentMs`, and it walks but does not jump till they have. Smaller hops land ready
	 * immediately; a pack of Scouts still catches somebody hopping in place.
	 */
	jump: { burnMs: 530, thrust: 51.5, hard: BOOT_DROP.hard, bentMs: 500 },
	/**
	 * Its sprint is a glide just over the ground on its back's jets (#3393), no steps
	 * taken. It is up once it goes faster than `from` (m/s); the stick let go, it glides
	 * on until it is down to `down`, and sets its feet down. How far up it is drawn is
	 * the view's (render/city/cycloneStance): here it is on the ground, so it follows
	 * every slope and kerb, meets the same walls, jumps the same and never climbs.
	 */
	hover: { from: 1, down: 2.5 },
	/** The gun on its left forearm (#3428; the right has a blade), held down for steady fire. It heats, and locks when it is run out. */
	gun: {
		...BLASTER,
		gun: { base: 7, roundsPerTick: 8, refillDelayMs: 500, refillPerSecond: 3, locks: true },
		gapMs: 100,
		/** A Scout has 6 (../combat/damage): about a second of it (#3417). */
		damage: 0.62,
		range: 120,
		speed: 260,
		ping: 0,
		outMs: 900,
		muzzle: { right: -0.42, down: 0.45, ahead: 0.75 }
	} as Loose<BlasterTuning>,
	/** Its missiles: the GR-97's, two from each engine housing outside its shoulder wheels (#3428, Scout's pick, not seen by David). They share themselves out over the Invid ahead (#3417). */
	missiles: {
		...MISSILE,
		salvo: 4,
		rippleMs: 90,
		// Its panels open first (#4088): the first is away six steps, a tenth of a second, after the press.
		openMs: 116,
		reloadMs: 5000,
		lockRange: 110,
		// It has picked its target by then (`cone`), so these never turn one down.
		lockConeDeg: 60,
		holdConeDeg: 90,
		// At once: whatever is under the reticle as it is pressed.
		lockMs: 1,
		launchSpeed: 22,
		dropMs: 90,
		fan: 0.6,
		topSpeed: 75,
		accel: 160,
		turnDeg: 420,
		// Wide over the road and out to both sides, and hardly under the line: that is the road (#4532).
		weave: 0.7,
		weaveTurns: [0.8, 1.2],
		dip: 0.06,
		weaveNear: 32,
		looseMs: 700,
		dodges: 12,
		// Longer than the change (#3298): they may outlast the armour, and their rider's stay (`Run.aloft`).
		lifeMs: 1750,
		fuse: 1.7,
		meets: 1.8,
		hardpoints: [
			// Out of the panels on its two housings (render/city/armourPanels), up and back of its shoulders (#4088).
			{ x: -0.5, y: 0.5, z: -0.3 },
			{ x: 0.5, y: 0.5, z: -0.3 },
			{ x: -0.5, y: 0.4, z: -0.22 },
			{ x: 0.5, y: 0.4, z: -0.22 }
		]
	} as Loose<MissileTuning>,
	/** How far off the middle of the view one may be to be gone for (degrees), and how far up they leave when they go for one (radians): over the road, not into it. With nothing to go for, `level`: what they drop off the rail, made up. */
	cone: 14,
	loft: 0.12,
	level: 0.04,
	/** One in there, the rest of the salvo goes for any within this of the middle too (degrees, #3417). */
	share: 32,
	/**
	 * What one takes off the Scout it hits: all of it (#3417, David: "A missile salvo
	 * should be able to take out of bunch of them at once"). Its blast does as much to
	 * any other within `full` m of there, middle to middle, falling to none at `reach`:
	 * they come no closer to each other than 3.6. Walls stop it.
	 */
	missileDamage: 6,
	blast: { full: 4.2, reach: 6.5 },
	/** Where they leave from, over its feet (m). */
	shoulder: 1.45
} as const;

/** `?armourhop=off` (standard on Earth, #4573): `sim`. Off, brings back the old 10 m/s knee bend and uncapped air strafe-jumping. */
export function pickArmourHop(search: string): boolean {
	return new URLSearchParams(search).get('armourhop')?.trim().toLowerCase() !== 'off';
}

export type ArmourTuning = typeof ARMOUR;

/** Legacy Cyclone armour jump rules before #4573 (`?armourhop=off`): 10 m/s knee bend and uncapped air strafe-jumping. */
export function oldArmourJump(t: ArmourTuning = ARMOUR): ArmourTuning {
	const legs: PilotTuning = { ...t.legs };
	delete legs.airCap;
	return { ...t, legs, jump: { ...t.jump, hard: 10 } };
}

/** Seconds for the armour's jump camera to ease out in the air and back in on the ground (#3299, #4578). */
export const ARMOUR_ALOFT_LAG = { up: 0.3, down: 0.2 } as const;

/** Slots for the missiles in the air: two full upgraded salvos (8 x 2, #3439; fits inside MISSILE_SLOTS = 24). */
export const ARMOUR_SLOTS = 16;

/** What the armour of the ridden Cyclone is doing. Absent until first asked for. */
export interface Armour {
	/** 0 a motorcycle .. 1 on its feet. */
	readonly k: number;
	/** Where it is going: on its feet, or back. */
	readonly up: boolean;
	/** Ms until another blow can land. */
	readonly graceMs: number;
	/** Which way over the ground the last blow threw it (#4087): away from what dealt it, 1 long. Absent: none has, or from nowhere. */
	readonly struck?: { readonly x: number; readonly z: number };
	/** Ms its back thrusters have left to burn, in a jump (#3299). Absent: they are out. */
	readonly burnMs?: number;
	/** 0..1: how far back the shoulder camera has eased for a jump (#3299, #4578). Absent when 0. */
	readonly aloft?: number;
	/** Ms its knees are still bent from a hard landing (#3299), and whether a jump was pressed meanwhile: it goes as they are done. `drop`: it was a boot drop that hit somebody (#4087). Absent: they are not. */
	readonly bent?: { readonly ms: number; readonly jump?: true; readonly drop?: true };
	/** Coming down boots first on an Invid (#4087, ./bootDrop `dropsOnto`). Absent: it is not. */
	readonly drops?: true;
	/** It set off to stand up at speed, and has yet to skid to a stop (#3372, ./skid); `jump`: one was pressed meanwhile, and goes as it is slow enough. Absent: it is not skidding. */
	readonly skid?: { readonly jump?: true };
	/** It glides over the ground at a sprint (#3393). Absent: it does not. */
	readonly hover?: true;
	/** Its arm blade swinging, or not ready to again (#3817, ./armBlade). Absent: it is ready. */
	readonly slash?: Slash;
	/** The gun's heat, and its rounds fired. */
	readonly gun: Blaster;
	readonly missiles: MissileState;
}

/** Any of it is armour: neither a bike nor to be got off. */
export const inArmour = (d: Pick<Drive, 'armour'> | null | undefined): boolean =>
	!!d?.armour && (d.armour.k > 0 || d.armour.up);

/** How far off the Invid feel its engine, against riding: `ARMOUR.felt` from the first of the change to the last. */
export const feltAs = (d: Pick<Drive, 'armour'>, t: ArmourTuning | undefined): number =>
	t && inArmour(d) ? t.felt : 1;

/** On its feet, all the way: it walks and fires. */
export const standsArmoured = (d: Pick<Drive, 'armour'> | null | undefined): boolean =>
	!!d?.armour && d.armour.up && d.armour.k >= 1;

/** The ridden Cyclone's armour with nothing fired yet, still a motorcycle. */
export function createArmour(t: ArmourTuning = ARMOUR): Armour {
	return {
		k: 0,
		up: false,
		graceMs: 0,
		gun: createBlaster(t.gun as BlasterTuning),
		missiles: createMissiles(ARMOUR_SLOTS)
	};
}

/** The armour of a Cyclone got back on with `reloadMs` to go before its missiles are loaded (#3275). */
export function stillLoading(reloadMs: number, t: ArmourTuning = ARMOUR): Armour {
	const armour = createArmour(t);
	return { ...armour, missiles: { ...armour.missiles, reloadMs } };
}

/**
 * The change one step on. `press`: Transform was pressed. It goes the other way
 * at once, from wherever it had got to; run dry it only ever goes back. It does
 * not start to stand up until it has braked (`speed`, m/s). `moves`: its parts
 * set off this step, with this many ms to go.
 */
export function stepChange(
	a: Armour | undefined,
	press: boolean,
	dry: boolean,
	speed: number,
	dtMs: number,
	t: ArmourTuning = ARMOUR
): {
	readonly armour: Armour | undefined;
	readonly change?: 'up' | 'down';
	readonly moves?: number;
	readonly way?: 'up' | 'down';
} {
	const up = !dry && (press ? !a?.up : !!a?.up);
	if (!a && !up) return { armour: undefined };
	const was = a ?? createArmour(t);
	const waits = up && was.k === 0 && speed > t.standUnder;
	const by = dtMs / t.changeMs;
	const k = waits ? 0 : clamp(was.k + (up ? by : -by), 0, 1);
	const graceMs = Math.max(0, was.graceMs - dtMs);
	const setsOff = k !== was.k && (up !== was.up || was.k === 0);
	const same = up === was.up && k === was.k && graceMs === was.graceMs;
	return {
		armour: same && a ? a : { ...was, up, k, graceMs },
		...(up === was.up ? {} : { change: up ? 'up' : 'down' }),
		...(setsOff ? { moves: (up ? 1 - was.k : was.k) * t.changeMs, way: up ? 'up' : 'down' } : {})
	};
}

/**
 * Whether its wheels are its own and not its rider's: standing up, stood, or
 * folding and still more armour than bike. Under `?foldgas=off`, the Accelerate
 * button held through it is spent (#3294, #4577, ./drive `foldHands`).
 */
export const holdsWheels = (a: Armour | undefined): boolean => !!a && (a.up || a.k >= 0.5);

/** On its way from armour back to a motorcycle. */
export const foldingAway = (a: Armour | undefined): boolean => !!a && !a.up && a.k > 0;

/** It is its full length with this much of the fold to go (0..1): two steps or so, so the last push out of a wall is still the fold's. */
const FULL_LENGTH = 0.05;

/**
 * How far (m) it reaches from its middle to either end, as what it meets is pushed
 * out of it (#4450): from the armour's own half-width stood up to the bike's half
 * length `hd` on its wheels, growing as it folds. So a wall it stood against lets it
 * out a little at a time, and its ends never start on a thin wall's far side.
 */
export const reachesOut = (
	a: Armour | undefined,
	hd: number,
	t: ArmourTuning | undefined
): number =>
	a && t
		? hd + (Math.min(t.legs.radius, hd) - hd) * clamp((a.k - FULL_LENGTH) / (1 - FULL_LENGTH), 0, 1)
		: hd;

/** How fast its nose comes round, folding, to the way it runs (radians a second): there before it is more bike than not (#3827). */
const FOLD_TURN = 9;
/** Run back from where it looks by more than this (radians), it rolls on backward: its rider's look never swings right round. */
const BACKWARD = 2;

/** Folding, it runs too slowly for its nose to come round to the way it goes, or along a wall it meets (#4450). */
export const foldsAtRest = (v: { readonly vx: number; readonly vz: number }): boolean =>
	Math.hypot(v.vx, v.vz) < 1;

/** How far its nose turns this step, folding, where both its ends meet something (#4450): toward lying along it, pushed out along (nx, nz). */
export function wedgedTurn(heading: number, nx: number, nz: number, dt: number): number {
	const along = Math.atan2(-nz, nx);
	const off = turnBetween(heading, along);
	const by = Math.abs(off) > Math.PI / 2 ? turnBetween(heading, along + Math.PI) : off;
	return clamp(by, -FOLD_TURN * dt, FOLD_TURN * dt);
}

/** How far its nose turns this step, folding, to lie along the way it goes (#3827): legs run any way, wheels only along it. */
export function foldTurn(d: Pick<Drive, 'vx' | 'vz' | 'heading'>, dt: number): number {
	if (foldsAtRest(d)) return 0;
	const way = Math.atan2(d.vx, d.vz);
	const off = turnBetween(d.heading, way);
	const by = Math.abs(off) > BACKWARD ? turnBetween(d.heading, way + Math.PI) : off;
	return clamp(by, -FOLD_TURN * dt, FOLD_TURN * dt);
}

/**
 * What the wheels are told while it changes: standing up, it brakes to a stop;
 * folding, nothing, and it runs on (#3827, ./drive), till the throttle is its
 * rider's again once it is more bike than not, so running for it starts early.
 */
export function changingIntent(
	a: Armour,
	intent: FootIntent,
	forwardSpeed: number,
	skid?: SkidTuning
): FootIntent {
	if (!holdsWheels(a)) return intent;
	if (!a.up) return { ...intent, forward: 0, right: 0, sprint: false, gas: false };
	// Skidding into it (#3372), it coasts.
	if (a.skid && skid)
		return { ...intent, forward: 0, right: intent.right * skid.bars, sprint: false, gas: false };
	const forward = Math.abs(forwardSpeed) < 0.5 ? 0 : -Math.sign(forwardSpeed);
	// Rolling back, the engine is its brake: by whichever is the throttle (./drive `pedals`).
	return { ...intent, forward, sprint: false, gas: forward > 0 };
}

/** The walk's stick: no crouch or suit's radar in armour. */
export const walkingIntent = ({
	forward,
	right,
	turn,
	tilt,
	sprint,
	jump
}: FootIntent): FootIntent => ({
	...{ forward, right, turn, tilt, sprint },
	...(jump ? { jump } : {})
});

/** Its legs this step: under its thrusters while they burn (#3299), or its weight alone. */
export const legsOf = (a: Armour, t: ArmourTuning = ARMOUR): PilotTuning =>
	a.burnMs ? { ...t.legs, gravity: t.legs.gravity - t.jump.thrust } : t.legs;

/** `a` with this many ms of its thrusters left to burn: 0, they are out. */
export function burning(a: Armour, ms: number): Armour {
	if (ms > 0) return { ...a, burnMs: ms };
	if (a.burnMs === undefined) return a;
	const out: { -readonly [K in keyof Armour]: Armour[K] } = { ...a };
	delete out.burnMs;
	return out;
}

/** `a` off its feet (#3387): its knees straighten as they would, and no jump waits for them. */
export function unbending(a: Armour, dtMs: number): Armour {
	if (!a.bent) return a;
	const { bent, ...rest } = a;
	return bent.ms > dtMs ? { ...rest, bent: { ms: bent.ms - dtMs } } : rest;
}

/** `a` coming down on somebody, or not (#4087). */
export function dropping(a: Armour, on: boolean): Armour {
	if (on === !!a.drops) return a;
	if (on) return { ...a, drops: true };
	const out: { -readonly [K in keyof Armour]: Armour[K] } = { ...a };
	delete out.drops;
	return out;
}

/** `a` with its skid over (#3372). */
export function unskidded(a: Armour): Armour {
	if (!a.skid) return a;
	const out: { -readonly [K in keyof Armour]: Armour[K] } = { ...a };
	delete out.skid;
	return out;
}

/**
 * Whether it glides (#3393) at `pace` m/s: told to sprint and going, or its stick let go
 * and still gliding out (`was`) from one. A jog, or something in its way, sets it down.
 */
export function hovers(
	was: boolean,
	{ forward, right, sprint }: Pick<FootIntent, 'forward' | 'right' | 'sprint'>,
	pace: number,
	t: ArmourTuning = ARMOUR
): boolean {
	if (forward || right) return !!sprint && pace > t.hover.from;
	return was && pace > t.hover.down;
}

/** `a` with how far back its jump camera has eased (#4578): 0 clears it. */
export function alofting(a: Armour, aloft: number): Armour {
	if (aloft > 1e-3) return { ...a, aloft };
	if (a.aloft === undefined) return a;
	const out: { -readonly [K in keyof Armour]: Armour[K] } = { ...a };
	delete out.aloft;
	return out;
}

/** One step of the jump camera's ease (`0..1`, #3299, #4578). */
export function stepAloft(was: number | undefined, air: boolean, dtMs: number): number {
	const next = approach(
		was ?? 0,
		air ? 1 : 0,
		dtMs,
		air ? ARMOUR_ALOFT_LAG.up : ARMOUR_ALOFT_LAG.down
	);
	return next > 1e-3 ? next : 0;
}

/** `a` gliding, or with its feet down (#3393). */
export function hovering(a: Armour, on: boolean): Armour {
	if (on === !!a.hover) return a;
	if (on) return { ...a, hover: true };
	const out: { -readonly [K in keyof Armour]: Armour[K] } = { ...a };
	delete out.hover;
	return out;
}

/** The rider as its walk starts from: where it stands and how it is moving, looking where they look. Off the ground (#3267), so are its feet. */
export const walkerOf = (pilot: Pilot, d: Drive): Pilot => ({
	...pilot,
	position: { x: d.x, y: d.y, z: d.z },
	facing: d.heading,
	vx: d.vx,
	vz: d.vz,
	vy: d.vy,
	...(d.air ? { grounded: false } : {})
});

/**
 * The Cyclone where its walk took it, squared up to where its rider looks.
 * `air` (`DriveTuning.air`): off its feet it is in the air (#3267), so folding
 * there leaves its wheels nothing to grip till they are down.
 */
export function walkedTo(
	d: Drive,
	walked: Pilot,
	dtMs: number,
	air: boolean,
	t: ArmourTuning = ARMOUR
): { readonly drive: Drive; readonly pilot: Pilot } {
	const pilot = squareUp(walked, t.legs, dtMs);
	const { position, facing, vx, vz, vy } = pilot;
	const drive: { -readonly [K in keyof Drive]: Drive[K] } = {
		...d,
		...{ x: position.x, y: position.y, z: position.z },
		...{ heading: facing, vx, vz, vy, steer: 0, roll: 0, pitch: 0, gas: 0, boost: 0 }
	};
	delete drive.tilt;
	delete drive.wheelie;
	delete drive.slide;
	if (air && !pilot.grounded) drive.air = true;
	else delete drive.air;
	return { drive, pilot };
}

/**
 * The Cyclone after a blow meant for its rider, from `source`: a share of it
 * gone, knocked back. Null: it is not theirs to shrug off, for the armour is not
 * round them, or this is the one that finishes it.
 */
export function armourHit(
	d: Drive | null | undefined,
	source: Vec3 | null | undefined,
	t: ArmourTuning = ARMOUR
): Drive | null {
	const a = d?.armour;
	if (!d || !a || a.k < t.guards) return null;
	if (a.graceMs > 0) return d;
	if (d.health <= 1) return null;
	let vx = d.vx;
	let vz = d.vz;
	const { struck: _, ...whole } = a;
	void _;
	let struck: Armour['struck'];
	if (source) {
		const x = d.x - source.x;
		const z = d.z - source.z;
		const off = Math.hypot(x, z);
		const [nx, nz] = off > 1e-3 ? [x / off, z / off] : [-Math.sin(d.heading), -Math.cos(d.heading)];
		const along = vx * nx + vz * nz;
		const push = Math.max(0, along) + t.knock - along;
		vx += nx * push;
		vz += nz * push;
		struck = { x: nx, z: nz };
	}
	return {
		...d,
		health: d.health - 1,
		vx,
		vz,
		armour: { ...whole, graceMs: t.grace, ...(struck ? { struck } : {}) }
	};
}

/** The missiles' "craft": the forearms, pointed from its shoulders at `aim`. */
export function launcherAt(
	pilot: Pilot,
	aim: Vec3,
	t: ArmourTuning = ARMOUR,
	loft = 0
): FlightState {
	const { x, y, z } = pilot.position;
	const position = { x, y: y + t.shoulder, z };
	const way = sub(aim, position);
	const flat = Math.hypot(way.x, way.z);
	const near = Math.hypot(flat, way.y) < 1;
	const yaw = near ? pilot.yaw : Math.atan2(way.x, way.z);
	const pitch = near ? pilot.pitch : Math.atan2(way.y, flat);
	return { position, orientation: pointed(yaw, pitch + loft), speed: 0 };
}

/** Turned to `yaw` (0 is +z, toward +x), its nose up by `pitch`. */
function pointed(yaw: number, pitch: number): Quat {
	const [sy, cy] = [Math.sin(yaw / 2), Math.cos(yaw / 2)];
	const [sx, cx] = [Math.sin(-pitch / 2), Math.cos(pitch / 2)];
	return { x: cy * sx, y: sy * cx, z: -sy * sx, w: cy * cx };
}

/** Where its rider is looking, `far` metres off. */
export function lookAhead(pilot: Pilot, far: number, t: ArmourTuning = ARMOUR): Vec3 {
	const { head, dir } = lookFrom(pilot, t.legs);
	return add(head, scale(dir, far));
}

/** Whether anything of it still has to run: heat to lose, a reload, missiles in the air. */
export const armourBusy = ({ gun, missiles, up, k }: Armour): boolean =>
	up ||
	k > 0 ||
	gun.gun.level < gun.gun.max ||
	gun.waitMs > 0 ||
	!!gun.gunLocked ||
	missiles.reloadMs > 0 ||
	missiles.queued > 0 ||
	missiles.slots.some((m) => m.live);
