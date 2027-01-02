/**
 * Drivable cars (#810, standard since #1385, `?drive=off`): on foot, get
 * into a parked car and drive it across Macross City.
 *
 * David (2026-12-11): "I just want cars to be a quicker way of getting from
 * point A to point B... Of course they don't move anywhere near as fast as
 * the Veritech, but you don't have to run across town." So the handling is
 * arcade, not a simulation: throttle and steer, a little slide round a corner,
 * bumps that slow you and never stop you dead (#413). Each kind the city parks
 * drives its own way (David, 2026-12-14): the small cars quick and fragile,
 * the sedans between, the van slow and tough.
 *
 * State in core (CLAUDE.md "Loop features", #813): the driven car is a plain
 * record on the run (`run.drive`), stepped only on the fixed tick, and every
 * car the player has moved stays where it was left (`run.cars`), by its id.
 * A car's id is its index in `drivableCars`, the same list on every side that
 * builds the city from the same seed. The view only reads them.
 *
 * Engine-free, as the rest of core.
 */
import { box, raycast, type Box } from '../collision/proxy';
import { floorBelow } from '../collision/floor';
import { isTrampled } from '../city/breakables';
import type { Placement } from '../city/dressing';
import { isCar, itemSize, RIVER_CARS, shut, type ItemRef } from '../city/kits';
import type { InvidKind } from '../earth/tremors';
import {
	ceilingOver,
	createPilot,
	PILOT,
	pushClear,
	type FootIntent,
	type Pilot,
	type PilotTuning
} from '../onfoot/pilot';
import type { FootSurroundings } from '../onfoot/exit';
import { stepSuitRadar } from '../onfoot/suitRadar';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { Blaster } from '../onfoot/blaster';
import { SLOPE_DROP, SLOPE_REACH, takeOff } from './air';
import {
	foldingAway,
	foldsAtRest,
	foldTurn,
	holdsWheels,
	inArmour,
	reachesOut,
	stillLoading,
	type Armour,
	wedgedTurn,
	type ArmourTuning
} from './armour';
import { crestThrow, heapsIn, heldDown, onHeap, rideFloor, RUBBLE_FROM } from './rubbleRamp';
import type { SaddleDropTuning } from './saddleDrop';
import type { SaddleTuning } from './saddleGun';
import { CYCLONE_HANDLING, CYCLONE_SADDLE } from './cyclone';
import { lawnRoom, type DriveFence } from './fence';
import { fireOf, type CarFire } from './fuse';
import type { ArmBladeTuning } from './armBlade';
import type { BootDropTuning } from './bootDrop';
import {
	slideNow,
	slideSpeed,
	slideTurn,
	type BrakeSlide,
	type BrakeSlideTuning
} from './brakeSlide';
import {
	boxYaw,
	CAR_CLIP,
	clipSeverity,
	extent,
	isPostBox,
	overlap,
	rectOf,
	sweptClip
} from './clip';
import type { SkidTuning } from './skid';
import type { ThrownTuning } from './thrown';
import { wheelieStep, type WheelieTuning } from './wheelie';

export { parkCar, withMoved } from './left';

/** The ways a car drives: the kits' three shapes (core/city/kits RIVER_CARS), and the Cyclone (drive/cyclone). */
export type CarClass = 'car' | 'sedan' | 'van' | 'cyclone';

/** One car's handling. Speeds m/s, rates per second. */
export interface CarHandling {
	/** Top speed forward. The pilot sprints at 8.5, Guardian walks at 26: between. */
	readonly top: number;
	/** Top speed in reverse. */
	readonly reverse: number;
	/** Acceleration, m/s². */
	readonly accel: number;
	/** Braking, m/s², the throttle held against the way it rolls. */
	readonly brake: number;
	/** Rolling to a stop with the throttle off, m/s². */
	readonly drag: number;
	/** Steering, radians a second at full lock once rolling. */
	readonly turn: number;
	/** How fast a slide dies, per second: lower slides further round a corner. */
	readonly grip: number;
	/** Hits it takes before it dies (a foe's round is one). */
	readonly health: number;
	/**
	 * The body's lean on its springs (#1342), a view effect stepped in core:
	 * the most it rolls toward the outside of a turn and pitches under the
	 * brake or the throttle (radians), and how fast it settles to that, per
	 * second. Heavier rolls slower and less.
	 */
	readonly lean: { readonly roll: number; readonly pitch: number; readonly rate: number };
	/**
	 * Its weight against the others', tonnes (#1343): in a car-on-car hit the
	 * heavier gives way less, so a van shoves a small car further than the reverse.
	 */
	readonly mass: number;
	/**
	 * Ridden, not sat in (#2894, the Cyclone): one saddle, two wheels in line,
	 * nothing round the rider to take a hit for them. What it takes to destroy
	 * it is #2902's: until then nothing hurts it. Absent: a car.
	 */
	readonly bike?: true;
	/** Its top speed's multiple when floored. Absent: every car's (DriveTuning `boost`). */
	readonly boostTop?: number;
	/** The share of its steering gone at its top speed (0..1). Absent: a car's, TURN_LOSS. */
	readonly turnLoss?: number;
	/** It folds round its rider and fights (#2915, ./armour). Absent: it never does. */
	readonly armour?: ArmourTuning;
	/** It clears barricades from the saddle (#3270, ./saddleGun). Absent: it has no gun. */
	readonly saddle?: SaddleTuning;
}

/**
 * A driven car's collisions (#1343, David 2026-12-13): it breaks what stands
 * light on the street and the shop windows it runs into, far below a
 * Veritech's slam, and a car it hits gives way. Every number is a guess (taste:pacing).
 */
export interface CarImpacts {
	/** Into a bin, a sign, a crate at this speed or faster (m/s), it breaks it and drives on; slower, it bumps. */
	readonly smash: number;
	/** The share of its speed a car keeps through each prop it breaks. */
	readonly smashKeep: number;
	/** ...and the share the Cyclone keeps through each fence panel or mailbox it rides down (#3821). */
	readonly trampleKeep: number;
	/** Into a wall at this speed or faster (m/s), the glass at the contact breaks (`ram`). */
	readonly glass: number;
	/** The speed over the threshold (m/s) at which a ram is at full strength (still far below a Veritech's slam). */
	readonly full: number;
	/** Car on car: how much of the closing speed comes back (0 dead, 1 elastic). */
	readonly restitution: number;
	/** A struck car pushed slower than this (m/s) stays put: a parking bump moves nothing. */
	readonly budge: number;
	/** A shoved car skids to a stop at this, m/s², and its turn dies at `spinDrag`, rad/s². */
	readonly friction: number;
	readonly spinDrag: number;
	/** The share of the impact's turning moment it takes (a little), and the most it turns, rad/s. */
	readonly turn: number;
	readonly spinMax: number;
	/**
	 * Into something that never gives way and takes harm (#1510: the parked
	 * Veritech, an intruder): the share of its armour or full hull a ram takes,
	 * nothing up to `from` m/s (parking up against it is free), `share` at
	 * `at` m/s, rising in a line between and on past it.
	 */
	readonly body: { readonly from: number; readonly at: number; readonly share: number };
}

export interface DriveTuning {
	/** How far from a car's side the pilot can get in, m. */
	readonly reach: number;
	readonly classes: Readonly<Record<CarClass, CarHandling>>;
	/** Under the car's body nothing lower than this stops it (a kerb, a sidewalk): m. */
	readonly kerb: number;
	/** An impact into a wall faster than this (m/s) hurts the car, one hit per this much again. */
	readonly crash: number;
	/** A dead car coasting: its drag, m/s² (it crawls a few metres, then stops). */
	readonly deadDrag: number;
	/** Falling, m/s². */
	readonly gravity: number;
	/** Its collisions (#1343). */
	readonly impacts: CarImpacts;
	/** Flooring it (#1393). */
	readonly boost: CarBoost;
	/** A car climbing a slope leaves the ground where the slope ends, if its speed carries it (#3267, `?carair=off`). */
	readonly air: boolean;
	/** The Accelerate button is the throttle (#3294). Off (`?gasbutton=off`): the stick forward is, and the sprint floors it. */
	readonly gasButton: boolean;
	/** Forgiving car clips and tuned head-on crash cost (#4576). Off (`?carclip=off`): brings back today's crashes. */
	readonly carClip: boolean;
	/** A bike lifts a wheel for its rider's hands (#3235, #3378, standard on Earth since #3731, `?wheelie=off`, ./wheelie). Absent: both stay down. */
	readonly wheelie?: WheelieTuning;
	/** The Cyclone folds into armour at any speed, and skids to a stop on its feet (#3372, standard on Earth since #3731, `?skid=off`, ./skid). Absent: it brakes first. */
	readonly skid?: SkidTuning;
	/** A hard landing in armour crushes one Invid Scout under its boots and knocks nearby Invid back (#3585, standard on Earth since #3731, `?bootdrop=off`, ./bootDrop). Absent: landing does nothing to them. */
	readonly bootDrop?: BootDropTuning;
	/** Fire at a sprint swings the armour's arm blade at an Invid close in front (#3817, ./armBlade): on Earth. Absent: Fire is always the gun. */
	readonly blade?: ArmBladeTuning;
	/** A fall from a storey up that ends on a parked Cyclone ends in its saddle (#4263, Experimental, `?saddlejump=on`, ./saddleDrop). Absent: they land on their feet. */
	readonly saddleDrop?: SaddleDropTuning;
	/** A Scout's claw or a hard crash throws the Cyclone's rider off, and any fall of theirs ends in a tuck and roll (#4093, Earth, `?thrown=off`, ./thrown). Absent: only a wheelie gone over does, onto their feet. */
	readonly thrown?: ThrownTuning;
	/** Brake and full steer at speed slides the Cyclone round (#3587, standard on Earth since #3731, `?brakeslide=off`, ./brakeSlide). Absent: it brakes and steers. */
	readonly slide?: BrakeSlideTuning;
}

/**
 * The speed burst (#1393, David 2026-12-14: "extra speed burst in cars when
 * shift is held down... player is flooring it"): the Accelerate button (#3294)
 * is the foot to the floor. Held, it pulls harder and runs faster, on every class by the
 * same shares, so the van stays the slowest. Every number is a guess
 * (taste:pacing). Let go, the car rolls back down to its own top at its drag:
 * no brake, an easing.
 */
export interface CarBoost {
	/** The acceleration's multiple at full boost. */
	readonly accel: number;
	/** The top speed's multiple at full boost: the small car's 24 m/s becomes 30. */
	readonly top: number;
	/** How fast the boost comes on, and goes off, per second (0..1 a second times this). */
	readonly rise: number;
	readonly fall: number;
}

export const DRIVE: DriveTuning = {
	reach: 1.6,
	classes: {
		car: {
			top: 24,
			reverse: 6,
			accel: 9,
			brake: 20,
			drag: 2.2,
			turn: 2.3,
			grip: 5,
			health: 3,
			lean: { roll: 0.06, pitch: 0.025, rate: 7 },
			mass: 1
		},
		sedan: {
			top: 21.6,
			reverse: 6,
			accel: 7.5,
			brake: 18,
			drag: 2,
			turn: 2,
			grip: 4.2,
			health: 4,
			lean: { roll: 0.05, pitch: 0.02, rate: 5.5 },
			mass: 1.4
		},
		van: {
			top: 16.8,
			reverse: 5,
			accel: 5.5,
			brake: 14,
			drag: 1.8,
			turn: 1.6,
			grip: 6,
			health: 7,
			lean: { roll: 0.04, pitch: 0.016, rate: 3.5 },
			mass: 2.4
		},
		cyclone: CYCLONE_HANDLING
	},
	kerb: 0.45,
	crash: 9,
	deadDrag: 3.7,
	gravity: 20,
	impacts: {
		smash: 5,
		smashKeep: 0.85,
		trampleKeep: 0.98,
		glass: 8,
		full: 12,
		restitution: 0.25,
		budge: 0.5,
		friction: 6,
		spinDrag: 2.5,
		turn: 0.6,
		spinMax: 1.6,
		// #1510's starting guesses (taste:pacing, not yet seen by David): a tenth at the small car's top.
		body: { from: 8, at: 20, share: 0.1 }
	},
	boost: { accel: 1.7, top: 1.25, rise: 5, fall: 3 },
	air: true,
	gasButton: true,
	carClip: true
};

