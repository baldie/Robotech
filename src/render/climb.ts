/**
 * The pilot climbing out of the Veritech and back in (#4084). David,
 * 2026-12-30: "Yes, and reverse for climb in", at under half a second each way.
 *
 * Only drawn. The pilot stands beside the machine from the press, to be seen,
 * heard and hit there (core/onfoot/exit), and the controls and the camera are
 * theirs at once: this carries the body drawn from the seat down to those feet,
 * wherever they have got to since, and lands it in #4082's crouch. Climbing in
 * is the same clock run back, from where they stood to the seat, once core has
 * them in it already. Your own pilot (city/footStage) and the others'
 * (mp/remoteCraft) share it. Every number is a guess (Taste.md), not yet seen
 * by David.
 */
import { rotateVector, smoothstep, sub, type Quat, type Vec3 } from '../core/math';
import type { PilotPose } from './city/pilotView';

/**
 * The drop takes `flyMs` and the crouch it lands in, until upright, `landMs`
 * more. `hop` m up out of the seat on the way. Feet further than `reach` m from
 * the machine's middle never climbed: whatever moved them, it was not this.
 */
export const CLIMB = { flyMs: 300, landMs: 150, hop: 0.8, reach: 14 } as const;
/** Each way, all of it. */
export const CLIMB_MS = CLIMB.flyMs + CLIMB.landMs;

/**
 * Where the pilot's soles are as they stand up in the seat, off the machine's
 * pivot in its own frame (x to its right, z to its nose): in a Fighter or a
 * Guardian, and in a Battloid, whose cockpit folds down into its chest. Off the
 * committed model (tools/assets/climbSeat.test.ts holds them to it).
 */
export const SEAT = {
	guardian: { x: 0, y: -0.7, z: 3.3 },
	battloid: { x: 0, y: -3.4, z: 1.2 }
} as const;

/** The machine they climb out of or into: its pivot, its turn, and 0 Fighter or Guardian .. 1 Battloid. */
export interface Climbed {
	readonly at: Vec3;
	readonly turn: Quat;
	readonly stand: number;
}

/** Somebody on foot, where core has them. */
export interface Afoot {
	readonly at: Vec3;
	readonly facing: number;
}

/** The body this frame, part of the way: over whatever pose it would have had (`climbed`). */
export interface Climbing {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly facing: number;
	/** 0 .. 1 off the ground, and m/s up as the air pose reads it. */
	readonly air: number;
	readonly vy: number;
	/** 0 .. 1 into the landing's crouch. */
	readonly land: number;
}

export interface Climber {
	/** They got out, or in, this frame: the next `step` starts it, or turns back the one under way. */
	go(way: Way): void;
	/** None of it any more: they are drawn where core has them. */
	clear(): void;
	/** This frame's. Every frame on foot, climbing or not: getting in starts from where they last stood. Null: not climbing. */
	step(machine: Climbed | null, pilot: Afoot | null, dtMs: number): Climbing | null;
}
export type Way = 'out' | 'in';

const seatAt = (stand: number): Vec3 => {
	const { guardian: g, battloid: b } = SEAT;
	const k = Math.min(1, Math.max(0, stand));
	return { x: g.x + (b.x - g.x) * k, y: g.y + (b.y - g.y) * k, z: g.z + (b.z - g.z) * k };
};

/** `p` of the scene in `m`'s own frame. */
const within = (m: Climbed, p: Vec3): Vec3 => {
	const { x, y, z, w } = m.turn;
	return rotateVector({ x: -x, y: -y, z: -z, w }, sub(p, m.at));
};

const headingOf = (q: Quat): number => {
	const f = rotateVector(q, { x: 0, y: 0, z: 1 });
	return Math.atan2(f.x, f.z);
};

/** The point on plan they swing out by: over the nose, or round the side for a place behind it. */
const viaTo = ({ x, z }: Vec3) =>
	z < -4 ? { x: x < 0 ? -12 : 12, z: 1 } : { x: x * 0.95, z: Math.max(6, z) };

type Via = ReturnType<typeof viaTo>;

/** Where the soles are `ms` into it, in the machine's frame. */
function along(ms: number, seat: Vec3, feet: Vec3, via: Via): Vec3 {
	const u = Math.min(1, ms / CLIMB.flyMs);
	const a = (1 - u) * (1 - u),
		b = 2 * u * (1 - u),
		c = u * u;
	return {
		x: a * seat.x + b * via.x + c * feet.x,
		// Falling, faster and faster, out of a small hop.
		y: feet.y + (seat.y - feet.y) * (1 - c) + CLIMB.hop * 2 * b,
		z: a * seat.z + b * via.z + c * feet.z
	};
}

/** Rising and falling this fast (m/s) is as far as the air pose goes. */
const FALL = 4;

