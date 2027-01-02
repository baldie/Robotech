/**
 * The Cyclone's armour (#2915) in `stepRun`: the change, its walk, its guns and
 * the blows it takes. The rules are ./armour's; the order is `stepRun`'s own.
 */
import { hallucinationDisarms } from '../earth/hallucination';
import { discGun } from '../earth/invidDiscs';
import { armourGunDamageOf, armourSalvoOf } from '../earth/trucks';
import {
	SCOUT,
	buried,
	scoutBodiesNear,
	scoutBody,
	scoutTargets,
	scoutUp,
	type Scout
} from '../earth/scout';
import { shotFrom } from '../guide/alert';
import { isTrampled } from '../city/breakables';
import type { CameraZoom } from '../camera/zoom';
import type { Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import { dot, length, scale, sub, type Vec3 } from '../math';
import {
	copyMissiles,
	noseOf,
	stepMissiles,
	type Burst,
	type MissileState,
	type MissileTuning
} from '../missile/missile';
import type { BlasterShot, BlasterTuning } from '../onfoot/blaster';
import { SHOULDER } from '../onfoot/camera';
import type { FootSurroundings } from '../onfoot/exit';
import {
	ahead,
	pushClear,
	rightOf,
	SUBSTEP_RADII,
	type FootIntent,
	type Pilot
} from '../onfoot/pilot';
import { canShootNow } from '../place/place';
import {
	applyHit,
	occludersOf,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import { floorBelow } from '../collision/floor';
import { reachOf } from '../collision/reach';
import { bodyTarget, exposure } from '../world/occlusion';
import { bladeTarget, stepSlash, type ArmBladeTuning, type BladeTarget } from './armBlade';
import {
	alofting,
	armourBusy,
	burning,
	changingIntent,
	dropping,
	hovering,
	hovers,
	inArmour,
	launcherAt,
	legsOf,
	lookAhead,
	standsArmoured,
	stepAloft,
	stepChange,
	unbending,
	unskidded,
	walkedTo,
	walkerOf,
	walkingIntent,
	type ArmourTuning
} from './armour';
import {
	carBox,
	carsWorld,
	forwardSpeed,
	intoBox,
	SCRAPE_SLIDE,
	smashOf,
	STILL,
	type CarSmash,
	type Drive,
	type DriveEvent,
	type DriveTuning,
	type StreetProp
} from './drive';
import { missileWay } from './armourWay';
import { enemyMissiles, intercepted } from '../missile/intercept';
import { bootDropTargets, crushableInFall, dropsOnto } from './bootDrop';
import { skidOver, skidStep } from './skid';
import { launched, launches } from './wheelie';

/** What it did this step (`RunStep.armour`). */
export interface ArmourEvent {
	/** It started to fold round its rider, or back into a motorcycle. */
	readonly change?: 'up' | 'down';
	/** Its parts began to move this step, that way: how long they have to go (ms). At speed it brakes first, so this comes after `change`. */
	readonly moves?: number;
	/** Which way the parts set off this step (`up` into armour, `down` back to the bike; #3447): set beside `moves`. */
	readonly way?: 'up' | 'down';
	/** A foot came down. */
	readonly footfall?: true;
	/** It jumped (#3299), or was thrown up off a wheelie (#3378): its back thrusters lit. */
	readonly jumped?: true;
	/** It came down from the air this step, this fast (m/s). */
	readonly landed?: number;
	/** It ran into something on its feet, this fast (m/s, onfoot/pilot `BUMP`; #3466). A skid's is `DriveEvent.bump`. */
	readonly bump?: number;
	/** It took a blow meant for its rider. */
	readonly hurt?: true;
	/** ...and the next one gets through to its rider (#3462). */
	readonly last?: true;
	/** Its arm blade cut an Invid this step (#3817), here. */
	readonly slash?: Vec3;
	/** The gun's round, and its heat's sound. */
	readonly shot?: BlasterShot;
	readonly cue?: 'overheat' | 'dry';
	/** Missiles that left it, whether a salvo began (its panels open, #4088) and whether its first one left, a press while they reload (#3470), and where each that burst did. */
	readonly launched?: number;
	readonly salvo?: true;
	readonly away?: true;
	readonly empty?: true;
	readonly bursts?: readonly Burst[];
}

/** Missiles flying on once their Cyclone's rider is off it (`Run.aloft`): whose they were, and they. */
export interface Aloft {
	/** The Cyclone's id. */
	readonly id: number;
	readonly missiles: MissileState;
}

const tuningOf = (rules: RunRules, d: Drive): ArmourTuning | undefined =>
	rules.drive?.tuning.classes[d.cls].armour;

const told = (step: RunStep, more: ArmourEvent): RunStep =>
	Object.keys(more).length ? { ...step, armour: { ...step.armour, ...more } } : step;

/** The stick let go, for legs that skid. */
const NO_STICK = { forward: 0, right: 0 } as const;

/** Further down than this (m) its rider, on foot, could not climb back up to it. */
const OUT_OF_REACH = 1.6;
/** ...looked for this far off, all round it (m). */
const ROUND = 2;

/**
 * Whether it is up where its rider could never get back to it (#3299): on a
 * roof, or on something else as high. They do not get off it there, and run dry it
 * keeps its feet till it is down. `world` is the street without it.
 */
export function perched(
	d: Pick<Drive, 'cls' | 'x' | 'y' | 'z'>,
	world: FootSurroundings,
	rules: RunRules
): boolean {
	const kit = rules.drive;
	if (!kit?.tuning.classes[d.cls].armour || d.y < OUT_OF_REACH) return false;
	const { kerb } = kit.tuning;
	const holds = (b: Box) =>
		Math.abs(d.x - b.center.x) < b.half.x && Math.abs(d.z - b.center.z) < b.half.z;
	// Over a building the fence keeps it out of: on its roof.
	if (kit.fence?.near(d.x, d.z, 0.1, d.y - 2, d.y + kerb).some(holds)) return true;
	if (drops(d, world, ROUND, OUT_OF_REACH, kerb).some((down) => down)) return true;
	// In the middle of a wide water tank (#3387), its sides are further off than that.
	const top = topUnder(d, world, kerb);
	return !!top && pastSides(top, d.y, 0, world, kerb).some((s) => s.drop > OUT_OF_REACH);
}

/** Whether the ground `off` m from it, each of eight ways, is more than `by` m under it. */
function drops(
	d: Pick<Drive, 'x' | 'y' | 'z'>,
	world: FootSurroundings,
	off: number,
	by: number,
	kerb: number
) {
	const near = world.near(d.x, d.z, off, d.y - 20, d.y + 2);
	return Array.from({ length: 8 }, (_, k) => {
		const a = (k * Math.PI) / 4;
		const [x, z] = [d.x + Math.sin(a) * off, d.z + Math.cos(a) * off];
		return floorBelow(near, x, d.y + kerb, z) < d.y - by;
	});
}

/** The top of a tree, a lamp post or a water tank reaches no further than this from its middle (m); any roof does. */
const PERCH = 3;
/** A trunk or a post reaches no further than this (m): narrower than the Cyclone is long. */
const POST = 0.5;
/** Just past its side (m). */
const PAST = 0.4;
/** The room past there it needs to come down in: that much further out, and that far to either side (m). */
const ROOM = 1.6;
const WIDE = 0.5;
/** It goes off one at this speed (m/s): slow enough to come down beside a tank on the roof it is on. */
const GOES_OFF = 3;

/** What it has come down on, where that is no wider than a perch: the box under its middle. */
function topUnder(
	d: Pick<Drive, 'x' | 'y' | 'z'>,
	world: FootSurroundings,
	kerb: number
): Box | null {
	let top: Box | null = null;
	let best = d.y - kerb;
	for (const b of world.near(d.x, d.z, 1, d.y - 1, d.y + 1)) {
		const y = floorBelow([b], d.x, d.y + kerb, d.z);
		if (y > best) [top, best] = [b, y];
	}
	if (!top || top.rubble) return null;
	const { x, z } = reachOf(top);
	return Math.max(x, z) <= PERCH ? top : null;
}

/** Just past `top`'s side each of eight ways, the first of them `first` and the rest ever further from it: how far down it is there from `y`. */
function pastSides(top: Box, y: number, first: number, world: FootSurroundings, kerb: number) {
	const { x: hx, z: hz } = reachOf(top);
	const { x: cx, z: cz } = top.center;
	const near = world.near(cx, cz, Math.hypot(hx, hz) + PAST, y - 20, y + 2);
	return Array.from({ length: 8 }, (_, k) => {
		const way = first + (Math.ceil(k / 2) * (k % 2 ? 1 : -1) * Math.PI) / 4;
		const [sin, cos] = [Math.sin(way), Math.cos(way)];
		const off = Math.min(hx / Math.abs(sin), hz / Math.abs(cos)) + PAST;
		const [x, z] = [cx + sin * off, cz + cos * off];
		return { x, z, sin, cos, drop: y - floorBelow(near, x, y + kerb, z) };
	});
}

/**
 * Which way it goes off what it has come down on, where it cannot stay (#3299): on
 * something that stands alone, higher than an Invid's claw goes, there is no room for
 * one up there with it, so it could stay for ever. Nor does it balance on a trunk or a
 * post of any height (#3387). Null: it can stay. It goes on out from the middle, so no
 * steering keeps it there; from the middle itself, the way it is `facing`.
 */
function toppling(
	d: Drive,
	world: FootSurroundings,
	kerb: number,
	facing: number
): { readonly x: number; readonly z: number } | null {
	if (d.air || d.y <= kerb) return null;
	const top = topUnder(d, world, kerb);
	if (!top) return null;
	const { x, z } = reachOf(top);
	const by = Math.max(x, z) <= POST ? kerb : SCOUT.claw.high;
	const [dx, dz] = [d.x - top.center.x, d.z - top.center.z];
	const out = Math.hypot(dx, dz) > 0.1 ? Math.atan2(dx, dz) : facing;
	const sides = pastSides(top, d.y, out, world, kerb);
	if (!sides.every((s) => s.drop > by)) return null;
	// Where there is room for it to come down: not into the next tree, nor over onto the next tank.
	const near = [...world.near(d.x, d.z, x + z + ROOM + 2, d.y - by, d.y + 2)];
	const clear = sides.filter((s) =>
		[0, ROOM / 2, ROOM].every((far) => {
			const [px, pz] = [s.x + s.sin * far, s.z + s.cos * far];
			const spot = { x: px, z: pz };
			const others = near.filter((b) => b !== top);
			pushClear(others, spot, d.y - by, d.y + 2, WIDE);
			return spot.x === px && spot.z === pz;
		})
	);
	// Onto the roof it stands on before the street, and the nearest way there.
	const ways = clear.length ? clear : sides;
	const least = Math.min(...ways.map((s) => s.drop));
	const { sin, cos } = ways.find((s) => s.drop < least + by)!;
	return { x: sin, z: cos };
}

/** `d` on its wheels, rolling off what it cannot stay on (#3387). */
function rollsOff(d: Drive, world: FootSurroundings, kerb: number): Drive {
	const off = toppling(d, world, kerb, d.heading);
	if (!off || d.vx * off.x + d.vz * off.z >= GOES_OFF) return d;
	return { ...d, vx: off.x * GOES_OFF, vz: off.z * GOES_OFF };
}

/**
 * The bins, signs and crates its skid (#3372) runs into this step, broken as its
 * wheels would break them (./drive), and `boxes` without them: `v` its velocity,
 * less what they took.
 */
function skidsThrough(
	run: Run,
	d: Drive,
	v: { readonly x: number; readonly z: number },
	boxes: readonly Box[],
	rules: RunRules,
	t: ArmourTuning
) {
	const { props, tuning } = rules.drive!;
	const { smash, smashKeep } = tuning.impacts;
	const smashed: CarSmash[] = [];
	const speed = Math.hypot(v.x, v.z);
	if (!props || speed < smash) return { boxes, v, smashed };
	// All the way there, no further apart than its legs' own substeps.
	const far = (speed * STEP_MS) / 1000;
	const looks = Math.ceil(far / (t.legs.radius * SUBSTEP_RADII));
	const way = Array.from({ length: looks }, (_, i) => {
		const k = ((i + 1) / looks) * (STEP_MS / 1000);
		return { x: d.x + v.x * k, z: d.z + v.z * k };
	});
	const [low, high] = [d.y + tuning.kerb, d.y + t.legs.height];
	const left = boxes.filter((b) => {
		const prop = props.get(b);
		if (!prop) return true;
		if (run.smashed?.includes(prop.id)) return false;
		if ((intoBox(b, way, v.x, v.z, low, high, t.legs.radius) ?? 0) <= 0) return true;
		smashed.push(smashOf(prop, v.x, v.z, tuning));
		return false;
	});
	const keeps = smashKeep ** smashed.length;
	return { boxes: left, v: { x: v.x * keeps, z: v.z * keeps }, smashed };
}

/**
 * The fences and mailboxes (#3821) its legs went through this step, `from` where
 * it stood `to` where it stands: none of them was in their way, so at any speed,
 * and down onto one, whatever they touched goes over, away from it.
 */
function tramples(
	light: readonly (readonly [Box, StreetProp])[],
	from: Vec3,
	to: Pilot,
	t: ArmourTuning,
	tuning: DriveTuning
): CarSmash[] {
	if (!light.length) return [];
	const { position: at, vx, vz } = to;
	const { radius, height } = t.legs;
	const looks = Math.max(1, Math.ceil(length(sub(at, from)) / (radius * SUBSTEP_RADII)));
	const touched = (b: Box) =>
		Array.from({ length: looks }, (_, i) => (i + 1) / looks).some((k) => {
			const spot = { x: from.x + (at.x - from.x) * k, z: from.z + (at.z - from.z) * k };
			const y = from.y + (at.y - from.y) * k;
			return intoBox(b, [spot], 0, 0, y, y + height, radius) !== null;
		});
	return light
		.filter(([b]) => touched(b))
		.map(([, prop]) => {
			if (Math.hypot(vx, vz) > 0.1) return smashOf(prop, vx, vz, tuning);
			// Stood up into it, or straight down onto it: away from where it stands.
			const [dx, dz] = [prop.x - at.x, prop.z - at.z];
			const off = Math.hypot(dx, dz);
			const [ux, uz] = off > 1e-3 ? [dx / off, dz / off] : [Math.sin(to.yaw), Math.cos(to.yaw)];
			return { ...smashOf(prop, ux, uz, tuning), speed: 0 };
		});
}

/** A skid's step (#3372) as the ear, the eye and the Invid have it: its boots on the ground, and what stopped it. */
function skidEvent(
	{ v, smashed }: Pick<ReturnType<typeof skidsThrough>, 'v' | 'smashed'>,
	now: Pilot,
	bump: number
): DriveEvent {
	const speed = Math.hypot(v.x, v.z);
	const [ax, az] = speed > 0 ? [v.x / speed, v.z / speed] : [0, 0];
	const lost = speed - (now.vx * ax + now.vz * az);
	const drags = now.grounded && speed >= SCRAPE_SLIDE;
	return {
		slide: 0,
		skid: true,
		...(drags ? { scrape: { at: now.position, nx: 0, nz: 0, ax, az, speed } } : {}),
		...(lost >= bump ? { bump: lost } : {}),
		...(smashed.length ? { smashed } : {})
	};
}

/** What the armour made of the ridden Cyclone's step. */
export interface ArmourMove {
	/** The Cyclone with its change a step on; or, `pilot` with it, where its own legs took it. */
	readonly drive: Drive;
	readonly pilot?: Pilot;
	/** What its wheels are told, where it is still on them. */
	readonly intent: FootIntent | null;
	readonly event?: ArmourEvent;
	/** Skidding on its boots (#3372): the ground under them, and what it met. Or what it trod down (#3821). */
	readonly step?: DriveEvent;
}

/** The ridden Cyclone's change this step, and its walk once it stands. `world` is the street without it. Null: a class with no armour. */
export function moveArmour(
	run: Run,
	d: Drive,
	press: boolean,
	intent: FootIntent | null,
	world: FootSurroundings,
	rules: RunRules
): ArmourMove | null {
	const t = tuningOf(rules, d);
	const pilot = run.foot;
	if (!t || !pilot || !rules.foot || d.drivenBy !== undefined || d.dead) return null;
	// Transform with its front wheel up (#3378) throws it off the road, and it changes up there: no braking first.
	const wheelie = rules.drive?.tuning.wheelie;
	const flung =
		press && !d.dry && !d.armour?.up && launches(d, wheelie) ? launched(d, wheelie) : null;
	const speed = flung ? 0 : forwardSpeed(d);
	const { kerb, skid } = rules.drive!.tuning;
	// Run dry up on a roof (#3299), or on its way down off one, it keeps its feet till it is down.
	const keeps = !!d.dry && ((standsArmoured(d) && !!d.air) || perched(d, world, rules));
	const {
		armour: changed,
		change,
		moves,
		way: moving
	} = stepChange(
		d.armour,
		keeps ? !d.armour?.up : press,
		!!d.dry && !keeps,
		// Skidding into it (#3372), it never waits for the brakes.
		skid ? 0 : Math.abs(speed),
		STEP_MS,
		t
	);
	if (!changed) {
		const off = rollsOff(d, world, kerb);
		return off === d ? null : { drive: off, intent };
	}
	const stands = changed.up && changed.k >= 1;
	// Folding, its thrusters go out, and it forgets a jump kept for its knees (#3387).
	const kept = stands
		? changed
		: alofting(
				dropping(hovering(unbending(burning(changed, 0), STEP_MS), false), false),
				changed.k <= 0 && !changed.up ? 0 : stepAloft(changed.aloft, !!(flung ?? d).air, STEP_MS)
			);
	const fast = change === 'up' && skid && Math.abs(speed) > t.standUnder;
	const armour = fast ? { ...kept, skid: {} } : kept.up ? kept : unskidded(kept);
	const drive = armour === d.armour ? d : { ...(flung ?? d), armour };
	const event = {
		...(change ? { change } : {}),
		...(moves ? { moves } : {}),
		...(moving ? { way: moving } : {}),
		...(flung ? { jumped: true as const } : {})
	};
	if (!stands)
		return {
			drive: rollsOff(drive, world, kerb),
			intent:
				armour.up || armour.k > 0 ? changingIntent(armour, intent ?? STILL, speed, skid) : intent,
			event
		};
	const { x, y, z } = d;
	const reach = 2.5 + (Math.hypot(d.vx, d.vz) * STEP_MS) / 1000;
	const [low, high] = [y - 3, y + t.legs.height + 3];
	// Boot drop (#3585): falling fast enough to crush, smash straight through grounded Scouts to the floor.
	const drop = bootDropOf(run, rules);
	const falling = !!drop && !!d.air && d.vy < 0 && !armour.bent;
	const solidScouts = falling
		? (run.scouts ?? []).filter((s) => !crushableInFall(s, y, d.vy, t.legs.gravity, drop.hard))
		: run.scouts;
	// The fences and mailboxes (#3821) are never in its way: `tramples` has them once it has moved.
	const props = rules.drive!.props;
	const light: (readonly [Box, StreetProp])[] = [];
	const solid = world.near(x, z, reach, low, high).filter((b) => {
		const prop = props?.get(b);
		if (!prop || !isTrampled(prop.item)) return true;
		if (!run.smashed?.includes(prop.id)) light.push([b, prop]);
		return false;
	});
	const met = [
		...solid,
		// Outdoors only, as on its wheels.
		...(rules.drive?.fence?.near(x, z, reach, low, high) ?? []),
		...scoutBodiesNear(solidScouts, x, z, reach)
	];
	// It steps off what it cannot keep its feet on.
	const way = toppling(d, world, kerb, pilot.yaw);
	// Skidding (#3372) until it is slow enough: for its legs, or for a jump asked for on the way.
	const [front, side] = [ahead(pilot.yaw), rightOf(pilot.yaw)];
	const { forward = 0, right = 0, sprint = false } = intent ?? {};
	const push = Math.max(1, Math.hypot(forward, right));
	const want = {
		x: (front.x * forward + side.x * right) / push,
		z: (front.z * forward + side.z * right) / push
	};
	const v = { x: d.vx, z: d.vz };
	const hops = !!intent?.jump || !!armour.skid?.jump || (pilot.jumpBuffer ?? 0) > 0;
	const slides =
		!!skid &&
		!!armour.skid &&
		!d.air &&
		!way &&
		!skidOver(v, want, sprint ? t.legs.sprint : t.legs.jog, skid) &&
		!(hops && Math.hypot(v.x, v.z) <= t.legs.sprint);
	const slide = slides
		? skidsThrough(run, d, skidStep(v, want, STEP_MS / 1000, skid), met, rules, t)
		: null;
	const boxes = slide?.boxes ?? met;
	// Its knees still bent from a hard landing (#3299), a jump waits for them.
	const { bent, skid: skidded, ...ready } = armour;
	const asked = !!bent?.jump || hops;
	const waits = !!bent && bent.ms > STEP_MS;
	const held = waits || !!slide;
	const from = walkerOf(held ? { ...pilot, jumpBuffer: 0 } : pilot, d);
	const walker = slide ? { ...from, vx: slide.v.x, vz: slide.v.z } : from;
	const jump = held ? false : !!intent?.jump || !!bent?.jump || (!d.air && !!skidded?.jump);
	const [sin, cos] = [Math.sin(pilot.yaw), Math.cos(pilot.yaw)];
	const pace = GOES_OFF / t.legs.jog;
	const off = way
		? {
				forward: (way.x * sin + way.z * cos) * pace,
				right: (way.x * cos - way.z * sin) * pace,
				sprint: false
			}
		: {};
	const jumpHeld = !!intent?.up;
	const thrusting = jumpHeld ? armour : burning(armour, 0);
	const legs = legsOf(thrusting, t);
	const step = rules.foot.code.stepPilot(
		walker,
		walkingIntent({ ...(intent ?? STILL), jump, ...off, ...(slide ? NO_STICK : {}) }),
		STEP_MS,
		// Its boots are all that slows a skid.
		slide ? { ...legs, friction: 0, accelerate: 0 } : legs,
		boxes
	);
	// They burn from the push while jump is held, till they are spent or its head meets something (#3299, #3596).
	const rises = !step.pilot.grounded && step.pilot.vy > 0;
	const left = step.jumped ? (jumpHeld ? t.jump.burnMs : 0) : (thrusting.burnMs ?? 0) - STEP_MS;
	const lands = (step.landed ?? 0) >= t.jump.hard;
	const knees = lands
		? { bent: { ms: t.jump.bentMs } }
		: waits
			? {
					bent: {
						ms: bent.ms - STEP_MS,
						...(asked ? { jump: true as const } : {}),
						...(bent.drop ? { drop: true as const } : {})
					}
				}
			: {};
	const skids =
		skidded && (slide || d.air)
			? { skid: { ...((slide && hops) || skidded.jump ? { jump: true as const } : {}) } }
			: {};
	const { vx, vz, grounded } = step.pilot;
	// At a sprint it glides (#3393): never in the air, in a skid or stepping off a perch.
	const glides =
		grounded &&
		!slide &&
		!way &&
		hovers(!!armour.hover, { forward, right, sprint }, Math.hypot(vx, vz), t);
	const burnt = alofting(
		dropping(
			hovering({ ...burning(ready, rises ? left : 0), ...knees, ...skids }, glides),
			!!drop && !grounded && !bent && dropsOnto(step.pilot, t.legs.gravity, run.scouts ?? [], drop)
		),
		stepAloft(armour.aloft, !grounded, STEP_MS)
	);
	// Skidding or gliding, its feet take no steps.
	const steps = !slide && !glides;
	const walked = !steps ? { ...step.pilot, stride: pilot.stride } : step.pilot;
	const downed = tramples(light, { x, y, z }, step.pilot, t, rules.drive!.tuning);
	const smashed = [...(slide?.smashed ?? []), ...downed];
	const underfoot = slide
		? skidEvent({ v: slide.v, smashed }, step.pilot, skid!.bump)
		: smashed.length
			? { slide: 0, smashed }
			: null;
	return {
		...walkedTo({ ...drive, armour: burnt }, walked, STEP_MS, rules.drive!.tuning.air, t),
		...(underfoot ? { step: underfoot } : {}),
		intent: null,
		event: {
			...event,
			...(step.footfall && steps ? { footfall: true as const } : {}),
			...(step.jumped ? { jumped: true as const } : {}),
			...(step.landed ? { landed: step.landed } : {}),
			...(step.bump && !slide ? { bump: step.bump } : {})
		}
	};
}

/** A Scout a missile could go for. */
interface Mark {
	readonly id: number;
	readonly at: Vec3;
}

/**
 * The Scouts a salvo would go for: up, ahead of where the arms point, nothing between.
 * The first, which has to be in the cone round the middle for there to be any, is the
 * nearest it. Then those the blasts of the ones before would miss, then the rest (#3417).
 */
function targetsOf(
	run: Run,
	rules: RunRules,
	craft: ReturnType<typeof launcherAt>,
	t: ArmourTuning
): readonly Mark[] {
	const nose = noseOf(craft);
	const way = missileWay(run, rules);
	const [cone, share] = [t.cone, t.share].map((deg) => Math.cos((deg * Math.PI) / 180));
	const seen: (Mark & { readonly near: number })[] = [];
	for (const s of (run.scouts ?? []).filter(scoutOut)) {
		const at = scoutBody(s).center;
		const off = sub(at, craft.position);
		const far = length(off);
		if (far > t.missiles.lockRange || far < 1e-3) continue;
		const dir = scale(off, 1 / far);
		const near = dot(dir, nose);
		if (near < share!) continue;
		if (way(craft.position, dir, far, 'missile') !== null) continue;
		seen.push({ id: s.id, at, near });
	}
	seen.sort((a, b) => b.near - a.near);
	if (!seen[0] || seen[0].near < cone!) return [];
	const apart: Mark[] = [];
	const caught: Mark[] = [];
	for (const s of seen)
		(apart.some((o) => length(sub(o.at, s.at)) <= t.blast.full) ? caught : apart).push(s);
	return [...apart, ...caught];
}

/** One that is up, and out where a missile can find it: not under the ground (#3425). */
export const scoutOut = (s: Scout) => scoutUp(s) && !buried(s);

/** What the Cyclone's missiles meet, `id` its own: that never stops them. */
function missilesMeet(run: Run, rules: RunRules, id: number) {
	const { cars } = rules.drive!;
	const scouts = (run.scouts ?? []).filter(scoutOut);
	const way = missileWay(run, rules);
	return {
		occluders: occludersOf(rules),
		way: (from: Vec3, dir: Vec3, max: number) => way(from, dir, max, 'missile'),
		incoming: enemyMissiles(run),
		cars: (run.cars ?? [])
			.filter((c) => c.id !== id && c.drivenBy === undefined && cars[c.id])
			.map((c) => carBox(cars[c.id]!, c)),
		foes: scouts.map((s) => ({ id: s.id, at: scoutBody(s).center }))
	};
}

/** The boot drop's numbers; none while the Flowers of Life's spell keeps the pilot from fighting (#3713). */
const bootDropOf = (run: Run, rules: RunRules) =>
	hallucinationDisarms(run.hallucination) ? undefined : rules.drive?.tuning.bootDrop;

/**
 * Boot drop (#3585, Experimental): a hard landing in armour crushes one Scout
 * under the boots and throws nearby Invid back off their feet to recover.
 */
function bootDropped(was: Run, run: Run, landed: number | undefined, rules: RunRules): Run {
	const drop = bootDropOf(run, rules);
	const d = run.drive;
	if (!drop || !d || !standsArmoured(d) || run.death.mia || !run.scouts?.length) return run;
	if ((landed ?? 0) < drop.hard || was.drive?.armour?.bent) return run;
	const at: Vec3 = { x: d.x, y: d.y, z: d.z };
	const way = missileWay(run, rules);
	const from = { x: at.x, y: at.y + 1, z: at.z };
	const open = (s: Scout) => {
		const to = { x: s.position.x, y: s.position.y + 1, z: s.position.z };
		const off = sub(to, from);
		const far = length(off);
		return far <= 0.2 || way(from, scale(off, 1 / far), far - 0.1, 'blast') === null;
	};
	const { crush, knock } = bootDropTargets(at, run.scouts, drop, open);
	if (crush) {
		const victim = { kind: 'scout' as const, id: crush.id };
		run = applyHit(run, { victim, damage: crush.health.max, shooter: at }, rules).run;
	}
	// Its landing is told apart from any other (#4087).
	const down = run.drive;
	if ((crush || knock.length) && down?.armour?.bent) {
		const bent = { ...down.armour.bent, drop: true as const };
		run = { ...run, drive: { ...down, armour: { ...down.armour, bent } } };
	}
	if (!knock.length || !run.scouts) return run;
	const byId = new Map(knock.map((k) => [k.scout.id, k]));
	const scouts = run.scouts.map((s) => {
		const k = byId.get(s.id);
		if (!k) return s;
		const knocked = { vx: k.vx, vz: k.vz, ms: drop.recoverMs };
		const alert = shotFrom(s.alert, at);
		if (s.soldier)
			return { ...s, alert, knocked, soldier: { ...s.soldier, point: null, laser: null } };
		if (s.trooper) return { ...s, alert, knocked, trooper: { ...s.trooper, gun: discGun() } };
		const out: { -readonly [K in keyof Scout]: Scout[K] } = { ...s, alert, claw: null, knocked };
		delete out.flight;
		return out;
	});
	return { ...run, scouts };
}

/** `run` with every Scout those `bursts` met hurt, and those their blasts reach (#3417). */
export function struckBy(
	run: Run,
	bursts: readonly Burst[],
	t: {
		readonly missileDamage: number;
		readonly blast: { readonly full: number; readonly reach: number };
	},
	rules: RunRules
): Run {
	if (!bursts.length) return run;
	const shooter = (run.foot ?? run.craft).position;
	const occluders = occludersOf(rules);
	const way = missileWay(run, rules);
	const gets = (from: Vec3, to: Vec3) => {
		const off = sub(to, from);
		const far = length(off);
		return far <= 0.05 || way(from, scale(off, 1 / far), far - 0.05, 'blast') === null;
	};
	const { full, reach } = t.blast;
	const share = (at: Vec3, s: Scout) => {
		const { center } = scoutBody(s);
		const off = length(sub(center, at));
		if (off >= reach) return 0;
		const open = occluders ? exposure(occluders, at, bodyTarget(center, 1), 'blast', gets) : 1;
		return open * Math.min(1, (reach - off) / (reach - full));
	};
	for (const { foe, at } of bursts)
		for (const s of (run.scouts ?? []).filter(scoutOut)) {
			const damage = t.missileDamage * (s.id === foe ? 1 : share(at, s));
			const victim = { kind: 'scout' as const, id: s.id };
			if (damage > 0) run = applyHit(run, { victim, damage, shooter, source: at }, rules).run;
		}
	return run;
}

/** `now` with what the armour of the Cyclone `was` rode had in the air flying on, its rider off it (#3298). */
export function leftAloft(was: Run, now: Run): Run {
	const d = was.drive;
	if (!d?.armour || now.drive?.id === d.id) return now;
	const { missiles } = d.armour;
	return missiles.slots.some((m) => m.live) ? { ...now, aloft: { id: d.id, missiles } } : now;
}

/** Those a step on: they home, burst and hurt as if they were still ridden with. */
function fliesOn(step: RunStep, rules: RunRules): RunStep {
	const { aloft } = step.run;
	const cls = aloft && rules.drive?.cars[aloft.id]?.cls;
	const t = cls && rules.drive!.tuning.classes[cls].armour;
	if (!aloft || !t) return step;
	const { aloft: _, ...run } = step.run;
	void _;
	const missiles = copyMissiles(aloft.missiles);
	const meet = missilesMeet(run, rules, aloft.id);
	const world = { ...meet, target: null };
	const tuning = t.missiles as unknown as MissileTuning;
	const { bursts } = stepMissiles(missiles, false, false, run.craft, world, STEP_MS, tuning);
	const next = struckBy(run, bursts, t, rules);
	const left = missiles.slots.some((m) => m.live) ? { aloft: { id: aloft.id, missiles } } : {};
	const flown = told({ ...step, run: { ...next, ...left } }, bursts.length ? { bursts } : {});
	return intercepted(flown, meet.incoming, bursts);
}

/**
 * Its guns, once everybody stands where this step leaves them: Fire held is the
 * gun, a press of the missiles' button a salvo. On its feet only; its heat, its
 * reload and what is in the air go on whatever it is.
 *
 * Whether firing draws the Invid more than the engine does is David's to say
 * (#2915): until then it does not.
 *
 * `was`: the run before this step. Missiles in the air as its rider got off it
 * this step fly on without it (`Run.aloft`).
 */
export function armourFires(
	was: Run,
	stepped: RunStep,
	input: RunInput,
	rules: RunRules,
	/** The player's camera (#3396), whose line its fire goes down. */
	zoom?: CameraZoom
): RunStep {
	const left = leftAloft(was, stepped.run);
	const step = fliesOn(left === stepped.run ? stepped : { ...stepped, run: left }, rules);
	const { run } = step;
	const d = run.drive;
	const t = d && tuningOf(rules, d);
	const pilot = run.foot;
	const kit = rules.foot;
	if (!d?.armour || !t || !pilot || !kit || !armourBusy(d.armour)) return step;
	const fire = input.fire?.() ?? false;
	const launch = input.missile?.() ?? false;
	const ready =
		standsArmoured(d) &&
		!d.dry &&
		!run.death.mia &&
		!hallucinationDisarms(run.hallucination) &&
		canShootNow(run.places);
	const guns = t.gun as BlasterTuning;
	// The arm blade (#3817): Fire swings it at what is close enough, and the gun is quiet while it does.
	const blade = rules.drive?.tuning.blade;
	const { slash: swung, ...unswung } = d.armour;
	const arm = blade && stepSlash(swung, STEP_MS, blade);
	const target = blade && fire && ready && !arm ? cutBy(run, d, pilot, rules, blade) : null;
	const slash = target ? { ms: 0 } : arm;
	const swings = !!slash && slash.ms < blade!.swingMs;
	const {
		blaster: gun,
		fires,
		cue
	} = kit.code.stepBlaster(d.armour.gun, fire && !swings, ready, STEP_MS, guns);
	const missiles = copyMissiles(d.armour.missiles);
	// Pressed while the next salvo loads (#3470): once per press, never mid-ripple or out of armour.
	const empty = launch && ready && d.armour.missiles.reloadMs > 0;
	const bodies = scoutTargets((run.scouts ?? []).filter(scoutUp));
	const further = (d.armour.aloft ?? 0) * SHOULDER.aloft;
	const shot =
		fires || (ready && (launch || missiles.queued > 0))
			? kit.code.traceBlaster(
					pilot,
					t.legs,
					carsWorld(kit.world, rules.drive!.cars, run.cars, d.id),
					rules.windows ?? null,
					run.broken?.length ? new Set(run.broken) : null,
					bodies.boxes,
					1,
					guns,
					kit.world.doorways?.(pilot.position.x, pilot.position.z),
					zoom,
					further
				)
			: null;
	const aim = shot?.to ?? lookAhead(pilot, t.gun.range, t);
	const arms = launcherAt(pilot, aim, t);
	const targets = ready && (launch || missiles.queued > 0) ? targetsOf(run, rules, arms, t) : [];
	const [first] = targets;
	const salvo = armourSalvoOf(run.trucks, t.missiles.salvo, rules.trucks?.tuning);
	const missileTuning = (salvo === t.missiles.salvo
		? t.missiles
		: { ...t.missiles, salvo }) as unknown as MissileTuning;
	const meet = missilesMeet(run, rules, d.id);
	const flew = stepMissiles(
		missiles,
		launch,
		ready,
		first ? launcherAt(pilot, first.at, t, t.loft) : launcherAt(pilot, aim, t, t.level),
		{
			...meet,
			target: first?.at ?? null,
			targetId: first?.id ?? null,
			share: targets.map((s) => s.id),
			spot: aim
		},
		STEP_MS,
		missileTuning
	);
	const armour = { ...unswung, gun, missiles, ...(slash ? { slash } : {}) };
	let next: Run = { ...run, drive: { ...d, armour } };
	if (target) next = cut(next, target, pilot.position, rules, blade!);
	const struck = fires && shot?.body !== undefined ? bodies.whose[shot.body] : undefined;
	if (struck) {
		const victim = { kind: 'scout' as const, id: struck.id };
		const damage = armourGunDamageOf(run.trucks, t.gun.damage, rules.trucks?.tuning);
		const hit = { victim, damage, shooter: pilot.position, at: shot!.to };
		next = applyHit(next, hit, rules).run;
	}
	next = struckBy(next, flew.bursts, t, rules);
	next = bootDropped(was, next, step.armour?.landed, rules);
	return told(intercepted({ ...step, run: next }, meet.incoming, flew.bursts), {
		...(target ? { slash: target.at } : {}),
		...(fires && shot ? { shot } : {}),
		...(cue ? { cue } : {}),
		...(flew.launched ? { launched: flew.launched } : {}),
		...(flew.salvo ? { salvo: true as const } : {}),
		...(flew.launched && missiles.queued + flew.launched === salvo ? { away: true as const } : {}),
		...(empty ? { empty: true as const } : {}),
		...(flew.bursts.length ? { bursts: [...(step.armour?.bursts ?? []), ...flew.bursts] } : {})
	});
}

/** What the arm blade (#3817) cuts as Fire is held: gliding flat out, the nearest Invid in front, nothing between. */
function cutBy(run: Run, d: Drive, pilot: Pilot, rules: RunRules, t: ArmBladeTuning) {
	if (!d.armour?.hover || Math.hypot(d.vx, d.vz) < t.from || !run.scouts?.length) return null;
	const way = missileWay(run, rules);
	const open = (from: Vec3, to: Vec3) => {
		const off = sub(to, from);
		const far = length(off);
		return far <= 0.05 || way(from, scale(off, 1 / far), far - 0.05, 'blast') === null;
	};
	return bladeTarget({ x: d.x, y: d.y, z: d.z }, pilot.yaw, run.scouts, t, open);
}

/** `run` with the blade's cut landed: a Scout or a Soldier dies of it, and nothing bigger does. */
function cut(run: Run, { scout, at }: BladeTarget, from: Vec3, rules: RunRules, t: ArmBladeTuning) {
	const { id, kind, health } = scout;
	const damage = kind ? t.cut : health.max;
	const hit = { victim: { kind: 'scout' as const, id }, damage, shooter: from, at };
	const next = applyHit(run, hit, rules).run;
	if (!kind || kind === 'soldier') return next;
	const least = Math.min(health.left, t.leaves);
	const scouts = next.scouts!.map((s) =>
		s.id === id && s.health.left < least ? { ...s, health: { ...s.health, left: least } } : s
	);
	return { ...next, scouts };
}

/** Says that the armour took a blow this step, whatever dealt it. */
export function armourHurt(was: Run, step: RunStep): RunStep {
	const [before, now] = [was.drive, step.run.drive];
	if (!before || !now || step.run.death.mia || now.health >= before.health || !inArmour(now))
		return step;
	// As `armourHit` has it: with one left, it shrugs off no more.
	return told(step, { hurt: true, ...(now.health <= 1 ? { last: true as const } : {}) });
}

/** The Cyclone standing whole again, a cell poured in its tank: `run` with its blows mended. */
export function mended(run: Run, rules: RunRules): Run {
	const kit = rules.drive;
	if (!kit || !run.cars) return run;
	const whole = (id: number) => {
		const cls = kit.cars[id]?.cls;
		return cls && kit.tuning.classes[cls].armour ? kit.tuning.classes[cls].health : 0;
	};
	const hurt = (c: { id: number; health: number; dead: boolean }) =>
		!c.dead && c.health < whole(c.id);
	if (!run.cars.some(hurt)) return run;
	return { ...run, cars: run.cars.map((c) => (hurt(c) ? { ...c, health: whole(c.id) } : c)) };
}
