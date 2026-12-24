/**
 * The car held overhead in the left hand and pitched like a baseball (#2843),
 * on top of the hold and the flight of ./carry.
 *
 * The lift brings the car up from the street onto the Battloid's left palm,
 * over its head. The trigger starts the pitch: the arm draws back as the torso
 * turns after it and the car's nose comes round to the throw, then drives
 * forward over the shoulder as the body bends at the waist (#2886); at the
 * release the car flies on from exactly where the hand had it (core/run
 * `carryStep`), spiralling along its flight (`spiralCar`), the arm follows
 * through down across the body, and the Battloid is pushed a short way back,
 * opposite the throw.
 *
 * One path, two readers: core places the car by it on the fixed tick, so
 * everyone in a shared world sees the car there, and render puts the hand
 * under it and turns the torso by the same clocks. Points are in the
 * Battloid's own frame, metres from its pivot, inside what its left arm
 * reaches (`LEFT_ARM`, off the asset). Every number is a taste guess
 * (silhouettes, pacing), logged in Taste.md. Engine-free.
 */
import { clamp, smoothstep, type Vec3 } from '../math';
import type { CarTilt, MovedCar } from '../drive/drive';
import type { Carry } from './carry';

/** A point in the Battloid's own frame (m from its pivot). */
export interface BodyPoint {
	readonly right: number;
	readonly up: number;
	readonly ahead: number;
}

/** The `battloid` asset's left arm: its shoulder, and shoulder to knuckles. */
export const LEFT_ARM = {
	shoulder: { right: -2.87, up: -1.01, ahead: 0.76 },
	length: 4.19
} as const;

/** Where it bends (#2886): the middle of the same asset's hip joints. */
export const WAIST = { up: -4.07, ahead: 1.24 } as const;

/** The top of its helmet over the pivot (m); the head's lasers stand up past it. */
export const HEAD_TOP = 1.4;

export const CAR_THROW = {
	/** Ms from the street to over the head. */
	liftMs: 500,
	/** Ms the hand takes to come to the car as the lift starts. */
	graspMs: 150,
	/** Ms the arm draws back, and ms it then drives forward to the release. */
	windMs: 400,
	driveMs: 200,
	/** Ms the arm swings on down across the body, and ms it then takes to come home. */
	followMs: 250,
	homeMs: 350,
	/** The palm: held, drawn right back, at the release, and at the follow-through's end. */
	hold: { right: -1.7, up: 3, ahead: 0.6 },
	back: { right: -2.2, up: 2.95, ahead: -1.9 },
	release: { right: -1.3, up: 2.5, ahead: 3.7 },
	down: { right: 1, up: -4.4, ahead: 3.4 },
	/** How far (m) the drive rises over the straight line between the last two: over the shoulder. */
	over: 0.1,
	/** The torso's turn (radians, + to the right, the left shoulder forward) drawn back, at the release and followed through. */
	twist: { back: -0.6, release: 0.5, down: 0.75 },
	/** How far (radians) the body bends forward at the waist by the release, and followed through (#2886). */
	bend: { release: 0.35, down: 0.7 },
	/** How far (radians) the car tips with the hand, back and forward. */
	tip: { back: -0.35, release: 0.45 },
	/** A car's underside over its wheels' foot (m): what the palm holds it by. */
	floor: 0.25,
	/** The spiral (#2886): whole turns in a full flight, so it comes down on its wheels. */
	turns: 3,
	/** Ms off the hand to come round from the hand's tip to nose along the flight. */
	settleMs: 150,
	/** The steepest (radians) its nose follows the flight up or down. */
	steep: 0.7,
	/** How far (m) the release pushes the Battloid back, and over how long (ms). */
	recoil: 1.6,
	recoilMs: 280
} as const;

const T = CAR_THROW;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** What is left of a throw once the car has gone (`ModeState.threw`): the follow-through and the push. */
export interface Threw {
	/** Ms since the release. */
	readonly ms: number;
	/** The heading it was thrown along (radians, 0 along +z). */
	readonly heading: number;
}

/** The hold as far as the arm and the car on it go: another player's too, off the wire (#3006, core/net/mp/arms). */
export type Hold = Pick<Carry, 'ms' | 'from' | 'throwMs'>;
interface HoldOrThrow {
	readonly carry?: Hold | Carry;
	readonly threw?: Threw | Pick<Threw, 'ms'>;
}

