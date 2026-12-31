// The Cyclone's change (#3428), as David approved it in a mock-up: its rider stays where
// they sat and straightens up once, and the machine closes round them limb by limb. Each
// part of the bike goes to its limb, there is a flash there, and the armour's own part is in
// its place, at an even beat from almost the start (`LOCKS`). Folding is the same, backward.
//
// The two forks go in the rider's hands, which are on them already: the right one lies up
// along the forearm, and the left one swings the front wheel over to the shoulder it ends on,
// so neither the wheel nor a launcher is ever loose. The rear wheel goes up behind the back.
//
// Three skeletons, one place for each joint: the bike's (a joint a part), the rider's, and
// the armour's, whose joints have the rider's names. Both bodies are turned alike, so the
// armour is always where the rider's limb is, and at the end it is in its own stance.
//
// Plain maths in the files' frame (glTF: the front +z, the rider's left +x), so a test runs it
// without a scene. When each part locks on is David's; the rest is a guess (Taste.md).
import {
	add,
	clamp,
	cross,
	dot,
	length,
	multiply,
	rotateVector,
	scale,
	slerp,
	sub,
	type Quat,
	type Vec3
} from '../../core/math';
import { back, carry, turnAbout, unit, within, type JointAt } from './cycloneRider';
import { pipeBetween, PIPE_TAIL } from './cyclonePipes';
import type { StanceJoint } from './cycloneStance';

/** When each part of the armour locks on, as a share of the change (#3428, David's). */
export const LOCKS = {
	shin_R: 0.12,
	shin_L: 0.22,
	thigh: 0.32,
	hips: 0.42,
	chest: 0.52,
	arm_R: 0.62,
	arm_L: 0.72,
	pack: 0.83,
	head: 0.93
} as const;
export type Lock = keyof typeof LOCKS;
export const LOCK_ORDER = Object.keys(LOCKS) as readonly Lock[];

/** The flash as one locks on: it comes up over `rise` and goes over `fall` (shares of the change), done before the next. */
export const FLASH = { rise: 0.032, fall: 0.066 } as const;
/** When the body straightens, and the arms leave the bars. */
const STAND = [0.14, 0.62] as const;
const ARMS = [0.1, 0.56] as const;
/** When the rider's trunk, arms and head go to where the armour's are, before it is round them. */
const FIT = [0.28, 0.5] as const;
/** Where the wheels end up on its back (m, in the armour as it stands in its file; the right's is the mirror), and how much smaller they are there. */
export const SHOULDER_WHEEL = { at: { x: 0.28, y: 1.69, z: -0.24 }, size: 0.76 } as const;
/** Once the chest is on, what still shows of the rider's trunk is drawn in under it by this much. */
const TUCK = 0.8;
/** How much shorter the rider's shin is than the armour's, down to its boot (m, #4277). */
const SHORT = 0.05;

const X = { x: 1, y: 0, z: 0 };
const NONE: Quat = { x: 0, y: 0, z: 0, w: 1 };
const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const mix = (a: Vec3, b: Vec3, k: number): Vec3 => add(scale(a, 1 - k), scale(b, k));
/** From 0 at `a` to 1 at `b`, still at both ends. */
const ease = (a: number, b: number, k: number): number => {
	const t = clamp((k - a) / (b - a), 0, 1);
	return t * t * t * (t * (6 * t - 15) + 10);
};
const least = (a: Vec3, b: Vec3): Quat => {
	const c = cross(a, b);
	return length(c) < 1e-6 ? NONE : carry(a, unit(c), b, unit(c));
};

/** What is flashing at `k`, and how brightly (0 to 1); null for nothing. */
export function flashAt(k: number): { readonly lock: Lock; readonly glow: number } | null {
	for (const lock of LOCK_ORDER) {
		const at = LOCKS[lock];
		if (k <= at - FLASH.rise || k >= at + FLASH.fall) continue;
		const glow = k < at ? (k - at + FLASH.rise) / FLASH.rise : (1 - (k - at) / FLASH.fall) ** 1.5;
		return { lock, glow };
	}
	return null;
}
/** How many of the armour's parts are on at `k`, in `LOCK_ORDER`. */
export const lockedAt = (k: number): number => LOCK_ORDER.filter((lock) => k >= LOCKS[lock]).length;