/** A car the city parks, as the rules hold it: plain data, by id. */
export interface ParkedCar {
	readonly id: number;
	/** The kit item it is drawn as. Absent: none, the Cyclone's stand-in (#2894, render/city/cycloneView). */
	readonly item?: ItemRef;
	readonly cls: CarClass;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Its heading, as the pilot's (0 faces +z, turning toward +x): the placement's yaw. */
	readonly heading: number;
	/** Half its width and length, and its height, m. */
	readonly hw: number;
	readonly hd: number;
	readonly h: number;
	/** Its driver's door was left open (#1044: the kit's `.open` cut). Absent reads as shut. */
	readonly doorOpen?: boolean;
	/**
	 * Its top speed against its class's (#1857): the garage's roof car's 1.25
	 * (core/city/roofCar). The boost multiplies on top. Absent reads as 1.
	 */
	readonly topScale?: number;
	/** Left for years (#2893, Placement.left): whole, but its engine never starts. Absent: it may. */
	readonly seized?: true;
}

/**
 * Which seat the pilot took (#1333), from the side they got in on: the
 * driver's starts the car and drives it; the passenger's sits, no key turned.
 */
export type CarSeat = 'driver' | 'passenger';

/**
 * The driver's side, in the car's own frame (x right, as `carDistance` turns
 * it): -1, its left. The kit keeps the pack's left-hand drive
 * (tools/assets/kits rivercars), and the open cut's swung door is that one.
 */
export const DRIVER_SIDE = -1;

/**
 * What a parked car is now, which the street's breakables still hold for the
 * cars nobody has moved (core/city/street, #224): whole drives;
 * dented takes the pilot in but will not start (David, 2026-12-14); burning
 * (its fuse lit, #1853) takes nobody in, and blows on its own; gone (blown
 * to rubble, or cleared off a hatch) is not there.
 */
export type CarCondition = 'whole' | 'dented' | 'burning' | 'gone';

/**
 * A car somebody has moved (#810): where it was left, how hurt, and whether it
 * still runs. Emptied, it burns, then blows (#1853, drive/fuse `CarFire`).
 */
export interface MovedCar extends CarFire {
	readonly id: number;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly heading: number;
	readonly health: number;
	/** It will not start: it came dented, or it died under the pilot. */
	readonly dead: boolean;
	/**
	 * Skidding from a shove (#1343): its velocity, m/s, and its turn, rad/s,
	 * dying on the fixed step (drive/impact `slideCars`). Absent: at rest.
	 */
	readonly vx?: number;
	readonly vz?: number;
	readonly spin?: number;
	/** Falling from a ledge or a slope it was shoved off (#2881), m/s, down negative. Absent: on the ground. */
	readonly vy?: number;
	/**
	 * A Cyclone its rider jumped off at speed (#3816, ./bail), rolling on by itself
	 * on `vx`, `vz`: its engine running, or `off` (its tank was dry). Absent: at
	 * rest, or only shoved.
	 */
	readonly loose?: 'running' | 'off';
	/** Thrown down (#4093, ./thrown), it is still falling onto its side (./wipeout `downStep`). Absent: it is not. */
	readonly downs?: true;
	/** Its driver's door stands open (#1333): never, once somebody got in, which shuts it. Absent reads as shut. */
	readonly doorOpen?: boolean;
	/**
	 * How it sits on the ground under its four wheels (#2331), eased on the
	 * fixed step while driven and kept once parked. Absent reads as level.
	 */
	readonly tilt?: CarTilt;
	/**
	 * Another player has it (#2489): their seat id, or in a shared world (#2427) their player id. Theirs as a Veritech is
	 * (multiplayer spec 7.4): nobody here gets in, shoves, lifts or shoots it,
	 * and it is solid to nobody until it is parked. Absent: nobody has it.
	 * On the car this pilot sits in (`Drive`, #2490): the player at its wheel,
	 * this pilot their passenger, carried where the driver takes it.
	 */
	readonly drivenBy?: number | string;
	/** The seat nobody holds in another player's car (#2490): the one this pilot may take. Absent: none. */
	readonly seatFree?: CarSeat;
	/** The run's clock (ms) when the missiles of its armour are loaded again (#3275), left while they were not. Absent: they are. */
	readonly loadedAt?: number;
	/** How fast another player's car goes, m/s (#2490): nobody gets in until it has nearly stopped. Absent: at rest. */
	readonly speed?: number;
}

/**
 * A car's body set to the ground under its wheels (#2331): `pitch` about its
 * width, + its nose down, and `roll` about its length, + its right side up
 * (the springs' own signs, `Drive.roll`/`pitch`), radians, and `lift`, m, the
 * height of the wheels' plane at its middle over the car's `y`. The car's `y`
 * stays the floor under its middle, which collision and physics read; only the
 * view reads the tilt.
 */
export interface CarTilt {
	readonly pitch: number;
	readonly roll: number;
	readonly lift: number;
	/** The height over its floor (m) its roll turns about (#2886): a thrown car's middle. Absent: its floor. */
	readonly mid?: number;
	/** A bike with a wheel up (#3235, `Drive.wheelie`): radians, + the front one, - the back one. Absent: both down. */
	readonly wheelie?: number;
}

/**
 * How far a car's floor moves (m, world) by rolling about `mid` over it instead
 * of about the floor itself (#2886, `CarTilt.mid`), for a car turned as
 * render/city/kitFrame turns it: rolled, then pitched, then to its heading.
 */
export function rollShift(heading: number, { pitch, roll, mid = 0 }: CarTilt): Vec3 {
	const side = mid * Math.sin(roll);
	const up = mid * (1 - Math.cos(roll));
	const ahead = up * Math.sin(pitch);
	const s = Math.sin(heading);
	const c = Math.cos(heading);
	return { x: side * c + ahead * s, y: up * Math.cos(pitch), z: ahead * c - side * s };
}

/** Where each tyre meets the ground (#2331): shares of the car's half-width and half-length. */
export const WHEEL_SPOT = { across: 0.8, along: 0.72 } as const;
/** How far under the car's floor a wheel's ground is read (m): past it, a wheel hangs over a drop. */
export const WHEEL_DROP = 0.6;
/** The steepest a car's body tilts to the ground under it, either way (rad). */
export const TILT_MAX = 0.35;
/** How fast the tilt eases to the ground (#2331), per second: a kerb's step settles in a few frames. */
export const TILT_RATE = 14;
/** The same in the air (#3267), per second: a short hop brings the nose most of the way down to level. */
export const AIR_TILT_RATE = 5;

/**
 * The ground's tilt under a car's four wheels (#2331), un-eased: each wheel's
 * floor (no higher than a kerb over the car's, no lower than WHEEL_DROP under
 * it) and the plane through them, fitted by least squares, whose slope along
 * and across the car is its pitch and roll and whose height at the middle is
 * its lift.
 */
export function groundTilt(
	floor: (x: number, y: number, z: number) => number,
	car: { readonly x: number; readonly y: number; readonly z: number; readonly heading: number },
	size: { readonly hw: number; readonly hd: number },
	kerb: number
): CarTilt {
	const s = Math.sin(car.heading),
		c = Math.cos(car.heading);
	const ax = size.hw * WHEEL_SPOT.across,
		az = size.hd * WHEEL_SPOT.along;
	// A wheel `r` across to the right (cos, -sin) and `f` along the nose (sin, cos).
	const wheel = (r: number, f: number) => {
		const g = floor(car.x + c * r + s * f, car.y + kerb, car.z - s * r + c * f);
		return Number.isFinite(g) ? clamp(g - car.y, -WHEEL_DROP, kerb) : -WHEEL_DROP;
	};
	const fl = wheel(-ax, az),
		fr = wheel(ax, az),
		rl = wheel(-ax, -az),
		rr = wheel(ax, -az);
	const level = (v: number) => (Math.abs(v) < 1e-6 ? 0 : v);
	return {
		pitch: level(clamp(Math.atan2((rl + rr - fl - fr) / 2, 2 * az), -TILT_MAX, TILT_MAX)),
		roll: level(clamp(Math.atan2((fr + rr - fl - rl) / 2, 2 * ax), -TILT_MAX, TILT_MAX)),
		lift: level((fl + fr + rl + rr) / 4)
	};
}

/** Level, on its own floor: how a car with no tilt stands. */
const LEVEL: CarTilt = { pitch: 0, roll: 0, lift: 0 };

/**
 * The tilt one fixed step on (#2331): toward `want` at TILT_RATE. With its
 * wheels on the ground, the body's height eases where it stands in the world, so
 * the car's `y` climbing a kerb (by its middle), or hopping down a ramp's stairs
 * (#2676), never jolts it: `rise` is that `y`'s change this step, null in a fall
 * from higher than a kerb, when its lift eases over its own `y`. `run` is how far (m) it went along
 * its nose: on a slope the body goes up or down with it, never trailing behind.
 */
export function tiltStep(
	was: CarTilt | undefined,
	want: CarTilt,
	rise: number | null,
	dt: number,
	run = 0,
	rate = TILT_RATE
): CarTilt {
	const from = was ?? LEVEL;
	const ease = 1 - Math.exp(-rate * dt);
	const settle = (v: number) => (Math.abs(v) < 1e-5 ? 0 : v);
	const pitch = from.pitch + (want.pitch - from.pitch) * ease;
	const lift = rise === null ? from.lift : from.lift - rise - Math.tan(pitch) * run;
	return {
		pitch: settle(pitch),
		roll: settle(from.roll + (want.roll - from.roll) * ease),
		lift: settle(lift + (want.lift - lift) * ease)
	};
}

/** The car the pilot drives. */
export interface Drive extends MovedCar {
	readonly cls: CarClass;
	/**
	 * Its engine has not turned in years (#2893, `ParkedCar.seized`): it never
	 * starts, though it is no wreck (`dead`) and still breaks and burns as any car.
	 */
	readonly seized?: true;
	/**
	 * Its tank has run dry (#2897, the Cyclone): it rolls on, steered and braked, with no engine, and
	 * puts its rider off at a stop. `boarded`: they got on it dry (#4095), and stay on till they get off.
	 */
	readonly dry?: true | 'boarded';
	/** The throttle is down on it dry, and has had its click (#4095), till it is let go. */
	readonly dryTried?: true;
	/** Ground velocity, m/s. */
	readonly vx: number;
	readonly vz: number;
	readonly vy: number;
	/** The wheel, eased toward the stick: -1 left .. 1 right. */
	readonly steer: number;
	/** The seat the pilot sits in (#1333): from the passenger's, the car never starts. */
	readonly seat: CarSeat;
	/**
	 * The body's lean on its springs (#1342), radians, eased on the fixed step
	 * (`leanStep`): `roll` about its length, + its right side up (a right turn
	 * throws it out to the left), and `pitch` about its width, + its nose down
	 * (braking). Only the view reads it: collision and physics never do.
	 */
	readonly roll: number;
	readonly pitch: number;
	/**
	 * How hard the engine pulled its last step (#1334), 0..1: the throttle while
	 * it gained speed, forward or in reverse; 0 braking, coasting, at its top
	 * speed or dead. The tailpipe smokes by it (render/city/driveView).
	 */
	readonly gas: number;
	/**
	 * Flooring it (#1393), 0..1: eased toward 1 while the Accelerate button is
	 * held (#3294) and the engine running, back to 0 otherwise
	 * (`boostStep`). Its top speed and pull scale by it (DriveTuning `boost`),
	 * and the engine's loop climbs into the red by it (core/audio/drive).
	 */
	readonly boost: number;
	/** A wheel up (#3235, ./wheelie): radians, + the front one, pulled up and balanced (#3378); - the back one, braking. Absent: both down. */
	readonly wheelie?: number;
	/** Its back wheel loose under the brake and full steer, or gripping again (#3587, ./brakeSlide). Absent: neither. */
	readonly slide?: BrakeSlide;
	/** Off the ground on its own speed (#3267), until its wheels are down: they do nothing. Absent: on the ground. */
	readonly air?: true;
	/** The Accelerate button was held already as they got in, or as its wheels took over from its armour (#3294): it does nothing till it is let go. Absent: it works. */
	readonly gasSpent?: true;
	/** The Cyclone folded round its rider, or on the way (#2915, ./armour). Absent: never yet this ride. */
	readonly armour?: Armour;
	/** The saddle gun's heat (#3270, ./saddleGun). Absent until its first press this ride. */
	readonly saddle?: Blaster;
}

