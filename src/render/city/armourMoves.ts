// Four moves of the Cyclone's armour (#4087), eased frame to frame on the run's clock from
// the ride as core has it: a boot drop's landing on one knee, its bank in a glide, being
// knocked away from the side a blow came from, and the fighting stance its change ends in.
// ./cycloneArmour asks for them and ./cycloneStance draws them.
//
// Looks only: it reads the drive, and nothing reads it back. How it stood, ran, jumped and
// fired before is ./cycloneStance's still; each of these gives way to those as they are asked for.
import { ARMOUR, type Armour } from '../../core/drive/armour';
import type { Drive } from '../../core/drive/drive';
import { approach, clamp, smoothstep, type Quat, type Vec3 } from '../../core/math';
import { turnBetween } from '../../core/onfoot/pilot';
import { turnAbout, unit } from './cycloneRider';

// `view`: `?armourmoves=off` draws the armour as it was before #4087.
export const pickArmourMoves = (search: string): boolean =>
	new URLSearchParams(search).get('armourmoves')?.trim().toLowerCase() !== 'off';

/** Guesses (Taste.md), not yet seen by David. */
export const ARMOUR_MOVES = {
	/** Move 23. Seconds for the boots to come together, and down onto the knee and up off it. */
	drop: { together: 0.07, down: 0.035, up: 0.09 },
	/**
	 * On one knee: its hips' way down (m), how far it leans over it (radians), the boot ahead of
	 * the hips and the one behind them, how high that ankle is with its toes tucked under (m),
	 * and their turn (radians). It is up for the last `rises` ms of its knees' own wait.
	 */
	kneel: { sink: 0.62, lean: 0.3, ahead: 0.5, behind: 0.32, ankle: 0.44, toes: 1.5, rises: 210 },
	/** Told to run on as it lands, it is down on its knee for this long all the same (ms). */
	flash: 90,
	/**
	 * Move 24. The most it tips (radians), and back against a stop; a strafe's share of the most;
	 * the sideways pull (m/s²) of a turn that takes it all the way over; and how long (s) its run is behind its nose. `trail`: the outside
	 * leg further behind, out and up, and the inside one further ahead (m).
	 */
	bank: { most: 0.36, back: 0.34, strafe: 0.75, pull: 32, ease: 0.1, brakes: 0.07, lag: 0.2 },
	trail: { behind: 0.24, out: 0.12, up: 0.05, inside: 0.1, dig: 0.4 },
	/** It tips about this high (m), and rises by this much of the tip (m a radian) to keep the low boot off the road. */
	pivot: { up: 0.5, rise: 0.3 },
	/**
	 * Move 25. How far it is thrown over (radians) and along (m); when it is right over and when up
	 * again (ms); the catching boot's reach, its lift and how much the hips give for it (m); and when
	 * it leaves the ground, is down, goes back and is home (ms).
	 */
	shove: { lean: 0.48, by: 0.12, over: 70, up: [150, 560], reach: 0.42, lift: 0.1, give: 0.13 },
	boot: [30, 150, 400, 640],
	/**
	 * Move 26. When it is down in its stance, starts to leave it and has (ms); the dip as it
	 * settles, how far it leans into it, and how far apart its boots go when it lands in a skid
	 * (m, radians, of its brace); and its legs spread in the air (radians from straight down,
	 * and a share of their length).
	 */
	ready: { in: 110, holds: 430, out: 880, dip: 0.09, lean: 0.12, skid: 0.6 },
	spread: { angle: 0.52, reach: 0.93, toes: 0.3 }
} as const;

export type Side = 'L' | 'R';
interface Way {
	/** Ahead of it, and to its right. */
	readonly ahead: number;
	readonly right: number;
}

/** What of the four it is doing: each 0 .. 1 but the ways. */
export interface ArmourMoves {
	/** Both boots together, coming down on somebody. */
	readonly drop: number;
	/** On one knee. */
	readonly kneel: number;
	/** The whole of it tipped over (radians), and how much of that is against a stop. */
	readonly tip: Way;
	readonly brake: number;
	/** Thrown over that way by a blow, 1 the furthest; and the boot out to catch it. */
	readonly shove: Way;
	readonly boot: {
		readonly side: Side;
		readonly way: Way;
		readonly out: number;
		readonly up: number;
	};
	/** How much of its legs the catch has: none of a run's steps are taken while it does. */
	readonly caught: number;
	/** In its fighting stance, and dipping as it settles into it. */
	readonly ready: number;
	readonly dip: number;
}
const STILL: Way = { ahead: 0, right: 0 };
export const NO_MOVES: ArmourMoves = {
	drop: 0,
	kneel: 0,
	tip: STILL,
	brake: 0,
	shove: STILL,
	boot: { side: 'R', way: STILL, out: 0, up: 0 },
	caught: 0,
	ready: 0,
	dip: 0
};

/** What the look has worked out already that these go by. */
export interface MovesFrom {
	/** On its feet, all the way changed. */
	readonly stands: boolean;
	/** Up on its jets, 0 .. 1; and how much of a run it showed last. */
	readonly hover: number;
	readonly ran: number;
}