const SHIN = new Set(['lower_leg', 'kneecap', 'foot', 'toe']);
const ARM = new Set(['upper_arm', 'lower_arm', 'hand']);
/** Which part of the armour a joint of the armour's, or of the rider's, is on. */
export function lockOf(joint: string, whose: 'armour' | 'rider'): Lock {
	const side = joint.endsWith('_L') ? 'L' : 'R';
	const limb = joint.replace(/_[LR]$/, '');
	if (SHIN.has(limb)) return `shin_${side}`;
	if (ARM.has(limb)) return `arm_${side}`;
	if (limb === 'upper_leg') return 'thigh';
	if (limb === 'hips' || limb === 'pack') return limb;
	if (limb === 'pipe') return 'pack';
	if (limb === 'head' || limb === 'neck') return 'head';
	// The rider's trunk is seen from behind till the pack is on.
	return whose === 'armour' ? 'chest' : 'pack';
}

/** How one part of the bike goes: to which limb, on the way from when to when, swung out by how much (m), and which lock it goes at. */
interface Way {
	readonly to: string;
	readonly lock: Lock;
	readonly from: number;
	readonly till: number;
	readonly by: Vec3;
	/** Folded in behind another part, and this small by the time it is there: what has no room round a rider. */
	readonly into?: string;
	readonly small?: number;
	/** Drawn in by this much (m, on its limb) from where the maker has it. */
	readonly shift?: Vec3;
}
const way = (
	to: string,
	lock: Lock,
	from: number,
	by: Vec3 = v3(0, 0, 0),
	till: number = LOCKS[lock]
): Way => ({ to, lock, from, till, by });
const CHEST = way('chest', 'chest', 0.21, v3(0, 0.1, 0.16));
const HIPS = way('hips', 'hips', 0.22, v3(0, 0, 0.32));
/** The frame, the engine and the pipes: in between the legs and up behind the hip plate. */
const FRAME: Way = { ...HIPS, by: v3(0, 0, 0.1), into: 'Part.entrepierna002', small: 0.3 };
/** The tank and what is round it: in behind the breastplate, which goes on in front of them. */
const TANK: Way = { ...CHEST, by: v3(0, 0.05, 0.12), into: 'Part.Pechera002', small: 0.3 };
/** The seat and the tail, up behind the back; the exhaust pipes go with them (#4276). */
const TAIL: Way = {
	...way('chest', 'pack', 0.3, v3(0, 0, -0.12), 0.58),
	small: SHOULDER_WHEEL.size,
	shift: v3(0, 0.05, 0.16)
};
const WAYS: Readonly<Record<string, Way>> = {
	COSTIZ005: way('lower_leg_R', 'shin_R', 0, v3(-0.22, 0, 0)),
	Hose020: way('lower_leg_R', 'shin_R', 0, v3(-0.22, 0, 0)),
	Hose022: way('lower_leg_R', 'shin_R', 0, v3(-0.22, 0, 0)),
	COSTIZ004: way('lower_leg_L', 'shin_L', 0.06, v3(0.22, 0, 0)),
	Hose019: way('lower_leg_L', 'shin_L', 0.06, v3(0.22, 0, 0)),
	Hose024: way('lower_leg_L', 'shin_L', 0.06, v3(0.22, 0, 0)),
	flap_pelvis005: way('upper_leg_R', 'thigh', 0.16, v3(-0.25, 0, 0)),
	Hose021: way('upper_leg_R', 'thigh', 0.16, v3(-0.25, 0, 0)),
	flap_pelvis004: way('upper_leg_L', 'thigh', 0.16, v3(0.25, 0, 0)),
	Hose023: way('upper_leg_L', 'thigh', 0.16, v3(0.25, 0, 0)),
	entrepierna002: HIPS,
	'C-Ext011': FRAME,
	'C-Ext012': FRAME,
	'C-Ext013': FRAME,
	'C-Ext014': FRAME,
	Line023: FRAME,
	Line024: FRAME,
	Cylinder085: FRAME,
	Cylinder087: FRAME,
	tanque003: TANK,
	tapa008: TANK,
	Parabrisas002: TANK,
	Line025: TANK,
	Line026: TANK,
	Turbina002: TAIL,
	Pipes: TAIL
};
/** What goes in each hand, whole: the forks and all that is on them. */
const FORKS = {
	R: /^Part\.(Arma002|Gengon009|suspencion_Der00[23]|Cylinder089)$/,
	L: /^Part\.(Gengon008|suspension_izq00[23]|Cylinder090)$/
} as const;
/** The top of each, which is what the hand has hold of. */
const TOP = { R: 'Part.suspencion_Der003', L: 'Part.suspension_izq003' } as const;
/** The launcher and the gun are bolted to the wheel's axle: with the wheel gone the other way, they close up on the right fork by this (m, as it is ridden). */
const BOLTED = /^Part\.(Arma002|Gengon009)$/;
const CLOSER = { x: 0.03, y: 0.03, z: -0.1 };
/** The grips: they stay in the fists. */
const GRIPS: Readonly<Record<string, 'L' | 'R'>> = {
	'Part.Object045': 'R',
	'Part.Object046': 'L'
};
/** When each fork is swung. */
const SWING = { R: [0.26, 0.56], L: [0.26, 0.7] } as const;
/** When the rear wheel goes up. */
const REAR = [0.13, 0.6] as const;