/** The share of its steering a car loses at its top speed (`CarHandling.turnLoss`). */
export const TURN_LOSS = 0.35;

/**
 * Whether driving into things, or fire on its driver, wears a class's health
 * down: never the Cyclone's, whose rider takes what comes. Left standing it is
 * another matter (#2902, drive/fire `aimAtCars`).
 */
export function takesHarm(cls: CarClass, t: DriveTuning = DRIVE): boolean {
	return !t.classes[cls].bike;
}

/**
 * How far back the stick must be to brake over a held Accelerate button
 * (#3294): a thumb steering strays a little low, and must not lift the foot.
 */
export const BRAKE_OVER = 0.4;

/**
 * What the driver's hands ask of the pedals (#3294): `pedal`, 1 flat out to -1
 * the brake and reverse, and whether it is floored. The held button is the
 * throttle and floors it, the brake winning over it; the stick only brakes. By
 * the old way (`DriveTuning.gasButton` off) the stick is both pedals, and the
 * sprint floors it. `pulls`: back over the held button is a wheelie (#3235),
 * and no brake.
 */
export function pedals(
	intent: Pick<FootIntent, 'forward' | 'sprint' | 'gas'>,
	t: Pick<DriveTuning, 'gasButton'> = DRIVE,
	pulls = false
): { readonly pedal: number; readonly floored: boolean } {
	const stick = clamp(intent.forward, -1, 1);
	if (!t.gasButton) return { pedal: stick, floored: intent.sprint && stick > 0.05 };
	const floored = !!intent.gas && (pulls || stick > -BRAKE_OVER);
	return { pedal: floored ? 1 : Math.min(0, stick), floored };
}

/** How far back the stick is past where it brakes over the button (`BRAKE_OVER`): 0 not at all .. 1 all the way. */
const pulledBack = (stick: number): number => clamp((-stick - BRAKE_OVER) / (1 - BRAKE_OVER), 0, 1);

/**
 * The car as a step begins with the Accelerate button held or not (#3294).
 * `taken`: something else has the button (the pilot getting in, the Cyclone
 * standing in armour or on its way up). Held through that, it is spent until
 * it is let go: sprinting up to a car never launches it.
 */
export function gasHeld(d: Drive, held: boolean, taken: boolean): Drive {
	const spent = held && (taken || !!d.gasSpent);
	if (spent === !!d.gasSpent) return d;
	const next: { -readonly [K in keyof Drive]: Drive[K] } = { ...d };
	if (spent) next.gasSpent = true;
	else delete next.gasSpent;
	return next;
}

/** Whether the Accelerate button drives this now (#3294): at its wheel, its engine running and its wheels its own. The phone shows the button by it. */
export function takesGas(
	d: Pick<Drive, 'dead' | 'seized' | 'dry' | 'seat' | 'armour'> | null | undefined,
	t: Pick<DriveTuning, 'gasButton'> = DRIVE
): boolean {
	return !!d && t.gasButton && d.seat === 'driver' && engineOn(d) && !holdsWheels(d.armour);
}

/** Whether the phone shows the Accelerate button: where it drives, and on a dry bike, there to try (#4095). */
export function offersGas(
	d: Parameters<typeof takesGas>[0],
	t: Pick<DriveTuning, 'gasButton'> = DRIVE
): boolean {
	if (!d) return false;
	const { dry, ...wet } = d;
	void dry;
	return takesGas(wet, t);
}

/** Whether the hands ask it to go: the button, or by the old way the stick up. */
export const asksGas = (
	intent: Pick<FootIntent, 'forward' | 'gas'> | null,
	t: Pick<DriveTuning, 'gasButton'> = DRIVE
): boolean => !!intent && (t.gasButton ? !!intent.gas : intent.forward > 0.05);

/**
 * The throttle on a dry bike, one step (#4095): `clicked` as it goes down, once
 * for as long as it is held. `d` is the same where nothing changed.
 */
export function tryDry(
	d: Drive,
	asks: boolean
): { readonly drive: Drive; readonly clicked: boolean } {
	const tried = !!d.dry && !d.dead && d.seat === 'driver' && asks;
	if (tried === !!d.dryTried) return { drive: d, clicked: false };
	const next: { -readonly [K in keyof Drive]: Drive[K] } = { ...d };
	if (tried) next.dryTried = true;
	else delete next.dryTried;
	return { drive: next, clicked: tried };
}

/** The boost one fixed step on (#1393): toward 1 while `on`, toward 0 when not, at the tuning's rates. */
export function boostStep(boost: number, on: boolean, dt: number, t: DriveTuning = DRIVE): number {
	return on ? Math.min(1, boost + t.boost.rise * dt) : Math.max(0, boost - t.boost.fall * dt);
}

/** A class's top speed and pull at boost `b` (#1393): its own at 0, the tuning's multiples at 1. */
export function boosted(
	k: Pick<CarHandling, 'top' | 'accel' | 'boostTop'>,
	b: number,
	t: DriveTuning = DRIVE
): { top: number; accel: number } {
	return {
		top: k.top * (1 + ((k.boostTop ?? t.boost.top) - 1) * b),
		accel: k.accel * (1 + (t.boost.accel - 1) * b)
	};
}

/** Whether the driven car's engine runs (#1333): not dead, seized (#2893) nor dry (#2897), and somebody at the wheel, another player too (#2490). */
export function engineOn(d: Pick<Drive, 'dead' | 'seized' | 'dry' | 'seat' | 'drivenBy'>): boolean {
	return !d.dead && !d.seized && !d.dry && (d.seat === 'driver' || d.drivenBy !== undefined);
}

/** Faster than this (m/s) in one step is no ride but a jump (a stalled link caught up): read as standing. */
const RIDE_MOST = 60;

/**
 * The car this pilot sits in, as the shared cars say it is now (#2490). The
 * passenger of another player's car is carried where `car` has it; the driver
 * gone, it is theirs to roll to rest from there. The one at the wheel is their
 * own word on it. Null: somebody else holds this pilot's seat (first in wins).
 */
export function rideNow(d: Drive, car: MovedCar, dtMs: number): Drive | null {
	if (d.seat === 'driver') return car.drivenBy === undefined ? d : null;
	if (car.drivenBy === undefined && d.drivenBy === undefined) return d;
	if (car.drivenBy !== undefined && car.seatFree !== 'passenger') return null;
	const next: { -readonly [K in keyof Drive]: Drive[K] } = { ...d };
	delete next.drivenBy;
	delete next.tilt;
	delete next.air;
	delete next.burning;
	delete next.blown;
	const perS = 1000 / dtMs;
	const vx = (car.x - d.x) * perS,
		vz = (car.z - d.z) * perS;
	const carried = Math.hypot(vx, vz) <= RIDE_MOST;
	// Driver left it in mid-air (#3777): keep its fall so it lands cleanly with its passenger.
	const falling = car.drivenBy === undefined && car.vy !== undefined;
	return {
		...next,
		x: car.x,
		y: car.y,
		z: car.z,
		heading: car.heading,
		health: car.health,
		dead: car.dead,
		vx: carried ? vx : 0,
		vz: carried ? vz : 0,
		vy: falling ? car.vy! : 0,
		// The springs' lean crosses the wire in the tilt (core/net/mp/cars `rideOf`).
		roll: 0,
		pitch: 0,
		...(falling ? { air: true as const } : {}),
		...(car.tilt ? { tilt: car.tilt } : {}),
		...(car.drivenBy !== undefined ? { drivenBy: car.drivenBy } : {}),
		...fireOf(car)
	};
}

/** A car's shape class, from its item. */
export function classOf(item: ItemRef): CarClass {
	const s = shut(item);
	for (const cls of ['van', 'sedan', 'car'] as const)
		if ((RIVER_CARS[cls] as readonly string[]).includes(s)) return cls;
	// The old kits' cars (none in River City): by their length.
	const [, , d] = itemSize(s);
	return d > 5 ? 'van' : d > 4.6 ? 'sedan' : 'car';
}

/**
 * Every car of the street that can be driven, ids in order: the dressing's and
 * the evacuation's (core/city/simCity), not one already knocked over
 * (Placement.tip) and not a far hull. The same list on every side, so an id
 * means the same car on the client and the server.
 */
export function drivableCars(placements: readonly Placement[]): ParkedCar[] {
	const out: ParkedCar[] = [];
	for (const p of placements) {
		if (!isCar(p.item) || p.tip || p.item.endsWith('.far')) continue;
		const [w, h, d] = itemSize(shut(p.item));
		out.push({
			id: out.length,
			item: p.item,
			cls: classOf(p.item),
			x: p.x,
			y: p.y,
			z: p.z,
			heading: p.yaw,
			hw: (w * p.scale) / 2,
			hd: (d * p.scale) / 2,
			h: h * p.scale,
			doorOpen: p.item.endsWith('.open'),
			...(p.topScale !== undefined ? { topScale: p.topScale } : {}),
			...(p.left ? { seized: true as const } : {})
		});
	}
	return out;
}

/** The placements `drivableCars` made its list from, in id order: what the view draws a moved car as. */
export function drivablePlacements(placements: readonly Placement[]): Placement[] {
	return placements.filter((p) => isCar(p.item) && !p.tip && !p.item.endsWith('.far'));
}

/** Plan distance from (x, z) to a car's footprint, turned to its heading: 0 inside. */
export function carDistance(
	car: { x: number; z: number; heading: number; hw: number; hd: number },
	x: number,
	z: number
): number {
	const dx = x - car.x,
		dz = z - car.z;
	const c = Math.cos(car.heading),
		s = Math.sin(car.heading);
	// Into the car's own frame: its right (cos, -sin), its nose (sin, cos).
	const lx = dx * c - dz * s;
	const lz = dx * s + dz * c;
	const ox = Math.max(Math.abs(lx) - car.hw, 0);
	const oz = Math.max(Math.abs(lz) - car.hd, 0);
	return Math.hypot(ox, oz);
}

/** The seat on the side of the car (x, z) stands (#1333): the driver's on DRIVER_SIDE, else the passenger's. */
export function seatSide(
	car: { x: number; z: number; heading: number },
	x: number,
	z: number
): CarSeat {
	// Across the car to its right (cos, -sin), as carDistance turns it.
	const lx = (x - car.x) * Math.cos(car.heading) - (z - car.z) * Math.sin(car.heading);
	return Math.sign(lx) === DRIVER_SIDE ? 'driver' : 'passenger';
}

/**
 * Each River City car's front seats and steering wheel (#2461), m in the car's
 * frame (`up` over the ground, `ahead` along the nose), read off the baked
 * models (core/drive/seatFit.test.ts holds the pose to the models themselves):
 * `cushion` the seat's top, `back` the rear edge of the cushion, where the
 * seat's back rises, and `wheel` the rim's centre. A car of no kind here takes
 * shares of its own size (`SEAT_SPOT`).
 */
export const CABINS: Readonly<
	Partial<
		Record<
			ItemRef,
			{
				readonly cushion: number;
				readonly back: number;
				readonly wheel: { readonly up: number; readonly ahead: number };
			}
		>
	>
> = {
	'rivercars/hatch': { cushion: 0.365, back: -0.25, wheel: { up: 0.676, ahead: 0.28 } },
	'rivercars/ev': { cushion: 0.362, back: -0.085, wheel: { up: 0.673, ahead: 0.455 } },
	'rivercars/classic': { cushion: 0.385, back: -0.285, wheel: { up: 0.695, ahead: 0.155 } },
	'rivercars/sedan': { cushion: 0.373, back: -0.145, wheel: { up: 0.683, ahead: 0.405 } },
	'rivercars/taxi': { cushion: 0.373, back: -0.145, wheel: { up: 0.683, ahead: 0.405 } },
	'rivercars/van': { cushion: 0.441, back: 0.58, wheel: { up: 0.751, ahead: 1.03 } }
};

/**
 * How the seated pose fits a `CABINS` seat (m): the seats' middle out from the
 * car's, the pose's floor under the cushion, and the hips ahead of the
 * cushion's rear edge, so the suit's back clears the seat's.
 */