export function createClimber(): Climber {
	let way: Way | null = null;
	/** Ms from the seat: 0 in it, `CLIMB_MS` upright on the ground. */
	let ms = 0;
	/** Where they stand, or last stood, in the machine's frame, and the way they face. */
	let stood: { feet: Vec3; facing: number } | null = null;
	let via: Via | null = null;
	/** Out again before they were in: how far the new way is from the old at the turn, gone by either end. */
	let turned: { by: Vec3; at: number } | null = null;
	let from: { feet: Vec3; via: Via } | null = null;
	const clear = () => {
		way = null;
		stood = null;
		via = null;
		turned = null;
		from = null;
	};
	return {
		clear,
		go(now) {
			if (now === 'in' && !stood) return;
			if (!way) {
				ms = now === 'out' ? 0 : CLIMB_MS;
				via = null;
				turned = null;
			} else if (now === 'out' && way === 'in' && ms < CLIMB_MS && stood && via) {
				from = { feet: stood.feet, via };
				via = null;
			}
			way = now;
		},
		step(machine, pilot, dtMs) {
			// Nothing to climb out of, on foot as they go in, or gone as they get out.
			if (!machine || (way === 'in' && pilot) || (way !== 'in' && !pilot)) {
				clear();
				if (!machine || !pilot) return null;
			}
			if (pilot) stood = { feet: within(machine, pilot.at), facing: pilot.facing };
			if (!way || !stood) return null;
			const { feet, facing } = stood;
			if (Math.hypot(feet.x, feet.z) > CLIMB.reach) {
				clear();
				return null;
			}
			const seat = seatAt(machine.stand);
			via ??= viaTo(feet);
			if (from) {
				const by = sub(along(ms, seat, from.feet, from.via), along(ms, seat, feet, via));
				turned = { by, at: ms };
				from = null;
			}
			ms += way === 'out' ? dtMs : -dtMs;
			if (way === 'out' ? ms >= CLIMB_MS : ms <= 0) {
				way = null;
				return null;
			}
			const p = along(ms, seat, feet, via);
			const k = turned ? Math.min(ms / turned.at, (CLIMB_MS - ms) / (CLIMB_MS - turned.at)) : 0;
			const left = k * k;
			const by = turned?.by ?? p;
			const local = { x: p.x + by.x * left, y: p.y + by.y * left, z: p.z + by.z * left };
			const off = rotateVector(machine.turn, local);
			const { flyMs } = CLIMB;
			const u = Math.min(1, ms / flyMs);
			const home = headingOf(machine.turn);
			const round = Math.atan2(Math.sin(facing - home), Math.cos(facing - home));
			return {
				x: machine.at.x + off.x,
				y: machine.at.y + off.y,
				z: machine.at.z + off.z,
				facing: home + round * smoothstep(0, 1, u),
				air: 1 - smoothstep(flyMs - 40, flyMs + 10, ms),
				vy: FALL * (1 - 2 * u) * (way === 'out' ? 1 : -1),
				land: smoothstep(flyMs - 20, flyMs + 25, ms) * (1 - smoothstep(flyMs + 45, CLIMB_MS, ms))
			};
		}
	};
}

/** No reaction (#4082) but what is put over it. */
const NONE = {
	glass: 0,
	land: 0,
	flinch: 0,
	claw: 0,
	ahead: 0,
	left: 0,
	sway: 0,
	catch: 0,
	foot: 'L'
} as const;
/** Landing on the run they go this much of the way down, as #4082's does. */
const ON_THE_RUN = 0.45;

/** `pose` as it is drawn part of the way through the climb. */
export function climbed(pose: PilotPose, c: Climbing): PilotPose {
	const { x, y, z, facing } = c;
	const runs = smoothstep(1, 3, pose.pace ?? 0);
	const land = c.land * (1 - (1 - ON_THE_RUN) * runs);
	const was = pose.reacts ?? NONE;
	return {
		...pose,
		x,
		y,
		z,
		facing,
		air: Math.max(pose.air ?? 0, c.air),
		...(c.air > 0 ? { vy: c.vy } : {}),
		...(land > 0 ? { reacts: { ...was, land: Math.max(was.land, land) } } : {})
	};
}

/** `pose` stood still with nothing in the hands: whoever climbs in is done with what it was doing. */
export const standing = ({ x, y, z, facing, stride, crouch, floor }: PilotPose): PilotPose => ({
	x,
	y,
	z,
	facing,
	stride,
	gait: 0,
	...(crouch === undefined ? {} : { crouch }),
	...(floor === undefined ? {} : { floor })
});

/** `?climbout=on` (#4084, ./climb.experiment): the climb out and in is drawn, yours and the others'. */
export function pickClimb(search: string): boolean {
	return new URLSearchParams(search).get('climbout')?.trim().toLowerCase() === 'on';
}