type Kind = 'way' | 'fork_L' | 'fork_R' | 'grip_L' | 'grip_R' | 'front' | 'rear';
interface Piece {
	readonly name: string;
	readonly kind: Kind;
	readonly way: Way;
	readonly lock: Lock;
}
/** What a joint of the bike's does; null for one that carries others and holds nothing. */
function pieceOf(name: string, under: ReadonlyMap<string, string | null>): Piece | null {
	const piece = (kind: Kind, lock: Lock, w: Way = CHEST): Piece => ({ name, kind, lock, way: w });
	for (let n: string | null = name; n; n = under.get(n) ?? null) {
		if (n === 'Hub.Front') return piece('front', 'pack');
		if (n === 'Hub.Rear') return piece('rear', 'pack');
	}
	if (!name.startsWith('Part.')) return null;
	if (FORKS.L.test(name)) return piece('fork_L', 'arm_L');
	if (FORKS.R.test(name)) return piece('fork_R', 'arm_R');
	const fist = GRIPS[name];
	if (fist) return piece(`grip_${fist}`, `arm_${fist}`);
	const w = WAYS[name.slice(5)] ?? CHEST;
	return piece('way', w.lock, w);
}

/** A joint and how big what it holds is drawn. */
export interface SizedAt extends JointAt {
	readonly size: number;
}
export interface SwapPose {
	/** Every joint in the model's own frame. */
	readonly bike: ReadonlyMap<string, SizedAt>;
	readonly rider: ReadonlyMap<string, SizedAt>;
	readonly armour: ReadonlyMap<string, SizedAt>;
}

export interface SwapRigs {
	/** The bike's joints and the rider's where the maker's own clip leaves them: which limb each part goes to, and how. */
	readonly bikeEnd: readonly StanceJoint[];
	readonly riderEnd: readonly StanceJoint[];
	/** The armour's joints as its file has them. */
	readonly armour: readonly StanceJoint[];
	/** Those that are on the bike's tail to begin with (#4276), and where on it. */
	readonly pipes?: ReadonlyMap<string, JointAt>;
	/** Its boots, that the rider has on from the start (#4277, by its joints' names), and where each is on the rider's foot. */
	readonly boots?: ReadonlyMap<string, JointAt>;
}
export interface Swap {
	/** Every joint `k` through the change: from the bike and rider as they are ridden now, to the armour in `stance` (its joints in one another). */
	at(
		k: number,
		bike: readonly StanceJoint[],
		rider: readonly StanceJoint[],
		stance: ReadonlyMap<string, JointAt>
	): SwapPose;
	/** Where the armour's own frame is in the model's: over where the rider sat. */
	seat(rider: readonly StanceJoint[], stance: ReadonlyMap<string, JointAt>): Vec3;
	/** What a part of the bike's goes at; null for a joint that holds none. */
	lock(part: string): Lock | null;
}