export const SEAT_FIT = { across: 0.33, floor: 0.148, hips: 0.23 } as const;

/** seatSpot's shares of the half-width, height and half-length of a car `CABINS` does not know. */
export const SEAT_SPOT = { across: 0.3, floor: 0.15, back: 0.08 } as const;

/**
 * Where the pilot sits in the car (#1333), in its frame from where it stands
 * (m: `right` across, `up` to the floor the seated pose rests on, `ahead`
 * along the nose to the hips), and the steering wheel's centre from there
 * (#2461), for the driver's hands: on the cushion, clear of the seat's back
 * (`CABINS`).
 */
export function seatSpot(
	car: Pick<ParkedCar, 'hw' | 'hd' | 'h'> & Partial<Pick<ParkedCar, 'item' | 'cls'>>,
	seat: CarSeat
): {
	right: number;
	up: number;
	ahead: number;
	wheel?: { readonly up: number; readonly ahead: number };
	/** In a saddle (#2894), the hips this far over the road (m): the pose is the rider's, its floor the road. */
	astride?: number;
} {
	if (car.cls === 'cyclone') {
		const { hips, ahead, bars } = CYCLONE_SADDLE;
		return { right: 0, up: 0, ahead, wheel: bars, astride: hips };
	}
	const side = seat === 'driver' ? DRIVER_SIDE : -DRIVER_SIDE;
	const cabin = car.item && CABINS[shut(car.item)];
	if (!cabin)
		return {
			right: side * car.hw * SEAT_SPOT.across,
			up: car.h * SEAT_SPOT.floor,
			ahead: -car.hd * SEAT_SPOT.back
		};
	const up = cabin.cushion - SEAT_FIT.floor;
	const ahead = cabin.back + SEAT_FIT.hips;
	return {
		right: side * SEAT_FIT.across,
		up,
		ahead,
		wheel: { up: cabin.wheel.up - up, ahead: cabin.wheel.ahead - ahead }
	};
}

/**
 * How a car's body stands over where it is: the ground's tilt under its wheels
 * (#2331) with the springs' lean (#1342) on top. The low side's drop is
 * halved, so neither side's wheels leave the road; only the springs' lean lifts
 * it, as the ground's tilt turns it about the wheels' plane. The car and
 * whoever sits in it are drawn by this (#2461).
 */
export function bodyTilt(
	car: Pick<Drive, 'roll' | 'pitch' | 'wheelie'> & { readonly tilt?: CarTilt | undefined },
	size: { readonly hw: number; readonly hd: number }
): CarTilt {
	return {
		pitch: car.pitch + (car.tilt?.pitch ?? 0),
		roll: car.roll + (car.tilt?.roll ?? 0),
		lift:
			(car.tilt?.lift ?? 0) +
			(size.hw * Math.abs(Math.sin(car.roll)) + size.hd * Math.abs(Math.sin(car.pitch))) / 2,
		...(car.wheelie ? { wheelie: car.wheelie } : {})
	};
}

/**
 * The driven car as its body is drawn between two steps (#2676), `alpha` of the
 * way from `before`: the ground's tilt and the springs' lean eased as its place
 * is (onfoot/lerp `lerpPilot`). Up a ramp the car's `y` climbs a stair at a time
 * and its lift takes each stair back off, so easing one alone shakes the car.
 * Just got into, it stands as it is.
 */
export function bodyBetween(before: Drive | null | undefined, after: Drive, alpha: number): Drive {
	if (!before || before.id !== after.id) return after;
	const a = clamp(alpha, 0, 1);
	const mix = (p: number, q: number) => p + (q - p) * a;
	const was = before.tilt ?? LEVEL,
		now = after.tilt ?? LEVEL;
	return {
		...after,
		roll: mix(before.roll, after.roll),
		pitch: mix(before.pitch, after.pitch),
		tilt: {
			pitch: mix(was.pitch, now.pitch),
			roll: mix(was.roll, now.roll),
			lift: mix(was.lift, now.lift)
		},
		...(before.wheelie || after.wheelie
			? { wheelie: mix(before.wheelie ?? 0, after.wheelie ?? 0) }
			: {}),
		// How far through its change (#3298): at twice the speed, a step of it shows.
		...(after.armour
			? { armour: { ...after.armour, k: mix(before.armour?.k ?? 0, after.armour.k) } }
			: {})
	};
}

/** A car as it stands now: where it was parked, or where it was left. */
export function carNow(
	car: ParkedCar,
	moved: readonly MovedCar[] | undefined
): ParkedCar &
	CarFire & {
		readonly health: number | null;
		readonly dead: boolean;
		readonly tilt?: CarTilt;
	} & Pick<MovedCar, 'drivenBy' | 'seatFree' | 'speed' | 'loadedAt' | 'loose'> {
	const m = moved?.find((c) => c.id === car.id);
	if (!m) return { ...car, health: null, dead: false };
	return {
		...car,
		x: m.x,
		y: m.y,
		z: m.z,
		heading: m.heading,
		health: m.health,
		dead: m.dead,
		doorOpen: m.doorOpen ?? false,
		...(m.tilt ? { tilt: m.tilt } : {}),
		...(m.drivenBy !== undefined ? { drivenBy: m.drivenBy } : {}),
		...(m.seatFree ? { seatFree: m.seatFree } : {}),
		...(m.speed ? { speed: m.speed } : {}),
		...(m.loadedAt !== undefined ? { loadedAt: m.loadedAt } : {}),
		...(m.loose ? { loose: m.loose } : {}),
		...fireOf(m)
	};
}

/** What the pilot could get into: the nearest car in reach, about level with their feet. */
export interface CarOffer {
	readonly car: ParkedCar;
	/** It will start (whole, or moved and alive), or not (dented, or died). */
	readonly runs: boolean;
	/** Whole, but seized (#2893): it takes the pilot in and never starts. */
	readonly seized?: true;
	/** The seat on the side the pilot stands (#1333), or the one free in another player's car (#2490). Absent reads as the driver's. */
	readonly seat?: CarSeat;
}

/** How high over their feet (m) the pilot reaches for a car: over a window's sill and under its head. */
const REACH_UP = 1.3;
/** Along a car's side from its nearest point (m): a door jamb or a post before one spot leaves the next in reach. */
const REACH_ALONG = [0, -0.4, 0.4, -0.8, 0.8, -1.2, 1.2] as const;

/**
 * Whether the pilot can get at `car` from where they stand (#3563): a straight
 * line, level with their chest or down to a lower roof, that meets nothing
 * solid on its way to some part of its near side within `reach`.
 */
function canReach(car: ParkedCar, pilot: Pilot, world: FootSurroundings, reach: number): boolean {
	const { x, y, z } = pilot.position;
	const c = Math.cos(car.heading),
		s = Math.sin(car.heading);
	// In the car's own frame, as `carDistance`.
	const px = (x - car.x) * c - (z - car.z) * s;
	const pz = (x - car.x) * s + (z - car.z) * c;
	const from = { x, y: y + REACH_UP, z };
	const dy = Math.min(from.y, car.y + car.h) - from.y;
	// Its own box is no obstacle to itself.
	const street = withoutCars(world, [car]);
	const clear = (ax: number, az: number): boolean => {
		const lx = clamp(px + ax, -car.hw, car.hw) - px;
		const lz = clamp(pz + az, -car.hd, car.hd) - pz;
		const flat = Math.hypot(lx, lz);
		if (flat < 1e-6) return true;
		if (flat > reach) return false;
		const dx = lx * c + lz * s,
			dz = lz * c - lx * s;
		const long = Math.hypot(flat, dy);
		// Asked for from halfway: by a wall, both ends are near enough that its building is its rooms, not its shell.
		const near = street.near(x + dx / 2, z + dz / 2, flat / 2, from.y + dy, from.y);
		// Sand is ground, never a wall (as onfoot/pilot `pushClear`).
		const walls = near.filter((b) => !b.gentle);
		return raycast(walls, from, { x: dx / long, y: dy / long, z: dz / long }, long) === null;
	};
	return REACH_ALONG.some((k) => clear(0, k) || (k !== 0 && clear(k, 0)));
}

/**
 * The car the pilot stands beside (#810), or null: the nearest within `reach`
 * of its side whose roof is above their feet and whose wheels are below their
 * head, with a way to it through `world` (#3563; absent, nothing is in the
 * way). A car gone from the street is never offered.
 */
export function carOffer(
	cars: readonly ParkedCar[],
	moved: readonly MovedCar[] | undefined,
	condition: (id: number) => CarCondition,
	pilot: Pilot,
	t: DriveTuning = DRIVE,
	world?: FootSurroundings
): CarOffer | null {
	const { x, y, z } = pilot.position;
	let best: CarOffer | null = null;
	let bestD = Infinity;
	// A cheap cull first: nothing further than a car's length plus the reach.
	const far = 4 + t.reach;
	for (const parked of cars) {
		const car = carNow(parked, moved);
		// Another player's (#2489): only the seat they left free (#2490), and only at a stop.
		if (car.drivenBy !== undefined && (!car.seatFree || (car.speed ?? 0) > GET_OUT_SPEED)) continue;
		// Rolling on with nobody on it (#3816): once it has stopped.
		if (car.loose) continue;
		if (Math.abs(car.x - x) > far || Math.abs(car.z - z) > far) continue;
		if (y > car.y + car.h || y + 1.75 < car.y) continue;
		const d = carDistance(car, x, z);
		if (d > t.reach || d >= bestD) continue;
		const was = car.health === null ? condition(car.id) : 'whole';
		if (was === 'gone' || was === 'burning') continue;
		if (world && !canReach(car, pilot, world, t.reach)) continue;
		bestD = d;
		const whole = was === 'whole' && !car.dead;
		best = {
			car: parked,
			runs: whole && !parked.seized,
			...(whole && parked.seized ? { seized: true as const } : {}),
			// A bike's one saddle is the driver's, from either side (#2894).
			seat: car.seatFree ?? (t.classes[car.cls].bike ? 'driver' : seatSide(car, x, z))
		};
	}
	return best;
}

/**
 * Into the car (#810): the drive starts where it stands, at rest, the pilot in
 * the seat on the side they got in (#1333), its door shut behind them.
 */
export function boardCar(
	offer: CarOffer,
	moved: readonly MovedCar[] | undefined,
	t: DriveTuning = DRIVE,
	/** The run's clock, for missiles still loading as it was left (#3275). */
	clock?: number
): Drive {
	const car = carNow(offer.car, moved);
	const reloadMs = clock === undefined ? 0 : (car.loadedAt ?? 0) - clock;
	const { armour } = t.classes[car.cls];
	return {
		id: car.id,
		cls: car.cls,
		x: car.x,
		y: car.y,
		z: car.z,
		heading: car.heading,
		health: car.health ?? t.classes[car.cls].health,
		dead: !offer.runs && !offer.seized,
		...(offer.seized ? { seized: true as const } : {}),
		doorOpen: false,
		// It sits as it was left (#2331).
		...(car.tilt ? { tilt: car.tilt } : {}),
		// A burning car keeps its fuse (#1853): getting in never relights it.
		...fireOf(car),
		...(armour && reloadMs > 0 ? { armour: stillLoading(reloadMs, armour) } : {}),
		vx: 0,
		vz: 0,
		vy: 0,
		steer: 0,
		seat: offer.seat ?? 'driver',
		// In beside another player at the wheel (#2490); a passenger alone holds no wheel to be carried by.
		...(car.drivenBy !== undefined && offer.seat === 'passenger' ? { drivenBy: car.drivenBy } : {}),
		roll: 0,
		pitch: 0,
		gas: 0,
		boost: 0
	};
}