/** How far over a blow has it, `t` ms after. */
export function shoveAt(t: number): number {
	const { over, up } = ARMOUR_MOVES.shove;
	return smoothstep(0, over, t) * (1 - smoothstep(up[0], up[1], t));
}
/** The catching boot `t` ms after: how far out, and how high. */
export function bootAt(t: number): { readonly out: number; readonly up: number } {
	const [lifts, down, back, home] = ARMOUR_MOVES.boot;
	const arc = (from: number, to: number) =>
		Math.sin(Math.PI * clamp((t - from) / (to - from), 0, 1));
	return {
		out: smoothstep(lifts, down, t) * (1 - smoothstep(back, home, t)),
		up: Math.max(arc(lifts, down), 0.6 * arc(back, home))
	};
}
/** The boot that catches it, thrown that way: the one on that side, else its left ahead and its right behind. */
export const catches = ({ ahead, right }: Way): Side =>
	Math.abs(right) >= 0.4 ? (right > 0 ? 'R' : 'L') : ahead > 0 ? 'L' : 'R';

export function createArmourMoves() {
	const { bank, drop: DROP, flash, kneel: KNEEL, ready: READY } = ARMOUR_MOVES;
	let drop = 0;
	let kneel = 0;
	/** How far it is tipped to its right (radians), before a stop takes it back; and with it. */
	let side = 0;
	let tip = STILL;
	let brake = 0;
	let caught = 0;
	/** It was stood still as the last blow landed, and has not set off since. */
	let catching = false;
	let grace = 0;
	/** Its velocity last frame, null for none; and how that changes (m/s²), smoothed. */
	let was: { readonly x: number; readonly z: number } | null = null;
	let pull = { x: 0, z: 0 };
	/** Its nose last frame, and how fast that comes round to its right (radians a second), smoothed. */
	let faced = Number.NaN;
	let spin = 0;
	/** Ms since it came down on its knee, and since it stood up out of its change. */
	let down = Infinity;
	let stood = Infinity;
	let changing = false;
	const clear = () => {
		drop = kneel = side = spin = brake = caught = grace = 0;
		tip = STILL;
		catching = changing = false;
		was = null;
		faced = Number.NaN;
		pull = { x: 0, z: 0 };
		down = stood = Infinity;
	};
	const next = (drive: Drive, a: Armour, dt: number, from: MovesFrom): ArmourMoves => {
		const { vx, vz } = drive;
		const air = !!drive.air;
		const speed = Math.hypot(vx, vz);
		const [sin, cos] = [Math.sin(drive.heading), Math.cos(drive.heading)];
		const own = (x: number, z: number): Way => ({
			ahead: x * sin + z * cos,
			right: x * cos - z * sin
		});

		const blow = a.graceMs > grace;
		grace = a.graceMs;
		if (was && dt > 0 && !blow) {
			const s = dt / 1000;
			pull = {
				x: approach(pull.x, (vx - was.x) / s, dt, 0.06),
				z: approach(pull.z, (vz - was.z) / s, dt, 0.06)
			};
		}
		if (dt > 0 && !Number.isNaN(faced))
			spin = approach(spin, (turnBetween(faced, drive.heading) * 1000) / dt, dt, 0.06);
		if (dt > 0 || Number.isNaN(faced)) faced = drive.heading;
		if (dt > 0 || !was) was = { x: vx, z: vz };
		const [ux, uz] = speed > 1e-3 ? [vx / speed, vz / speed] : [0, 0];
		const slowing = -(pull.x * ux + pull.z * uz);

		// ---- 23: boots together on the way down, and onto one knee ----
		drop = approach(drop, a.drops && air ? 1 : 0, dt, DROP.together);
		const bent = !air && a.bent?.drop ? a.bent.ms : 0;
		if (!bent) down = Infinity;
		else down = down === Infinity ? 0 : down + dt;
		// Its rider running it on: it does not slow as it would left alone.
		const driven = speed > 1 && slowing < 0.4 * ARMOUR.legs.friction * speed;
		const kneels = bent > KNEEL.rises && (down < flash || !driven);
		kneel = approach(kneel, kneels ? 1 : 0, dt, kneels ? DROP.down : air ? 0.05 : DROP.up);

		// ---- 24: tipped into a turn or a strafe, and back against a stop ----
		brake = approach(
			brake,
			a.hover ? smoothstep(4, 16, slowing) * smoothstep(1.5, 5, speed) : 0,
			dt,
			bank.brakes
		);
		const { ahead, right } = own(ux, uz);
		// Its run comes round a little after its nose, and must not read as a strafe the other way.
		const turning = spin * ahead * speed;
		const strafing = right * speed + turning * bank.lag;
		const over = clamp((bank.strafe * strafing) / ARMOUR.legs.sprint + turning / bank.pull, -1, 1);
		side = approach(side, over * bank.most, dt, bank.ease);
		tip = {
			ahead: -ahead * brake * bank.back,
			right: side * (1 - brake) - right * brake * bank.back
		};

		// ---- 25: thrown away from a blow ----
		const since = a.graceMs > 0 ? ARMOUR.grace - a.graceMs : Infinity;
		// From nowhere, it is thrown back, as core throws it.
		const way = a.struck ? own(a.struck.x, a.struck.z) : { ahead: -1, right: 0 };
		if (blow) catching = !air && !a.hover && !a.skid && from.ran < 0.5;
		if (catching) {
			// Going otherwise than a blow leaves it, it has set off: its legs are its run's again.
			const thrown = ARMOUR.knock * Math.exp((-ARMOUR.legs.friction * since) / 1000);
			const now = own(vx, vz);
			const off = Math.hypot(now.ahead - way.ahead * thrown, now.right - way.right * thrown);
			if (air || a.hover || !a.graceMs || off > 1.8) catching = false;
		}
		caught = blow && catching ? 1 : approach(caught, catching ? 1 : 0, dt, 0.06);
		const rock = shoveAt(since);
		const boot = bootAt(since);

		// ---- 26: down into its stance as the last of its armour locks on ----
		if (!from.stands) {
			changing = a.up;
			stood = Infinity;
		} else if (changing) {
			changing = false;
			stood = 0;
		} else stood += dt;
		// In the air it keeps its legs spread till it is down.
		if (air) stood = stood <= READY.holds + dt ? Math.min(stood, READY.holds) : stood;
		const ready = smoothstep(0, READY.in, stood) * (1 - smoothstep(READY.holds, READY.out, stood));

		const rest = (v: number) => (Math.abs(v) < 1e-3 ? 0 : v);
		return {
			drop: rest(drop),
			kneel: rest(kneel),
			tip: { ahead: rest(tip.ahead * from.hover), right: rest(tip.right * from.hover) },
			brake: rest(brake * from.hover),
			shove: { ahead: way.ahead * rock, right: way.right * rock },
			boot: { side: catches(way), way, out: boot.out * caught, up: boot.up * caught },
			caught: rest(caught),
			ready,
			dip: Math.sin(Math.PI * clamp((stood - 50) / 260, 0, 1))
		};
	};
	return Object.assign(next, {
		clear,
		/** Part way through its change, with no stance yet: `up`, it is on its way to one. */
		changes(up: boolean) {
			clear();
			changing = up;
		}
	});
}

