/**
 * The Cyclone's wheelie (#3235, #3378). David: "If the player is going fast
 * enough they should be able to pull down on the controls to lift the front
 * wheels". Fast enough, with the Accelerate button (#3294) held, the stick
 * pulled back lifts the front wheel, and from there its rider balances it:
 * there is a broad band where it all but stays put, an eased-off stick or a tap
 * now and then keeps it there for as long as they like, and pulled on past it
 * the bike goes over backward and throws them (./wipeout). The button let go,
 * it comes down. Transform with the wheel up throws bike and rider into the air
 * (`launched`). Braking hard, off the button, the nose dives instead and the
 * back wheel goes light.
 *
 * It is one signed angle on the ride's record (`Drive.wheelie`), stepped on the
 * fixed tick. It changes nothing about how the bike rides; the view turns the
 * bike by it about the axle of the wheel that stays down (`reared`).
 *
 * Every number is a guess (taste:pacing), to change by riding it.
 */
import { clamp, multiply, rotateVector, sub, type Quat, type Vec3 } from '../math';

/** The front wheel, which its rider balances (#3378). Angles in radians, rates a second. */
export interface FrontTuning {
	/** At this speed or faster (m/s) pulling back lifts it... */
	readonly from: number;
	/** ...and once up, it stays until slower than this. */
	readonly keep: number;
	/** The balance: anywhere from `low` to `high` it all but stays where it is put. */
	readonly low: number;
	readonly high: number;
	/** Past this nothing brings it back: over it goes, and at `over` its rider is off. */
	readonly lost: number;
	readonly over: number;
	/** How far back past the brake's mark (0..1) the stick only holds it: less and it sinks, more and it climbs. */
	readonly hold: number;
	/** How fast it comes up to the balance at a full pull, and climbs through it. */
	readonly rise: number;
	readonly climb: number;
	/** How fast it goes down let go: under the balance, in it, and leant back past it. */
	readonly fall: number;
	readonly sink: number;
	readonly back: number;
	/** How fast it goes over once lost. */
	readonly topple: number;
}

/** The back wheel coming up under the brake. */
export interface BackTuning {
	/** At this speed or faster (m/s) it comes up, and once up stays until slower than `keep`. */
	readonly from: number;
	readonly keep: number;
	/** The furthest it comes up (radians), and how fast it gets there, per second (an easing). */
	readonly most: number;
	readonly up: number;
}

export interface WheelieTuning {
	readonly front: FrontTuning;
	readonly back: BackTuning;
	/** How fast either comes down with the throttle off, or in the air, per second (an easing). */
	readonly down: number;
	/** Transform with the front wheel at least `from` up (#3378): off the road at `up` m/s, at no more than `keeps` m/s along it. */
	readonly launch: { readonly from: number; readonly up: number; readonly keeps: number };
	/** Over backward (#3378): how fast the bike skids on (m/s), its rider at most (m/s, and up), and how hard it is heard to hit (m/s). */
	readonly wipeout: {
		readonly skid: number;
		readonly rider: number;
		readonly hop: number;
		readonly bump: number;
	};
}

export const WHEELIE: WheelieTuning = {
	front: {
		// 54 km/h: under a second from a standstill, so never on a tap of the button.
		from: 15,
		keep: 11,
		// 26 to 54 degrees, and 69 before it is lost: over a second and a half of a full pull.
		low: 0.45,
		high: 0.95,
		lost: 1.2,
		over: 1.5,
		hold: 0.35,
		rise: 1.1,
		climb: 0.6,
		fall: 0.9,
		// Let go at the top of the balance, it is six seconds in getting to the bottom of it.
		sink: 0.08,
		back: 0.35,
		topple: 2.4
	},
	back: { from: 10, keep: 3, most: 0.12, up: 9 },
	down: 5,
	// 18 m or so, on the bike's gravity and then the armour's: over a jump's 13.7 (./armour).
	launch: { from: 0.2, up: 28, keeps: 20 },
	wipeout: { skid: 9, rider: 6, hop: 3.5, bump: 12 }
};

/** The Cyclone's axles as made (m, its frame, measured on the model): over the road, and ahead of its middle. */
export const CYCLONE_AXLES = {
	front: { up: 0.368, ahead: 0.648 },
	rear: { up: 0.368, ahead: -0.832 }
} as const;