/** Every joint in the frame the first hangs in, from each in its parent. */
export function placed(joints: readonly StanceJoint[]): Map<string, JointAt> {
	const out = new Map<string, JointAt>();
	const by = new Map(joints.map((j) => [j.name, j]));
	const place = (j: StanceJoint): JointAt => {
		const known = out.get(j.name);
		if (known) return known;
		const over = j.parent === null ? undefined : by.get(j.parent);
		const at = over ? within(place(over), j) : { at: j.at, turn: j.turn };
		out.set(j.name, at);
		return at;
	};
	joints.forEach(place);
	return out;
}

/** What each joint of the armour's is of the rider's. */
const riders = (joint: string): string =>
	joint === 'pack' || joint.startsWith('pipe_') ? 'chest' : joint.replace('kneecap', 'lower_leg');
/** ...and each of the rider's of the armour's. */
const armours = (joint: string): string =>
	joint === 'ribs'
		? 'spine'
		: joint.startsWith('shoulder')
			? 'chest'
			: joint.replace('toe', 'foot');
const NEXT: Readonly<Record<string, string>> = {
	upper_arm: 'lower_arm',
	lower_arm: 'hand',
	upper_leg: 'lower_leg',
	lower_leg: 'foot'
};
const upperBody = (joint: string): boolean => /^(shoulder|upper_arm|lower_arm|hand)/.test(joint);