/** `m` with only `share` of it left, as it goes into its fold. */
export const shareOf = (m: ArmourMoves, share: number): ArmourMoves =>
	share >= 1
		? m
		: {
				...m,
				drop: m.drop * share,
				kneel: m.kneel * share,
				tip: { ahead: m.tip.ahead * share, right: m.tip.right * share },
				brake: m.brake * share,
				shove: { ahead: m.shove.ahead * share, right: m.shove.right * share },
				boot: { ...m.boot, out: m.boot.out * share, up: m.boot.up * share },
				caught: m.caught * share
			};

// ---- where that puts it, in the file's frame: the front +z, its left +x ----

/** Turned over that way by its own length (radians). */
export function tippedBy({ ahead, right }: Way): Quat {
	const by = Math.hypot(ahead, right);
	return by < 1e-6 ? { x: 0, y: 0, z: 0, w: 1 } : turnAbout(unit({ x: ahead, y: 0, z: right }), by);
}

/** What a boot is told on top of its stance (m). */
export function bootOff(m: ArmourMoves, side: Side): Vec3 {
	const { shove, trail, bank } = ARMOUR_MOVES;
	const out = side === 'L' ? 1 : -1;
	// Tipped to its right, its left is the outside leg.
	const over = clamp(m.tip.right / bank.most, -1, 1) * out;
	const outside = Math.max(0, over);
	const caught = m.boot.side === side ? m.boot : null;
	return {
		x: out * trail.out * outside - (caught ? caught.way.right * caught.out * shove.reach : 0),
		y: trail.up * outside + (caught ? caught.up * shove.lift : 0),
		z:
			-trail.behind * outside +
			trail.inside * Math.max(0, -over) +
			(caught ? caught.way.ahead * caught.out * shove.reach : 0)
	};
}

/** Where an ankle goes, and which way its knee, on one knee: its right one down. `ankle`: as it stands. */
export function kneeling(
	side: Side,
	ankle: Vec3,
	hip: Vec3
): { readonly to: Vec3; readonly pole: Vec3 } {
	const { ahead, behind, ankle: high } = ARMOUR_MOVES.kneel;
	return side === 'L'
		? { to: { ...ankle, z: hip.z + ahead }, pole: { x: 0.3, y: 1, z: 0.6 } }
		: { to: { x: ankle.x, y: high, z: hip.z - behind }, pole: { x: -0.1, y: -1, z: 0.6 } };
}

/** Its legs spread in the air: the ankle from the hip, of a leg `long` metres. */
export function spreadLeg(side: Side, long: number): Vec3 {
	const { angle, reach } = ARMOUR_MOVES.spread;
	return {
		x: (side === 'L' ? 1 : -1) * Math.sin(angle) * reach * long,
		y: -Math.cos(angle) * reach * long,
		z: (side === 'L' ? 0.1 : -0.12) * long
	};
}