/** `?wheelie=on` (Options > Experimental > Cyclone wheelie, #3235): `sim`. Off, pulling back brakes over a held button and no wheel leaves the road. */
export function pickWheelie(search: string): boolean {
	return new URLSearchParams(search).get('wheelie')?.trim().toLowerCase() === 'on';
}

/** Nearer the road than this (radians, under a millimetre at the tyre), it is down. */
const DOWN = 5e-4;

/** What the rider's hands ask of the wheels. */
export interface WheelieHands {
	/** The Accelerate button is driving it: engine running, wheels on the road. */
	readonly gas: boolean;
	/** How far back the stick is with it held, 0..1. */
	readonly pull: number;
	/** How hard they brake, 0..1. */
	readonly brake: number;
}

/** The front wheel one step on, up already or coming up. */
function balanced(was: number, pull: number, dt: number, t: FrontTuning): number {
	// Under the balance any pull lifts it; from there on it takes more than `hold` to climb.
	const rate =
		was < t.low
			? pull > 0
				? t.rise * pull
				: -t.fall
			: pull > t.hold
				? // Gently at first: a hand a little heavy hardly moves it.
					t.climb * ((pull - t.hold) / (1 - t.hold)) ** 2
				: -(was > t.high ? t.back : t.sink) * (1 - pull / t.hold);
	return Math.max(0, was + rate * dt);
}

/** The angle one step on (radians): + the front wheel up, - the back one. `speed` along the nose, m/s. */
export function wheelieStep(
	was: number,
	{ gas, pull, brake }: WheelieHands,
	speed: number,
	dt: number,
	t: WheelieTuning = WHEELIE
): number {
	const { front, back } = t;
	if (was >= front.lost) return Math.min(front.over, was + front.topple * dt);
	// Up already, it stays up at less speed than lifted it.
	if (gas && speed >= (was > 0 ? front.keep : front.from) && (was > 0 || (was === 0 && pull > 0)))
		return balanced(was, pull, dt, front);
	const dives = brake > 0 && speed >= (was < 0 ? back.keep : back.from);
	const want = dives ? -clamp(brake, 0, 1) * back.most : 0;
	// One wheel comes down before the other goes up.
	const rising = was <= 0 && want < was;
	const now = was + (want - was) * (1 - Math.exp(-(rising ? back.up : t.down) * dt));
	return want === 0 && Math.abs(now) < DOWN ? 0 : now;
}

/** Whether Transform now throws it into the air (#3378): its front wheel up, on the road. */
export function launches(
	d: { readonly wheelie?: number; readonly air?: true },
	t: WheelieTuning | undefined
): t is WheelieTuning {
	return !!t && !d.air && (d.wheelie ?? 0) >= t.launch.from;
}

/** `d` thrown up off the road by it: most of its speed gone into height, its wheel no longer going over. */
export function launched<D extends { vx: number; vz: number; vy: number; wheelie?: number }>(
	d: D,
	{ launch, front }: WheelieTuning
): D & { readonly air: true } {
	const speed = Math.hypot(d.vx, d.vz);
	const kept = speed > launch.keeps ? launch.keeps / speed : 1;
	return {
		...d,
		vx: d.vx * kept,
		vz: d.vz * kept,
		vy: launch.up,
		air: true,
		wheelie: Math.min(d.wheelie ?? 0, front.high)
	};
}

/**
 * A Cyclone turned by `turn` with one wheel up by `angle`: how it is turned
 * then, and how far its frame's origin moves, so the axle of the wheel that
 * stays down stays where it was, and with it that wheel on the road.
 */
export function reared(turn: Quat, angle: number): { readonly turn: Quat; readonly shift: Vec3 } {
	const { up, ahead } = angle > 0 ? CYCLONE_AXLES.rear : CYCLONE_AXLES.front;
	const axle = { x: 0, y: up, z: ahead };
	// + is its nose up: a turn back about its own width, whatever way it leans.
	const by = { x: -Math.sin(angle / 2), y: 0, z: 0, w: Math.cos(angle / 2) };
	return {
		turn: multiply(turn, by),
		shift: rotateVector(turn, sub(axle, rotateVector(by, axle)))
	};
}