/** Ms from the trigger to the release. */
export const releaseMs = (): number => T.windMs + T.driveMs;

/** The left arm: the palm, how far (0..1) it is out to it, how far down (0..1) the gun arm is, and the torso's turn. */
export interface ThrowArm {
	readonly hand: BodyPoint;
	readonly amount: number;
	readonly gun: number;
	readonly twist: number;
	/** The body's bend forward at the waist (#2886), radians. */
	readonly bend: number;
}

const between = (a: BodyPoint, b: BodyPoint, k: number): BodyPoint => ({
	right: lerp(a.right, b.right, k),
	up: lerp(a.up, b.up, k),
	ahead: lerp(a.ahead, b.ahead, k)
});

interface Pitch {
	readonly hand: BodyPoint;
	readonly twist: number;
	readonly bend: number;
	readonly tip: number;
	/** How far (0..1) the car has come round on the palm, from crosswise to nose along the throw. */
	readonly round: number;
}

/** The palm, the torso and the car on it `ms` into the pitch: 0 is the hold. */
function pitchAt(ms: number): Pitch {
	if (ms <= T.windMs) {
		const k = smoothstep(0, T.windMs, ms);
		return {
			hand: between(T.hold, T.back, k),
			twist: T.twist.back * k,
			bend: 0,
			tip: T.tip.back * k,
			round: k
		};
	}
	// Faster all the way: it leaves the hand at about the flight's own speed.
	const u = clamp((ms - T.windMs) / T.driveMs, 0, 1);
	const k = u * u;
	const line = between(T.back, T.release, k);
	return {
		hand: { ...line, up: line.up + T.over * 4 * k * (1 - k) },
		twist: lerp(T.twist.back, T.twist.release, k),
		bend: T.bend.release * k,
		tip: lerp(T.tip.back, T.tip.release, k),
		round: 1
	};
}

/** The arm under a held car, up over the head: where the palm is, and the torso. */
export function holdArm(carry: Hold | Carry): ThrowArm {
	const { hand, twist, bend } = pitchAt(carry.throwMs ?? 0);
	const amount = smoothstep(0, T.graspMs, carry.ms);
	return { hand, amount, gun: amount, twist, bend };
}

/** The arm `ms` after the release: on down across the body, then home. */
export function followArm(ms: number): ThrowArm {
	const end = pitchAt(releaseMs());
	// Slowing: it comes off the drive fast.
	const u = clamp(ms / T.followMs, 0, 1);
	const k = u * (2 - u);
	const back = smoothstep(T.followMs, T.followMs + T.homeMs, ms);
	return {
		hand: between(end.hand, T.down, k),
		amount: 1 - back,
		gun: 1 - smoothstep(0, T.followMs, ms),
		twist: lerp(end.twist, T.twist.down, k) * (1 - back),
		bend: lerp(end.bend, T.bend.down, k) * (1 - back)
	};
}

/** `p` in the world, for a Battloid whose pivot is at `at`, facing `heading` (0 along +z). */
export function bodyToWorld(at: Vec3, heading: number, p: BodyPoint): Vec3 {
	const s = Math.sin(heading);
	const c = Math.cos(heading);
	return {
		x: at.x + s * p.ahead + c * p.right,
		y: at.y + p.up,
		z: at.z + c * p.ahead - s * p.right
	};
}

/** A car in the hand: where it stands, which way it lies, and its tip with the palm. */
export interface CarriedCar {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly heading: number;
	readonly tilt?: CarTilt;
}

/**
 * Where a held car is: on the palm, crosswise over the head till the windup
 * brings its nose round to the throw (#2886), or on its way up there from where it stood (`Carry.from`): up first, then in over the head,
 * so it never passes through the machine.
 */