export function createSwap({ bikeEnd, riderEnd, armour, pipes, boots }: SwapRigs): Swap {
	const under = new Map(bikeEnd.map((j) => [j.name, j.parent]));
	const pieces = new Map(bikeEnd.map((j) => [j.name, pieceOf(j.name, under)]));
	const partEnd = placed(bikeEnd);
	const bodyEnd = placed(riderEnd);
	const file = placed(armour);
	/** The rider's joint, turned, when the armour's is as in its file. */
	const like = new Map<string, Quat>();
	for (const { name } of riderEnd) {
		const [limb, side] = [name.replace(/_[LR]$/, ''), name.slice(-2)];
		const end = bodyEnd.get(name)!;
		const next = NEXT[limb];
		const to = next && file.get(`${next}${side}`);
		const here = file.get(name);
		const turn =
			to && here
				? least(unit(sub(bodyEnd.get(`${next}${side}`)!.at, end.at)), unit(sub(to.at, here.at)))
				: limb === 'hand'
					? multiply(like.get(`lower_arm${side}`)!, back(bodyEnd.get(`lower_arm${side}`)!.turn))
					: NONE;
		like.set(name, multiply(turn, end.turn));
	}
	/** Each part's way round to how it ends up: always the same one. */
	const round = new Map<string, Quat>();

	return {
		lock: (part) => pieces.get(part)?.lock ?? null,
		seat(rider, stance) {
			const at = placed(rider).get('hips')!.at;
			const to = stance.get('hips')!.at;
			return v3(at.x - to.x, 0, at.z - to.z);
		},
		at(k, bike, rider, stance) {
			const up = ease(STAND[0], STAND[1], k);
			const arms = ease(ARMS[0], ARMS[1], k);
			const sat = placed(rider);
			const hips = sat.get('hips')!.at;
			const stands = placed(
				armour.map((j) => ({ ...j, ...(stance.get(j.name) ?? { at: j.at, turn: j.turn }) }))
			);
			const rises = stands.get('hips')!.at;
			const off = v3(hips.x - rises.x, 0, hips.z - rises.z);

			// ---- the body: from the saddle to the stance in one move, the hips over one spot ----
			const goal = (joint: string): Quat =>
				multiply(
					multiply(stands.get(armours(joint))!.turn, back(file.get(armours(joint))!.turn)),
					like.get(joint)!
				);
			const body = placed(
				rider.map((j) => {
					const over = j.parent === null ? null : goal(j.parent);
					const to = over ? multiply(back(over), goal(j.name)) : goal(j.name);
					const turn = slerp(j.turn, to, upperBody(j.name) ? arms : up);
					const at =
						j.name === 'hips' ? v3(hips.x, hips.y + (rises.y - hips.y) * up, hips.z) : j.at;
					return { ...j, at, turn };
				})
			);
			/** The armour's joints on it, its boots from the pegs to the ground in one move. */
			const dressed = (on: ReadonlyMap<string, JointAt>) => {
				const out = new Map<string, JointAt>();
				for (const j of armour) {
					const as = riders(j.name);
					const over = j.parent === null ? null : out.get(j.parent)!;
					const turn = multiply(
						multiply(on.get(as)!.turn, back(like.get(as)!)),
						file.get(j.name)!.turn
					);
					const slid = stance.get(j.name)?.at ?? j.at;
					const rests = mix(j.at, slid, up);
					const at = over ? add(over.at, rotateVector(over.turn, rests)) : on.get('hips')!.at;
					out.set(j.name, { at, turn });
				}
				return out;
			};
			const suit = dressed(body);
			const pegs = dressed(sat);
			for (const s of ['L', 'R'] as const) {
				const [thigh, shin, cap, foot] = [
					`upper_leg_${s}`,
					`lower_leg_${s}`,
					`kneecap_${s}`,
					`foot_${s}`
				] as const;
				const worn = boots?.get(foot);
				const booted = worn && within(sat.get(foot)!, worn);
				const to = mix((booted ?? pegs.get(foot)!).at, add(stands.get(foot)!.at, off), up);
				const [h, n, a] = [suit.get(thigh)!, suit.get(shin)!, suit.get(foot)!];
				const [la, lb] = [length(sub(n.at, h.at)), length(sub(a.at, n.at))];
				const span = sub(to, h.at);
				const far = clamp(length(span), Math.abs(la - lb) + 1e-3, la + lb - 1e-4);
				const u = unit(span);
				const bend = sub(n.at, h.at);
				const pole = unit(sub(bend, scale(u, dot(bend, u))));
				const along = (la * la - lb * lb + far * far) / (2 * far);
				const knee = add(
					h.at,
					add(scale(u, along), scale(pole, Math.sqrt(Math.max(0, la * la - along * along))))
				);
				const ankle = add(h.at, scale(u, far));
				const upper = least(unit(bend), unit(sub(knee, h.at)));
				const lower = least(unit(sub(a.at, n.at)), unit(sub(ankle, knee)));
				suit.set(thigh, { at: h.at, turn: multiply(upper, h.turn) });
				suit.set(shin, { at: knee, turn: multiply(lower, n.turn) });
				const bent = multiply(back(suit.get(thigh)!.turn), suit.get(shin)!.turn);
				const held = slerp(NONE, back(bent), 0.4);
				suit.set(cap, { at: knee, turn: multiply(suit.get(shin)!.turn, held) });
				// The boots are on already: from where they are to where they stand, in one move, with whatever leg.
				suit.set(
					foot,
					booted
						? { at: to, turn: slerp(booted.turn, stands.get(foot)!.turn, up) }
						: { at: ankle, turn: a.turn }
				);
			}

			// ---- the rider's limbs go to where the armour's will be, each before it is on ----
			const seen = new Map<string, SizedAt>();
			const tucked = k >= LOCKS.chest;
			for (const j of rider) {
				const was = body.get(j.name)!;
				const as = armours(j.name);
				const lock = lockOf(j.name, 'rider');
				const legs = lock === 'thigh' || lock.startsWith('shin');
				const fit = legs ? ease(0, LOCKS[lock] - 0.02, k) : ease(FIT[0], FIT[1], k);
				const limb = suit.get(j.name);
				// The rider's shin is the shorter: down far enough to stay in a boot that is on already.
				const boot =
					boots?.size && j.name.startsWith('lower_leg')
						? suit.get(as.replace('lower_leg', 'foot'))
						: null;
				const own =
					boot && limb
						? { ...limb, at: add(limb.at, scale(unit(sub(boot.at, limb.at)), SHORT)) }
						: limb;
				const on = suit.get(as)!;
				const turn = multiply(multiply(on.turn, back(file.get(as)!.turn)), like.get(j.name)!);
				// A joint the armour has not is as far from the one over it as it was.
				const over = own ? null : seen.get(j.parent!)!;
				const at = own ? mix(was.at, own.at, fit) : add(over!.at, rotateVector(over!.turn, j.at));
				const size = tucked && lock === 'pack' ? TUCK : 1;
				seen.set(j.name, { at, turn: slerp(was.turn, turn, fit), size });
			}

			// ---- the bike's parts ----
			const ridden = placed(bike);
			const parts = new Map<string, SizedAt>();
			const chest = suit.get('chest')!;
			const shoulder = (side: 1 | -1): Vec3 => {
				const { x, y, z } = SHOULDER_WHEEL.at;
				return add(
					chest.at,
					rotateVector(chest.turn, sub(v3(x * side, y, z), file.get('chest')!.at))
				);
			};
			/** The fork in a hand: its top there, turned about it by `turn`; and how far what is on its axle has still to go. */
			const fork = (side: 'L' | 'R') => {
				const [from, till] = SWING[side];
				const u = ease(from, till, k);
				const top = ridden.get(TOP[side])!.at;
				const [was, now] = [sat, seen].map((all) => all.get(`hand_${side}`)!.at) as [Vec3, Vec3];
				// Off its yoke, the hand closes on it over the first of the swing.
				const at = mix(add(top, sub(now, was)), now, ease(from, from + 0.16, k));
				const flat = (v: Vec3) => Math.atan2(v.z, -v.y);
				const [low, to] =
					side === 'L'
						? [ridden.get('Hub.Front')!.at, shoulder(1)]
						: [ridden.get('Part.suspencion_Der002')!.at, seen.get('lower_arm_R')!.at];
				const [a, b] = [flat(sub(low, top)), flat(sub(to, now))];
				// Up in front of them and over, never back under.
				const turn = turnAbout(X, -((b - a + 2 * Math.PI) % (2 * Math.PI)) * u);
				const there = add(at, rotateVector(turn, sub(low, top)));
				const off = side === 'L' ? sub(to, there) : v3(-0.05, 0, 0);
				return { top, at, turn, off: scale(off, side === 'L' ? ease(0.4, till, k) : u) };
			};
			const forks = { L: fork('L'), R: fork('R') };
			const carried = (side: 'L' | 'R', p: JointAt): JointAt => {
				const { top, at, turn, off } = forks[side];
				return {
					at: add(add(at, off), rotateVector(turn, sub(p.at, top))),
					turn: multiply(turn, p.turn)
				};
			};
			const gripped = (side: 'L' | 'R', p: JointAt): JointAt => {
				const [was, now] = [sat, seen].map((all) => all.get(`hand_${side}`)!) as [JointAt, JointAt];
				const off = back(was.turn);
				return within(now, {
					at: rotateVector(off, sub(p.at, was.at)),
					turn: multiply(off, p.turn)
				});
			};
			/** What is on a wheel, `hub` where that is now: as much smaller as it is by then. */
			const onWheel = (p: JointAt, hub: Vec3, to: Vec3, turn: Quat, small: number): SizedAt => ({
				at: add(to, scale(rotateVector(turn, sub(p.at, hub)), small)),
				turn: multiply(turn, p.turn),
				size: small
			});
			const rear = (() => {
				const u = ease(REAR[0], REAR[1], k);
				const hub = ridden.get('Hub.Rear')!.at;
				const [a, b] = [sub(hub, hips), sub(shoulder(-1), hips)];
				// From straight down, up behind them: a shoulder leant ahead of the hips is further round.
				const angle = (v: Vec3) => (Math.atan2(-v.z, -v.y) + 2 * Math.PI) % (2 * Math.PI);
				const swung = angle(a) + (angle(b) - angle(a)) * u;
				const far = Math.hypot(a.y, a.z) * (1 - u) + Math.hypot(b.y, b.z) * u;
				const to = v3(
					hips.x + a.x * (1 - u) + b.x * u,
					hips.y - Math.cos(swung) * far,
					hips.z - Math.sin(swung) * far
				);
				return { hub, to, u, turn: turnAbout(X, (angle(b) - angle(a)) * u) };
			})();
			for (const { name } of bike) {
				const p = ridden.get(name)!;
				const piece = pieces.get(name);
				if (!piece) {
					parts.set(name, { ...p, size: 1 });
					continue;
				}
				if (k >= LOCKS[piece.lock]) {
					parts.set(name, { ...p, size: 0 });
					continue;
				}
				if (piece.kind === 'fork_L' || piece.kind === 'fork_R') {
					const closer = BOLTED.test(name) ? ease(SWING.R[0], SWING.R[0] + 0.12, k) : 0;
					const on = { at: add(p.at, scale(CLOSER, closer)), turn: p.turn };
					parts.set(name, { ...carried(piece.kind === 'fork_L' ? 'L' : 'R', on), size: 1 });
				} else if (piece.kind === 'grip_L' || piece.kind === 'grip_R') {
					parts.set(name, { ...gripped(piece.kind === 'grip_L' ? 'L' : 'R', p), size: 1 });
				} else if (piece.kind === 'front') {
					const hub = ridden.get('Hub.Front')!.at;
					const to = carried('L', { at: hub, turn: NONE });
					const small = 1 + (SHOULDER_WHEEL.size - 1) * ease(0.4, SWING.L[1], k);
					parts.set(name, onWheel(p, hub, to.at, to.turn, small));
				} else if (piece.kind === 'rear') {
					const small = 1 + (SHOULDER_WHEEL.size - 1) * rear.u;
					parts.set(name, onWheel(p, rear.hub, rear.to, rear.turn, small));
				} else {
					const { to: limb, from, till, by, into = name, small = 1, shift } = piece.way;
					const u = ease(from, till, k);
					const end = partEnd.get(name)!;
					const spot = add(partEnd.get(into)!.at, shift ?? v3(0, 0, 0));
					const was = bodyEnd.get(limb)!;
					const now = seen.get(limb)!;
					const turned = multiply(now.turn, back(was.turn));
					const there = add(now.at, rotateVector(turned, sub(spot, was.at)));
					let full = multiply(multiply(turned, end.turn), back(p.turn));
					const ref = round.get(name) ?? (full.w < 0 ? minus(full) : full);
					round.set(name, ref);
					if (full.x * ref.x + full.y * ref.y + full.z * ref.z + full.w * ref.w < 0)
						full = minus(full);
					parts.set(name, {
						at: add(mix(p.at, there, u), scale(by, Math.sin(Math.PI * u))),
						turn: multiply(share(full, u), p.turn),
						size: 1 + (small - 1) * u
					});
				}
			}
			// ---- the exhaust pipes, the one pair, from the tail to the back ----
			for (const [name, on] of pipes ?? []) {
				const tail = within(ridden.get(PIPE_TAIL)!, on);
				suit.set(name, pipeBetween(tail, suit.get(name)!, ease(TAIL.from, TAIL.till, k)));
			}
			const sized = new Map([...suit].map(([n, j]) => [n, { ...j, size: 1 }]));
			return { bike: parts, rider: seen, armour: sized };
		}
	};
}

const minus = ({ x, y, z, w }: Quat): Quat => ({ x: -x, y: -y, z: -z, w: -w });
/** `k` of the turn `q`, the way round it says, short or long. */
function share(q: Quat, k: number): Quat {
	const s = Math.hypot(q.x, q.y, q.z);
	if (s < 1e-9) return NONE;
	return turnAbout(v3(q.x / s, q.y / s, q.z / s), 2 * Math.atan2(s, q.w) * k);
}

/** Each of `all` in the one over it: what its node is told. One drawn at no size carries nothing. */
export function inParents(
	joints: readonly StanceJoint[],
	all: ReadonlyMap<string, SizedAt>
): Map<string, SizedAt> {
	const out = new Map<string, SizedAt>();
	for (const { name, parent } of joints) {
		const j = all.get(name)!;
		const over = parent === null ? undefined : all.get(parent);
		if (!over || !over.size) {
			out.set(name, j);
			continue;
		}
		const off = back(over.turn);
		out.set(name, {
			at: scale(rotateVector(off, sub(j.at, over.at)), 1 / over.size),
			turn: multiply(off, j.turn),
			size: j.size / over.size
		});
	}
	return out;
}