/** A breakable street prop a driven car can run into (#1343): its id, item and where it stands. */
export interface StreetProp {
	readonly id: number;
	readonly item: ItemRef;
	readonly x: number;
	readonly y: number;
	readonly z: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
/** v moved toward 0 by `by`, never past it. */
const toward0 = (v: number, by: number) => (v > 0 ? Math.max(0, v - by) : Math.min(0, v + by));

/** The car's signed speed along its nose, m/s. */
export function forwardSpeed(d: Pick<Drive, 'vx' | 'vz' | 'heading'>): number {
	return d.vx * Math.sin(d.heading) + d.vz * Math.cos(d.heading);
}

/** What one drive step did, for the ear and the eye (render only reads). */
export interface DriveEvent {
	/** It hit something this hard (m/s into the wall); absent for nothing. */
	readonly bump?: number;
	/** It died this step: smoke, a sputter, a coast. */
	readonly died?: true;
	/** Sliding sideways this fast (m/s): the tyres' squeal. */
	readonly slide: number;
	/** That is the Cyclone's own slide (#3587, ./brakeSlide), heard as its tyres' own (#3450, ../audio/cycloneRide). */
	readonly loose?: true;
	/** Braking this step from this speed (m/s), the stick held against the roll: a hard one squeals. */
	readonly brake?: number;
	/** Pulled away this step: under throttle, past a walking pace from near a stop. The engine revs. */
	readonly rev?: true;
	/**
	 * The street props it broke this step (#1343), each where it stood and how
	 * fast the car ran into it: the street's breakables take each (`ram`).
	 */
	readonly smashed?: readonly CarSmash[];
	/** Into a wall fast enough to break the glass there (#1343): where it touched, and the ram's strength 0..1. */
	readonly ram?: { readonly at: Vec3; readonly speed: number; readonly strength: number };
	/** The cars it shoved this step (#1343): where they touched, how hard, and whether that killed the struck car. */
	readonly shoved?: readonly CarShove[];
	/**
	 * The solid bodies it ran into this step (#1510: the parked Veritech, an
	 * intruder), by the key the run gave each: where it touched and how fast
	 * it ran in (m/s). They stop it as a wall and never give way.
	 */
	readonly struck?: readonly BodyStrike[];
	/**
	 * Sliding along a wall, a parked car or a solid body this step (#2175):
	 * where the body touches it, the wall's face (`nx`, `nz`, out toward the
	 * car) and how fast it slides along that face (m/s). Absent once they part
	 * or the slide drops under SCRAPE_SLIDE. Metal sparks trail from it.
	 */
	readonly scrape?: DriveScrape;
	/** It is the Cyclone's armour skidding on its boots (#3372, ./skid): `scrape` is them on the ground. */
	readonly skid?: true;
	/** Came down onto the ground from the air or a drop this step, at this downward speed (m/s, #3450). */
	readonly landed?: number;
	/** A bike's front wheel set back down on the ground after a wheelie this step (#3450). */
	readonly wheelieDown?: true;
}

/** A car's side dragged along something (#2175): see DriveEvent `scrape`. */
export interface DriveScrape {
	readonly at: Vec3;
	readonly nx: number;
	readonly nz: number;
	/** The way the car slides along the face, a unit vector across the normal. */
	readonly ax: number;
	readonly az: number;
	readonly speed: number;
}

/** m/s along a face under which a car touching it is only leaning on it, not scraping (#2175). */
export const SCRAPE_SLIDE = 2;

/** A solid body a driven car meets (#1510): it never gives way, and the run harms it by the impact. */
export interface SolidBody {
	/** The run's name for it: 0 the parked machine, else 1 + its foe's index. */
	readonly key: number;
	readonly boxes: readonly Box[];
}

/** A solid body a driven car ran into (#1510). */
export interface BodyStrike {
	readonly key: number;
	readonly at: Vec3;
	readonly speed: number;
	/** At the smash speed or faster (CarImpacts `smash`): a spark and a clang where they met. */
	readonly hard?: true;
}

/** A prop a driven car broke (#1343). */
export interface CarSmash {
	readonly id: number;
	readonly at: Vec3;
	readonly speed: number;
	/** The ram's strength 0..1 (CarImpacts `full`). */
	readonly strength: number;
}

/** A car a driven car hit (#1343). */
export interface CarShove {
	readonly id: number;
	readonly at: Vec3;
	readonly speed: number;
	readonly died?: true;
}

/** A ram's strength (#1343): 0 at the threshold, 1 `full` m/s over it. */
export function ramStrength(speed: number, from: number, t: DriveTuning = DRIVE): number {
	return clamp((speed - from) / t.impacts.full, 0, 1);
}

/** `prop` broken by what runs into it at (vx, vz): struck from its side, half a metre back along its way, so it falls ahead of it. */
export function smashOf(
	prop: StreetProp,
	vx: number,
	vz: number,
	t: DriveTuning = DRIVE
): CarSmash {
	const speed = Math.hypot(vx, vz);
	const at = { x: prop.x - (vx / speed) * 0.5, y: prop.y, z: prop.z - (vz / speed) * 0.5 };
	return { id: prop.id, at, speed, strength: ramStrength(speed, t.impacts.smash, t) };
}

/** m/s under the speed the throttle asks for that is holding it, not gaining: no exhaust (#1334). */
export const CRUISE = 0.25;

/** A walking pace, m/s: pulling away from below it under throttle revs the engine (DriveEvent `rev`). */
export const PULL_AWAY = 1;

/** Lateral acceleration (m/s²) at which the roll is about two thirds of its most: a brisk corner. */
export const LEAN_LATERAL = 16;
/** Braking or accelerating (m/s²) at which the pitch is about two thirds of its most. */
export const LEAN_LONG = 12;

/**
 * The body's lean one fixed step on (#1342): toward a roll out of the turn
 * from the lateral acceleration (speed times turn rate, + to the right) and a
 * pitch from the change of speed along the nose (+ speeding up, which lifts
 * the nose), each eased in at the class's rate and capped, smoothly, at its
 * most. Straight and steady, it settles back to level.
 */
export function leanStep(
	lean: { roll: number; pitch: number },
	lateral: number,
	along: number,
	k: Pick<CarHandling, 'lean'>,
	dt: number
): { roll: number; pitch: number } {
	const roll = k.lean.roll * Math.tanh(lateral / LEAN_LATERAL);
	const pitch = -k.lean.pitch * Math.tanh(along / LEAN_LONG);
	const ease = 1 - Math.exp(-k.lean.rate * dt);
	const settle = (v: number) => (Math.abs(v) < 1e-6 ? 0 : v);
	return {
		roll: settle(lean.roll + (roll - lean.roll) * ease),
		pitch: settle(lean.pitch + (pitch - lean.pitch) * ease)
	};
}

/** The two circles the car's body is pushed out of walls as (front and back), along its length. */
function bodyCircles(x: number, z: number, heading: number, hw: number, hd: number) {
	const off = Math.max(hd - hw, 0);
	const fx = Math.sin(heading) * off,
		fz = Math.cos(heading) * off;
	return [
		{ x: x + fx, z: z + fz },
		{ x: x - fx, z: z - fz }
	];
}

/**
 * The furthest the Cyclone goes between two looks at what is in its way (m,
 * #2894): at 200 km/h a fixed step is 0.9 m, further than a post is thick.
 */
const RIDE_STRIDE = 0.25;

/**
 * One fixed step of the driven car or the Cyclone. A car's is one move
 * (`stepOnce`); the Cyclone's is as many short ones as its speed asks for,
 * told as one: nothing it meets is ever stepped over.
 */
export function stepDrive(
	d: Drive,
	car: Pick<ParkedCar, 'hw' | 'hd' | 'h' | 'topScale'>,
	intent: FootIntent,
	world: FootSurroundings,
	dtMs: number,
	t: DriveTuning = DRIVE,
	fence: DriveFence | null = null,
	street: DriveStreet = {}
): { drive: Drive; event: DriveEvent } {
	const far = (Math.hypot(d.vx, d.vz) * dtMs) / 1000;
	const n = t.classes[d.cls].bike ? Math.max(1, Math.ceil(far / RIDE_STRIDE)) : 1;
	let out = stepOnce(d, car, intent, world, dtMs / n, t, fence, street);
	for (let i = 1; i < n; i++) {
		const smashed = new Set([
			...(street.smashed ?? []),
			...(out.event.smashed ?? []).map((s) => s.id)
		]);
		const next = stepOnce(out.drive, car, intent, world, dtMs / n, t, fence, {
			...street,
			smashed
		});
		out = { drive: next.drive, event: bothEvents(out.event, next.event) };
	}
	return out;
}

/** Downward speed (m/s) a vehicle must land at off a drop to emit `landed` (#3450), filtering tiny kerb/slope ticks. */
export const LAND_MIN = 2.5;
/** Front-wheel angle (rad) below which a falling wheelie is heard setting back down on the road (#3450). */
export const WHEELIE_TOUCHDOWN = 0.03;

/** Two short moves' events as one step's: the hardest of each, and everything either broke or struck. */
function bothEvents(a: DriveEvent, b: DriveEvent): DriveEvent {
	const bump = Math.max(a.bump ?? 0, b.bump ?? 0);
	const brake = Math.max(a.brake ?? 0, b.brake ?? 0);
	const landed = Math.max(a.landed ?? 0, b.landed ?? 0);
	const smashed = [...(a.smashed ?? []), ...(b.smashed ?? [])];
	const ram = (b.ram?.speed ?? 0) > (a.ram?.speed ?? 0) ? b.ram : a.ram;
	const scrape = b.scrape ?? a.scrape;
	// One blow a body, the first: the rest of the step only leans on it.
	const struck = [...(a.struck ?? [])];
	for (const s of b.struck ?? []) if (!struck.some((o) => o.key === s.key)) struck.push(s);
	return {
		slide: Math.max(a.slide, b.slide),
		...(bump ? { bump } : {}),
		...(a.died || b.died ? { died: true } : {}),
		...(brake ? { brake } : {}),
		...(a.rev || b.rev ? { rev: true } : {}),
		...(smashed.length ? { smashed } : {}),
		...(ram ? { ram } : {}),
		...(struck.length ? { struck } : {}),
		...(scrape ? { scrape } : {}),
		...(landed ? { landed } : {}),
		...(a.wheelieDown || b.wheelieDown ? { wheelieDown: true as const } : {}),
		...(a.loose || b.loose ? { loose: true } : {})
	};
}

/** A sliding Cyclone's end further into something than this (m) had no room to swing there (#3587). */
const SNUG = 0.02;

/** How many looks at the ground `climbed` takes from the middle out to a wheel, under 0.25 m apart. */
const CLIMB_LOOKS = 4;
/** And by a heap of rubble (#3827), whose slabs are steep: near enough that their run-out comes up under a kerb a look. */
const HEAP_LOOKS = 8;

/** The floor under `to`, reached along the ground from `from`, no step of the way higher than `kerb` (#2894). */
function climbed(
	under: (x: number, y: number, z: number) => number,
	from: Vec3,
	to: { readonly x: number; readonly z: number },
	kerb: number,
	looks = CLIMB_LOOKS
): number {
	let y = from.y;
	for (let i = 1; i <= looks; i++) {
		const k = i / looks;
		const floor = under(from.x + (to.x - from.x) * k, y + kerb, from.z + (to.z - from.z) * k);
		if (Number.isFinite(floor)) y = floor;
	}
	return y;
}

/** What of the street a driven car meets beside its walls (`stepDrive`). */
export interface DriveStreet {
	/** The breakable props by their boxes in `world` (#1343). */
	readonly props?: ReadonlyMap<Box, StreetProp> | null;
	/** The ones broken already: no longer in the way. */
	readonly smashed?: ReadonlySet<number> | null;
	/**
	 * The solid bodies in its way (#1510): the parked Veritech's fitted
	 * solids, the intruders' bodies. Walls to it, never shoved, each
	 * strike reported by its key.
	 */
	readonly bodies?: readonly SolidBody[] | null;
}

/**
 * One move of the car (#810). The Accelerate button is its throttle (#3294,
 * `pedals`); the on-foot stick back is the brake (reverse once stopped), left
 * and right the wheel. Walls and anything taller than a kerb push it aside along their
 * face, and slow it by the speed it had into them; a hard one hurts it. A dead
 * car takes no throttle and coasts to a stop; from the passenger's seat
 * (#1333) nobody is at the wheel, so it takes neither and rolls to rest.
 */
function stepOnce(
	d: Drive,
	car: Pick<ParkedCar, 'hw' | 'hd' | 'h' | 'topScale'>,
	intent: FootIntent,
	world: FootSurroundings,
	dtMs: number,
	t: DriveTuning,
	fence: DriveFence | null,
	street: DriveStreet
): { drive: Drive; event: DriveEvent } {
	const dt = dtMs / 1000;
	const k = t.classes[d.cls];
	const off = !engineOn(d);
	// In the air (#3267) the wheels touch nothing: no pull, no brake, no steering, no grip, till it lands.
	const air = !!d.air;
	// Folding out of its armour (#3827) it runs on as its legs had it: at that speed, the way it went,
	// its nose coming round to that. More bike than not, its rider has the bars and the pedals again.
	const folding = !d.dead && foldingAway(d.armour);
	const carried = folding && !air && holdsWheels(d.armour);
	const free = air || carried;
	// Dry (#2897), its rider still has the bars and the brake; only the engine is gone.
	const braking = d.dry && intent.forward < 0 && forwardSpeed(d) > 0.5;
	const lifts = k.bike && t.wheelie;
	const asked = pedals(intent, t, !!lifts);
	const pedal = off ? (braking ? Math.max(-1, intent.forward) : 0) : asked.pedal;
	const throttle = free ? 0 : pedal;
	// The brake slide (#3587): its back wheel loose, or let go and gripping again. In the air it waits.
	const able = (!off || !!d.dry) && !inArmour(d) && !((d.wheelie ?? 0) > 0);
	const slide =
		!k.bike || !t.slide
			? undefined
			: air
				? d.slide
				: slideNow(d.slide, intent, forwardSpeed(d), able, t.slide);
	const loose = !!slide && !slide.grips && !air;
	const grips = !!slide?.grips && !air;
	// Sliding, a round stick's corner is the bars all the way over; let go, they are straight.
	const want = off && !d.dry ? 0 : loose ? slide.side : clamp(intent.right, -1, 1);
	const bars = d.slide && !loose && !air ? 0 : d.steer;
	const steer = grips ? 0 : bars + (want - bars) * Math.min(1, dt * 8);
	// Flooring it (#1393): the engine running.
	const boost = boostStep(d.boost, asked.floored && !off, dt, t);
	// The roof car (#1857) runs faster than its class: its top, boosted or not, by its scale.
	const { top, accel } = boosted({ ...k, top: k.top * (car.topScale ?? 1) }, boost, t);
	const sin = Math.sin(d.heading),
		cos = Math.cos(d.heading);
	// Along the nose, and across it to the right (cos, -sin).
	let vf = d.vx * sin + d.vz * cos;
	let vr = d.vx * cos - d.vz * sin;
	const rolled = vf;
	if (loose) {
		// It goes on the way it was going, whichever way it points: no engine, no brake, no grip.
		const speed = Math.hypot(vf, vr);
		const kept = speed > 0 ? slideSpeed(speed, dt, t.slide!) / speed : 0;
		vf *= kept;
		vr *= kept;
	} else if (grips) vf = toward0(vf, k.brake * dt);
	else if (throttle > 0.05) {
		if (vf < -0.5) vf = Math.min(0, vf + k.brake * throttle * dt);
		else if (vf <= top * throttle) vf = Math.min(top * throttle, vf + accel * throttle * dt);
		else vf = toward0(vf, k.drag * dt);
	} else if (throttle < -0.05) {
		if (vf > 0.5) vf = Math.max(0, vf + k.brake * throttle * dt);
		else if (vf > k.reverse * throttle)
			vf = Math.max(k.reverse * throttle, vf + k.accel * throttle * dt);
		else vf = toward0(vf, k.drag * dt);
	} else if (!air && !folding) vf = toward0(vf, (d.dead || d.seized ? t.deadDrag : k.drag) * dt);
	// Braking: the stick against the way it rolls. Pulling away: past PULL_AWAY from below it.
	const brake =
		!loose && ((throttle > 0.05 && rolled < -0.5) || (throttle < -0.05 && rolled > 0.5))
			? Math.abs(rolled)
			: 0;
	// Kicking the boost in (#1393) revs it too: the same roar, the foot to the floor. On the button
	// (#3294) every start is floored, and pulling away is the one roar.
	const rev =
		(throttle > 0.05 && rolled < PULL_AWAY && vf >= PULL_AWAY) ||
		(boost > 0 && !(d.boost > 0) && !air && (!t.gasButton || rolled >= PULL_AWAY));
	// The engine pulling (#1334): the throttle gaining speed the way it points, not
	// braking, and not holding a speed it has reached (CRUISE under it is holding).
	const gas =
		!loose &&
		((throttle > 0.05 && rolled >= -0.5 && rolled < top * throttle - CRUISE) ||
			(throttle < -0.05 && rolled <= 0.5 && rolled > k.reverse * throttle + CRUISE))
			? Math.abs(throttle)
			: 0;
	// A wheel up (#3235): the front pulled up on the throttle, the back light under the brake.
	// Not while it is still folding out of its armour.
	const pulls = !air && !off && asked.floored && !d.armour?.k;
	const hands = {
		gas: pulls,
		pull: pulls ? pulledBack(intent.forward) : 0,
		brake: loose ? 0 : pulledBack(throttle)
	};
	const wheelie = lifts ? wheelieStep(d.wheelie ?? 0, hands, rolled, dt, lifts) : 0;
	// The slide dies at the grip's rate: a quick flick round a corner slides a little.
	if (!free && !loose) vr *= Math.exp(-k.grip * dt);
	// The wheel turns the car only as it rolls, a little less at the top of its speed.
	const lost = (k.turnLoss ?? TURN_LOSS) * clamp(Math.abs(vf) / k.top, 0, 1);
	const roll = clamp(Math.abs(vf) / 5, 0, 1) * (1 - lost);
	const yawRate = free || loose || grips ? 0 : steer * k.turn * roll * Math.sign(vf);
	const going = Math.hypot(vf, vr);
	let swung = loose ? slideTurn(slide, steer, going, dt, t.slide!) : 0;
	let heading = d.heading + yawRate * dt + swung + (folding && free ? foldTurn(d, dt) : 0);
	// The springs (#1342): read from the turn and the throttle, never the walls' shove.
	// Sliding (#3587), it leans in to the way it turns, off the way it goes, until it has stopped.
	const lean =
		dt > 0
			? loose
				? leanStep(d, slide.side * going * t.slide!.turn, 0, k, dt)
				: leanStep(d, vf * yawRate, (vf - rolled) / dt, k, dt)
			: d;
	// The velocity in the old frame: next step reads it against the turned nose, which is the slide.
	let vx = free ? d.vx : sin * vf + cos * vr;
	let vz = free ? d.vz : cos * vf - sin * vr;
	let x = d.x + vx * dt;
	let z = d.z + vz * dt;
	// Walls, posts, parked cars: whatever stands taller than a kerb, the body pushed out of it.
	const radius = car.hw;
	// Folding out of its armour, it is only as long yet as the fold has made it (#4450).
	const hd = reachesOut(d.armour, car.hd, k.armour);
	const circles = bodyCircles(x, z, heading, car.hw, hd);
	// The street's light props (#1343): run into fast enough, broken and driven through.
	const reach = Math.max(car.hd + 2, SLOPE_REACH);
	const near = world.near(x, z, reach, d.y - SLOPE_DROP, d.y + car.h + 1);
	const smashed: CarSmash[] = [];
	let keeps = 1;
	const boxes = street.props
		? near.filter((b) => {
				const prop = street.props!.get(b);
				if (!prop) return true;
				if (street.smashed?.has(prop.id)) return false;
				// Heading into it at all, at the car's speed: clipped going fast, a bin still goes.
				const into = intoBox(b, circles, vx, vz, d.y + t.kerb, d.y + car.h, radius);
				const speed = Math.hypot(vx, vz);
				// The Cyclone rides a fence down from its end too (#3821), where nothing pushes back.
				const light = k.bike && isTrampled(prop.item);
				if (into === null || (into <= 0 && !light) || speed < t.impacts.smash) return true;
				smashed.push(smashOf(prop, vx, vz, t));
				keeps *= light ? t.impacts.trampleKeep : t.impacts.smashKeep;
				return false;
			})
		: near;
	if (smashed.length) {
		vx *= keeps;
		vz *= keeps;
		x = d.x + vx * dt;
		z = d.z + vz * dt;
		const again = bodyCircles(x, z, heading, car.hw, hd);
		circles[0] = again[0]!;
		circles[1] = again[1]!;
	}
	// The solid bodies (#1510): how fast it runs into each, before the push takes it out of them.
	const struck: BodyStrike[] = [];
	for (const body of street.bodies ?? []) {
		let into = 0;
		for (const b of body.boxes)
			into = Math.max(into, intoBox(b, circles, vx, vz, d.y + t.kerb, d.y + car.h, radius) ?? 0);
		if (into <= 0) continue;
		const nose = { x: Math.sin(heading), z: Math.cos(heading) };
		struck.push({
			key: body.key,
			at: { x: x + nose.x * car.hd, y: d.y + car.h * 0.5, z: z + nose.z * car.hd },
			speed: into,
			...(into >= t.impacts.smash ? { hard: true as const } : {})
		});
	}
	// Walls to it: it stops against them by the walls' own rule, and they never give way.
	const bodyBoxes = street.bodies?.length ? street.bodies.flatMap((b) => b.boxes) : [];
	const walls = bodyBoxes.length ? [...boxes, ...bodyBoxes] : boxes;
	// Narrow upright posts and tree trunks (#4576): swept corner clips glance past instead of
	// stopping dead on a corner. Parked Veritech/foes (`bodyBoxes`) and the Cyclone stay as they are.
	const posts: Box[] = [];
	const solidWalls =
		!k.bike && t.carClip
			? [
					...boxes.filter((b) => {
						if (isPostBox(b, d.y + t.kerb, d.y + car.h)) {
							posts.push(b);
							return false;
						}
						return true;
					}),
					...bodyBoxes
				]
			: walls;
	// To the Cyclone a heap of rubble is a ramp, over the slabs in it too (#3827).
	const heaps = k.bike ? heapsIn(walls) : [];
	const looks = heaps.length ? HEAP_LOOKS : CLIMB_LOOKS;
	const rideOn = (ux: number, uy: number, uz: number) =>
		heaps.length ? rideFloor(walls, heaps, ux, uy, uz) : floorBelow(walls, ux, uy, uz);
	// Streets and sidewalks only (drive/fence): a lawn, a stair, a lobby, kept off as softly as a kerb.
	const fenced = fence?.near(x, z, car.hd + 2, d.y - 1, d.y + car.h + 1) ?? [];
	// Knocked onto a lawn before it was boarded (#3325), it drives off it.
	const room = lawnRoom(
		fenced,
		fence?.lawns,
		bodyCircles(d.x, d.z, d.heading, car.hw, hd),
		d.y + t.kerb,
		d.y + car.h,
		radius,
		Math.hypot(vx, vz) * dt
	);
	const kept = room.size ? fenced.filter((b) => !room.has(b)) : fenced;
	let bump: number | undefined;
	let ram: DriveEvent['ram'];
	let scrape: DriveScrape | undefined;
	let health = d.health;
	// Resolve swept corner clips on posts and trees before building walls (#4576),
	// so glancing off a post can never push the car into an adjacent wall or fence.
	if (posts.length) {
		const a0 = rectOf(d.x, d.z, d.heading, car.hw, hd);
		let movedByPost = false;
		const hits = posts
			.map((b) => {
				const rect = rectOf(b.center.x, b.center.z, boxYaw(b), b.half.x, b.half.z);
				return { rect, hit: sweptClip(a0, rectOf(x, z, heading, car.hw, hd), rect, vx, vz) };
			})
			.sort((p, q) => (p.hit?.tau ?? 2) - (q.hit?.tau ?? 2));
		for (const { rect: postRect, hit } of hits) {
			if (hit) {
				const vEntry = -(vx * hit.nEntry.x + vz * hit.nEntry.z);
				const vSide = -(vx * hit.nSide.x + vz * hit.nSide.z);
				if (vEntry <= 0) continue;
				const isClip = hit.u < 1 && vSide < vEntry;
				const s = isClip ? clipSeverity(hit.u) : 1;
				const c = Math.sqrt(Math.max(0, 1 - s * s));
				const rawX = isClip ? c * hit.nSide.x + s * hit.nEntry.x : hit.nEntry.x;
				const rawZ = isClip ? c * hit.nSide.z + s * hit.nEntry.z : hit.nEntry.z;
				const rawLen = Math.hypot(rawX, rawZ) || 1;
				const nx = rawX / rawLen;
				const nz = rawZ / rawLen;
				const into = -(vx * nx + vz * nz);
				if (into > 0) {
					vx += nx * into * 1.2;
					vz += nz * into * 1.2;
					const keep = 1 - Math.min(0.5, 0.04 * into);
					vx *= keep;
					vz *= keep;
					bump = Math.max(bump ?? 0, into);
					if (vEntry > t.crash) health -= ((vEntry - t.crash) / CAR_CLIP.crashSpan) * s;
					if (into >= t.impacts.glass && !struck.length)
						ram = {
							at: { x: hit.p.x, y: d.y + car.h * 0.6, z: hit.p.z },
							speed: into,
							strength: ramStrength(into, t.impacts.glass, t)
						};
				}
				const rem = (1 - hit.tau) * dt;
				x = hit.hitX + vx * rem;
				z = hit.hitZ + vz * rem;
				const postA = rectOf(x, z, heading, car.hw, hd);
				if (overlap(postA, postRect)) {
					const tx = hit.nSide.x,
						tz = hit.nSide.z;
					const sideDepth =
						extent(postA, tx, tz) +
						extent(postRect, tx, tz) -
						Math.abs((x - postRect.x) * tx + (z - postRect.z) * tz);
					const entryDepth =
						extent(postA, hit.nEntry.x, hit.nEntry.z) +
						extent(postRect, hit.nEntry.x, hit.nEntry.z) -
						Math.abs((x - postRect.x) * hit.nEntry.x + (z - postRect.z) * hit.nEntry.z);
					const sepSide = isClip && vx * hit.nEntry.x + vz * hit.nEntry.z < 0;
					if (sepSide && sideDepth > 0) {
						x += hit.nSide.x * sideDepth;
						z += hit.nSide.z * sideDepth;
					} else if (entryDepth > 0) {
						x += hit.nEntry.x * entryDepth;
						z += hit.nEntry.z * entryDepth;
					}
				}
				const into2 = vx * nx + vz * nz;
				const sx = vx - nx * into2,
					sz = vz - nz * into2;
				const slide = Math.hypot(sx, sz);
				if (slide >= SCRAPE_SLIDE)
					scrape = {
						at: { x: hit.p.x, y: d.y + car.h * 0.35, z: hit.p.z },
						nx,
						nz,
						ax: sx / slide,
						az: sz / slide,
						speed: slide
					};
				const nose = { x: Math.sin(heading), z: Math.cos(heading) };
				const side = nose.x * -nz + nose.z * nx >= 0 ? 1 : -1;
				const along = Math.atan2(-nz * side, nx * side);
				const off = Math.atan2(Math.sin(along - heading), Math.cos(along - heading));
				if (Math.abs(off) < Math.PI / 2 && !loose) heading += off * Math.min(1, dt * 4);
				movedByPost = true;
			} else {
				const curA = rectOf(x, z, heading, car.hw, hd);
				const o = overlap(curA, postRect);
				if (!o) continue;
				const into = -(vx * o.nx + vz * o.nz);
				if (into > 0) {
					vx += o.nx * into * 1.2;
					vz += o.nz * into * 1.2;
					const keep = 1 - Math.min(0.5, 0.04 * into);
					vx *= keep;
					vz *= keep;
					bump = Math.max(bump ?? 0, into);
					if (into > t.crash) health -= (into - t.crash) / CAR_CLIP.crashSpan;
				}
				x += o.nx * o.depth;
				z += o.nz * o.depth;
				const into2 = vx * o.nx + vz * o.nz;
				const sx = vx - o.nx * into2,
					sz = vz - o.nz * into2;
				const slide = Math.hypot(sx, sz);
				if (slide >= SCRAPE_SLIDE)
					scrape = {
						at: {
							x: postRect.x + o.nx * extent(postRect, o.nx, o.nz),
							y: d.y + car.h * 0.35,
							z: postRect.z + o.nz * extent(postRect, o.nx, o.nz)
						},
						nx: o.nx,
						nz: o.nz,
						ax: sx / slide,
						az: sz / slide,
						speed: slide
					};
				movedByPost = true;
			}
		}
		if (movedByPost) {
			const again = bodyCircles(x, z, heading, car.hw, hd);
			circles[0] = again[0]!;
			circles[1] = again[1]!;
		}
	}
	let px = 0,
		pz = 0;
	let walled = false;
	const atRest = folding && foldsAtRest({ vx, vz });
	let wedged = 0;
	// Where the body touched a wall: the circle's edge toward it.
	let touch: { x: number; z: number } | null = null;
	for (const c of circles) {
		const was = { x: c.x, z: c.z };
		// A kerb over each end's own floor (#2410): up a 1:6 ramp a long car's nose
		// meets the slope more than a kerb over the floor under its middle, which
		// read as a wall at every few metres and wrecked it. Never under the middle's.
		// The Cyclone's is climbed to a step at a time (#2894): up a steep heap of rubble.
		const own = k.bike
			? climbed(rideOn, { x, y: d.y, z }, c, t.kerb, looks)
			: floorBelow(walls, c.x, d.y + t.kerb, c.z);
		pushClear(solidWalls, c, Math.max(d.y, own) + t.kerb, d.y + car.h, radius);
		const wx = c.x - was.x,
			wz = c.z - was.z;
		const wl = Math.hypot(wx, wz);
		if (wl > 1e-6) {
			walled = true;
			if (!touch || wl > Math.hypot(px, pz))
				touch = { x: c.x - (wx / wl) * radius, z: c.z - (wz / wl) * radius };
		}
		if (kept.length) pushClear(kept, c, d.y + t.kerb, d.y + car.h, radius);
		for (const [b, r] of room) if (r > 0) pushClear([b], c, d.y + t.kerb, d.y + car.h, r);
		const ox = c.x - was.x,
			oz = c.z - was.z;
		// Folded at rest where there is no room for its length (#4450): between the two, and round to lie along them.
		if (atRest && ox * px + oz * pz < -1e-12) {
			wedged = wedgedTurn(heading, ox, oz, dt);
			px += ox;
			pz += oz;
		} else if (ox * ox + oz * oz > px * px + pz * pz) {
			px = ox;
			pz = oz;
		}
	}
	heading += wedged;
	const push = Math.hypot(px, pz);
	if (push > 1e-6) {
		x += px;
		z += pz;
		const nx = px / push,
			nz = pz / push;
		const into = -(vx * nx + vz * nz);
		if (into > 0) {
			// Off the wall's face with a little bounce, and slowed along it: forgiving, never a dead stop.
			// A fence is no wall: stopped at its edge, no bounce, no bump, no harm.
			const back = walled ? 1.2 : 1;
			vx += nx * into * back;
			vz += nz * into * back;
			if (walled) {
				const kept = 1 - Math.min(0.5, 0.04 * into);
				vx *= kept;
				vz *= kept;
				bump = Math.max(bump ?? 0, into);
				// Running into a parked Veritech or enemy (`struck.length`) keeps the old crash rule (#4576).
				const span = t.carClip && !struck.length ? CAR_CLIP.crashSpan : t.crash;
				if (into > t.crash && !k.bike) health -= (into - t.crash) / span;
				// Hard into a wall (#1343): the shop window it meets breaks, a pane or two.
				// A body it struck (#1510) is no shop window.
				if (touch && into >= t.impacts.glass && !struck.length)
					ram = {
						at: { x: touch.x, y: d.y + car.h * 0.6, z: touch.z },
						speed: into,
						strength: ramStrength(into, t.impacts.glass, t)
					};
			}
		}
		// Sliding along the face (#2175): what is left of the speed once the push took the part into it.
		if (walled && touch) {
			const into2 = vx * nx + vz * nz;
			const sx = vx - nx * into2,
				sz = vz - nz * into2;
			const slide = Math.hypot(sx, sz);
			if (slide >= SCRAPE_SLIDE)
				scrape = {
					at: { x: touch.x, y: d.y + car.h * 0.35, z: touch.z },
					nx,
					nz,
					ax: sx / slide,
					az: sz / slide,
					speed: slide
				};
		}
		// Forgiving (#413): scraping a wall swings the nose round along its face.
		const nose = { x: Math.sin(heading), z: Math.cos(heading) };
		const side = nose.x * -nz + nose.z * nx >= 0 ? 1 : -1;
		const along = Math.atan2(-nz * side, nx * side);
		const off = Math.atan2(Math.sin(along - heading), Math.cos(along - heading));
		// Let out of a wall as it folds at rest (#4450), it scrapes nothing: its rider's view stays put.
		if (Math.abs(off) < Math.PI / 2 && !loose && !atRest) heading += off * Math.min(1, dt * 4);
	}
	// No room to swing there (#3587): one end pushed clear puts the other into something. It stops where it stood (#3703).
	if (swung && walled) {
		const into = bodyCircles(x, z, heading, car.hw, hd).some((c) => {
			const was = { x: c.x, z: c.z };
			const own = climbed(rideOn, { x, y: d.y, z }, c, t.kerb, looks);
			pushClear(walls, c, Math.max(d.y, own) + t.kerb, d.y + car.h, radius);
			return Math.hypot(c.x - was.x, c.z - was.z) > SNUG;
		});
		if (into) {
			const stopped = Math.hypot(vx, vz);
			if (stopped > 0) bump = Math.max(bump ?? 0, stopped);
			({ x, z, heading } = d);
			vx = 0;
			vz = 0;
			scrape = undefined;
			swung = 0;
		}
	}
	// The ground under the body: up a kerb or a ramp, down off one under gravity.
	const ground = rideOn(x, d.y + t.kerb, z);
	let y = d.y;
	let vy = d.vy;
	// Slowly over a heap of rubble, down its far side too (#3827).
	const heaped = heaps.length > 0 && !air && vy === 0 && onHeap(heaps, d.x, d.y, d.z);
	const speed = Math.hypot(vx, vz);
	const grip = heaped && speed < RUBBLE_FROM ? heldDown(speed * dt) : 0;
	const held = Number.isFinite(ground) && ground >= y - 0.05 - grip;
	const thrownUp =
		t.air && heaped && held ? crestThrow({ x, y: ground, z }, vx, vz, t.gravity, rideOn) : 0;
	// A slope behind it throws it up where it ends (#3267), if its speed carries it clear of the ground.
	const thrown =
		t.air && !air && vy === 0 && !heaped
			? takeOff({ x, y: held ? ground : y, z }, vx, vz, ground, walls, t.kerb, t.gravity)
			: null;
	let flying = air;
	let landed = 0;
	if (thrown) {
		({ y, vy } = thrown);
		flying = true;
	} else if (thrownUp) {
		y = ground;
		vy = thrownUp;
		flying = true;
	} else if (air) {
		// Its own arc, whole: the step's half of gravity counted, so it rises as high as its speed says.
		y += vy * dt - (t.gravity * dt * dt) / 2;
		vy -= t.gravity * dt;
		// Thrown up under something (#3378), it stops there and falls.
		const roof =
			d.vy > 0 ? ceilingOver(walls, { x, z }, d.y + car.h * 0.9, y + car.h, radius) : null;
		if (roof !== null) {
			y = Math.max(d.y, roof - car.h);
			vy = 0;
		}
		if (Number.isFinite(ground) && y <= ground) {
			landed = Math.max(-vy, LAND_MIN);
			y = ground;
			vy = 0;
			flying = false;
		}
	} else if (held) {
		if (-vy >= LAND_MIN) landed = -vy;
		y = ground;
		vy = 0;
	} else {
		vy -= t.gravity * dt;
		y += vy * dt;
		if (Number.isFinite(ground) && y <= ground) {
			if (-vy >= LAND_MIN) landed = -vy;
			y = ground;
			vy = 0;
		}
		// Off a ledge, the drop more than a kerb at once: in the air till it lands.
		else if (t.air && d.vy === 0 && y - ground > t.kerb) flying = true;
	}
	// Front wheel setting back down from a wheelie (#3450): fires once on the downward crossing.
	const wheelieDown =
		!flying && (d.wheelie ?? 0) >= WHEELIE_TOUCHDOWN && wheelie < WHEELIE_TOUCHDOWN;
	// Its body to the ground under its four wheels (#2331): up the kerb nose first, along a slope.
	// In the air (#3267) it turns level as it goes, to come down on its wheels.
	const under = flying
		? LEVEL
		: groundTilt(
				// Up a heap of rubble (#3827) a wheel is more than a kerb over the middle: out to it along the slope.
				heaps.length
					? (wx, _, wz) => climbed(rideOn, { x, y, z }, { x: wx, z: wz }, t.kerb, looks)
					: rideOn,
				{ x, y, z, heading },
				// Two wheels in line (#2894) stand on no slope across them.
				k.bike ? { hw: 0, hd: car.hd } : car,
				t.kerb
			);
	// Its middle off the ground for a stair or a kerb, its wheels are not (#2676).
	const ridden = Number.isFinite(ground) && y - ground <= t.kerb;
	const run = (x - d.x) * Math.sin(heading) + (z - d.z) * Math.cos(heading);
	const tilt = flying
		? tiltStep(d.tilt, under, null, dt, 0, AIR_TILT_RATE)
		: tiltStep(d.tilt, under, ridden ? y - d.y : null, dt, run);
	const died = !d.dead && health <= 0;
	const drive: { -readonly [K in keyof Drive]: Drive[K] } = {
		...d,
		x,
		y,
		z,
		heading,
		tilt,
		vx,
		vz,
		vy,
		steer,
		roll: lean.roll,
		pitch: lean.pitch,
		gas,
		boost,
		health: Math.max(0, health),
		dead: d.dead || died
	};
	if (flying) drive.air = true;
	else delete drive.air;
	if (wheelie) drive.wheelie = wheelie;
	else delete drive.wheelie;
	if (slide) drive.slide = swung ? { ...slide, left: slide.left - Math.abs(swung) } : slide;
	else delete drive.slide;
	const slip = loose ? Math.hypot(vx, vz) : Math.abs(vr);
	return {
		drive,
		event: {
			slide: air ? 0 : slip,
			...(loose && slip > 0 ? { loose: true } : {}),
			...(bump ? { bump } : {}),
			...(died ? { died: true } : {}),
			...(brake ? { brake } : {}),
			...(rev ? { rev: true } : {}),
			...(smashed.length ? { smashed } : {}),
			...(ram ? { ram } : {}),
			...(struck.length ? { struck } : {}),
			...(scrape ? { scrape } : {}),
			...(landed ? { landed } : {}),
			...(wheelieDown ? { wheelieDown: true as const } : {})
		}
	};
}

/**
 * How fast (m/s) the body's circles run into box `b` (#1343): the speed along
 * the push out of it, or null when the body does not touch it.
 */
export function intoBox(
	b: Box,
	circles: readonly { x: number; z: number }[],
	vx: number,
	vz: number,
	y0: number,
	y1: number,
	radius: number
): number | null {
	let best: number | null = null;
	for (const c of circles) {
		const p = { x: c.x, z: c.z };
		pushClear([b], p, y0, y1, radius);
		const ox = p.x - c.x,
			oz = p.z - c.z;
		const len = Math.hypot(ox, oz);
		if (len < 1e-6) continue;
		const into = -(vx * ox + vz * oz) / len;
		if (best === null || into > best) best = into;
	}
	return best;
}

/**
 * A hit on the car (#810): a foe's round, or a blast that would have taken the
 * pilot. Another player's car (#2490) takes none here: their own page counts it.
 */
export function hitCar(d: Drive, hits = 1, who?: InvidKind): { drive: Drive; died: boolean } {
	if (d.drivenBy !== undefined || !takesHarm(d.cls)) return { drive: d, died: false };
	const health = Math.max(0, d.health - hits);
	const died = !d.dead && health <= 0;
	const emptied = !d.burning && !d.blown && d.health > 0 && health <= 0;
	return {
		drive: { ...d, health, dead: d.dead || died, ...(emptied && who ? { litBy: who } : {}) },
		died
	};
}

/**
 * The pilot in the driver's seat: where the car is, facing its way. The look
 * is free, as on foot (#1496, David 2026-12-14: "allow free mouse look in the
 * cars similar to when walking"): held off the car's nose where the mouse, the
 * look thumb or the right stick put it, carried round as the car turns, and
 * never swung back on its own. Its pitch is clamped as on foot. The look never
 * steers. Never grounded on their own feet: the car carries them.
 *
 * `pilot.facing` is the car's heading the step before (this sets it), so the
 * look's offset off the nose is `yaw - facing`. Seat a pilot fresh with
 * `yaw` and `facing` both on the car's heading to start on its nose.
 */
export function seatedPilot(
	pilot: Pilot,
	d: Drive,
	intent: FootIntent,
	foot: Pick<PilotTuning, 'pitchMin' | 'pitchMax'> = PILOT
): Pilot {
	const turned = d.heading + (pilot.yaw - pilot.facing) + intent.turn;
	// Wrapped to (-pi, pi], as the pilot's own look.
	const yaw = Math.atan2(Math.sin(turned), Math.cos(turned));
	const pitch = clamp(pilot.pitch + intent.tilt, foot.pitchMin, foot.pitchMax);
	// No jump is kept from before they sat in it (#3387): the Cyclone's armour would make it later.
	const seated = { ...pilot };
	delete (seated as { jumpBuffer?: number }).jumpBuffer;
	// Nor a slide (#4042): they are sat in it now.
	delete (seated as { slide?: true }).slide;
	delete (seated as { tumble?: unknown }).tumble;
	// Nor a brake or a turn on the spot half done (#4080).
	delete (seated as { brake?: number }).brake;
	delete (seated as { turning?: number }).turning;
	// Nor the suit's radar held enlarged (#3395): nothing steps it here to see it let go.
	const radar = stepSuitRadar(pilot.radar, false, false, STEP_MS);
	return {
		...seated,
		...(radar ? { radar } : {}),
		position: { x: d.x, y: d.y, z: d.z },
		facing: d.heading,
		yaw,
		pitch,
		vx: d.vx,
		vz: d.vz,
		vy: 0,
		grounded: true,
		gait: 0,
		crouch: 0
	};
}

/**
 * The fastest the car may roll for the pilot to get out, m/s (#1344): about a
 * walking pace. David (2026-12-13): "the player can only get out of a car once
 * it has nearly stopped". Above it the Use (#1383) does nothing; nothing is
 * kept for later, so a press made at speed never fires once the car slows.
 */
export const GET_OUT_SPEED = 1.5;

/** Slow enough to get out (#1344, #3777): on the ground, with ground speed at or under `GET_OUT_SPEED`. */
export function slowEnoughToLeave(
	d: Pick<Drive, 'vx' | 'vz'> & Partial<Pick<Drive, 'vy' | 'air'>>
): boolean {
	return !d.air && !(d.vy ?? 0) && Math.hypot(d.vx, d.vz) <= GET_OUT_SPEED;
}

/**
 * Spots to step out to, in the car's frame (x across from the seat's side,
 * z ahead), beyond its side: the seat's own door first (#1333), then the far one.
 */
const OUT_SPOTS: readonly [number, number][] = [
	[1, 0.2],
	[-1, 0.2],
	[1, -1],
	[-1, -1],
	[0, -1.4],
	[0, 1.4]
];

/**
 * Out of the car (#810): the pilot set down beside it, facing its way, on
 * clear ground within a step of its wheels. Null if every side is blocked:
 * then they stay in. `aloft`: thrown off it in the air (#4093), with nothing under
 * them there but a fall.
 */
export function leaveCar(
	d: Drive,
	car: Pick<ParkedCar, 'hw' | 'hd'>,
	world: FootSurroundings,
	pilot: { radius: number; stepUp: number; headroom: number; height: number },
	aloft = false
): Pilot | null {
	const c = Math.cos(d.heading),
		s = Math.sin(d.heading);
	// The seat's own side first (#1333): the driver's or the passenger's door.
	const own = (d.seat ?? 'driver') === 'driver' ? DRIVER_SIDE : -DRIVER_SIDE;
	for (const [sx, sz] of OUT_SPOTS) {
		const lx = sx * own * (car.hw + pilot.radius + 0.15);
		const lz = sz * (sx ? car.hd * 0.5 : car.hd + pilot.radius + 0.15);
		const x = d.x + c * lx + s * lz;
		const z = d.z - s * lx + c * lz;
		const boxes: readonly Box[] = world.near(x, z, 3, d.y - 2, d.y + pilot.height + 2);
		const floor = floorBelow(boxes, x, d.y + pilot.stepUp, z);
		const ground = aloft ? Math.max(d.y, floor) : floor;
		if (!Number.isFinite(ground) || Math.abs(ground - d.y) > pilot.stepUp) continue;
		const p = { x, z };
		pushClear(boxes, p, ground + pilot.stepUp, ground + pilot.headroom, pilot.radius);
		if (Math.hypot(p.x - x, p.z - z) > 1e-6) continue;
		return createPilot({ x, y: ground, z }, d.heading);
	}
	return null;
}

/** Hands off the controls: what a step with no stick drives with. */
export const STILL: FootIntent = { forward: 0, right: 0, turn: 0, tilt: 0, sprint: false };

/**
 * The foot world without the boxes of `cars` where they were parked (#810):
 * a car the player has moved is no longer there, though the street's own
 * world may still hold its box (a server's, or the page's for the step before
 * its view takes it off the street). A car's box stands centred over its spot,
 * its height up (core/world/city carEntry), so it is known by its centre.
 */
export function withoutCars(world: FootSurroundings, cars: readonly ParkedCar[]): FootSurroundings {
	if (!cars.length) return world;
	const out: Box[] = [];
	return {
		near(x, z, reach, y0, y1) {
			out.length = 0;
			for (const b of world.near(x, z, reach, y0, y1)) {
				const own = cars.some(
					(c) =>
						Math.abs(b.center.x - c.x) < 0.05 &&
						Math.abs(b.center.z - c.z) < 0.05 &&
						Math.abs(b.center.y - (c.y + b.half.y)) < 0.1 &&
						b.half.y * 2 < c.h + 0.3
				);
				if (!own) out.push(b);
			}
			return out;
		}
	};
}

/** A car's solid box where it stands: its footprint turned to its heading, its height up (as core/world/city carEntry). */
export function carBox(car: Pick<ParkedCar, 'hw' | 'hd' | 'h'>, at: MovedCar): Box {
	return box(
		{ x: at.x, y: at.y + car.h / 2, z: at.z },
		{ x: car.hw, y: car.h / 2, z: car.hd },
		{ x: 0, y: Math.sin(at.heading / 2), z: 0, w: Math.cos(at.heading / 2) }
	);
}

/**
 * The foot world as the player has left the street's cars (#810): every moved
 * car gone from where it was parked and solid where it was left, to the pilot
 * on foot and to the car they drive, as a parked one is. `driving` is the id
 * of the car the pilot sits in: neither its spot nor its body is in the way.
 */
export function carsWorld(
	world: FootSurroundings,
	cars: readonly ParkedCar[],
	moved: readonly MovedCar[] | undefined,
	driving: number | null | readonly number[] = null
): FootSurroundings {
	// The cars left out whole (#1343: the driven one, and those it may shove this step).
	const loose = driving === null ? [] : typeof driving === 'number' ? [driving] : driving;
	const left = (moved ?? []).filter((m) => !loose.includes(m.id) && cars[m.id]);
	const spots = left.map((m) => cars[m.id]!);
	for (const id of loose) if (cars[id] && !spots.includes(cars[id])) spots.push(cars[id]);
	if (!spots.length) return world;
	const bare = withoutCars(world, spots);
	// One another player drives (#2489) is solid to nobody here: it would shove whoever it met (#1788).
	const solid = left
		.filter((m) => m.drivenBy === undefined)
		.map((m) => ({ at: m, box: carBox(cars[m.id]!, m) }));
	if (!solid.length) return bare;
	const out: Box[] = [];
	return {
		near(x, z, reach, y0, y1) {
			out.length = 0;
			out.push(...bare.near(x, z, reach, y0, y1));
			for (const { at, box: b } of solid) {
				// A car's half-diagonal is under 4 m: beyond reach and that, it is not near.
				if (Math.abs(at.x - x) > reach + 4 || Math.abs(at.z - z) > reach + 4) continue;
				if (b.center.y + b.half.y < y0 || b.center.y - b.half.y > y1) continue;
				out.push(b);
			}
			return out;
		}
	};
}