export function carriedCar(at: Vec3, heading: number, carry: Hold): CarriedCar {
	const { hand, tip, round } = pitchAt(carry.throwMs ?? 0);
	const p = bodyToWorld(at, heading, { ...hand, up: hand.up - T.floor });
	const aside = (Math.PI / 2) * (1 - round);
	const across = heading + aside;
	// Crosswise, its right side is to the back: tipped back, that side goes down.
	// Nose to the throw, its tail does.
	const up: CarriedCar = {
		...p,
		heading: across,
		...(tip ? { tilt: { pitch: tip * Math.cos(aside), roll: tip * Math.sin(aside), lift: 0 } } : {})
	};
	const { from } = carry;
	const k = carry.ms / T.liftMs;
	if (!from || k >= 1) return up;
	const rise = smoothstep(0, 0.7, k);
	const over = smoothstep(0.3, 1, k);
	const turn = Math.atan2(Math.sin(across - from.heading), Math.cos(across - from.heading));
	return {
		x: lerp(from.x, p.x, over),
		y: lerp(from.y, p.y, rise),
		z: lerp(from.z, p.z, over),
		heading: from.heading + turn * smoothstep(0, 1, k)
	};
}

/**
 * A pitched car in the air (#2886), `ms` after the release: a football's
 * spiral, nose along its flight and turning about its own length. `path` is
 * where the flight has it, which it never leaves: it rolls about its middle,
 * half its `height` (m) over its floor (`CarTilt.mid`), so it does not
 * corkscrew. `heading` is the flight's way and `climb` its slope there
 * (radians, + up). At 0 it is as the hand let it go (`carriedCar`).
 */
export function spiralCar(
	path: Vec3,
	heading: number,
	climb: number,
	ms: number,
	flightMs: number,
	height: number
): CarriedCar {
	const along = -clamp(climb, -T.steep, T.steep);
	return {
		...path,
		heading,
		tilt: {
			pitch: lerp(T.tip.release, along, smoothstep(0, T.settleMs, ms)),
			roll: (2 * Math.PI * T.turns * ms) / flightMs,
			lift: 0,
			mid: height / 2
		}
	};
}

/** `car` put at `p`, tipped only as `p` is: nothing left of how it lay before. */
export function stoodAt(car: MovedCar, p: CarriedCar): MovedCar {
	const next: { -readonly [K in keyof MovedCar]: MovedCar[K] } = { ...car };
	delete next.tilt;
	return { ...next, ...p };
}

/** How far (m) the push moves the Battloid in the step of `dtMs` that starts `ms` after the release: hard, then easing to rest. */
export function recoilStep(ms: number, dtMs: number): number {
	const gone = (t: number) => {
		const u = clamp(t / T.recoilMs, 0, 1);
		return T.recoil * u * (2 - u);
	};
	return gone(ms + dtMs) - gone(ms);
}

/** Ms from the release till the arm is home. */
export const followedMs = (): number => T.followMs + T.homeMs;

/** What is left of the throw a step later: null once the arm is home. */
export function stepThrew(threw: Threw, dtMs: number): Threw | null {
	const ms = threw.ms + dtMs;
	return ms >= followedMs() ? null : { ...threw, ms };
}

/** The Battloid's hold or throw as render draws it: `ago` ms before the step it was last at. */
export function shownThrow(
	mode: { readonly carry?: Carry; readonly threw?: Threw },
	ago: number
): { readonly carry?: Carry; readonly threw?: Threw } {
	const { carry, threw } = mode;
	const was = (ms: number) => Math.max(0, ms - ago);
	if (carry)
		return {
			carry: {
				...carry,
				ms: was(carry.ms),
				...(carry.throwMs === undefined ? {} : { throwMs: was(carry.throwMs) })
			}
		};
	return threw ? { threw: { ...threw, ms: was(threw.ms) } } : {};
}

/**
 * What render poses the arm by (render/transform `ArmReach`): the palm in the
 * world, under the car on its way up too, or swinging on after the release.
 * Null with neither a car in the hand nor a throw just made.
 */
export function throwReach(
	mode: HoldOrThrow,
	at: Vec3,
	heading: number
): (Omit<ThrowArm, 'hand'> & { readonly target: Vec3; readonly lean: 0 }) | null {
	if (mode.carry) {
		const { amount, gun, twist, bend } = holdArm(mode.carry);
		const car = carriedCar(at, heading, mode.carry);
		const target = { x: car.x, y: car.y + T.floor, z: car.z };
		return { amount, gun, twist, bend, lean: 0, target };
	}
	if (!mode.threw) return null;
	const { hand, amount, gun, twist, bend } = followArm(mode.threw.ms);
	return { amount, gun, twist, bend, lean: 0, target: bodyToWorld(at, heading, hand) };
}
