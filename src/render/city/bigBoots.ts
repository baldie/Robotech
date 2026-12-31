// The rider's boots at the armour's size (#4277): the armour's own two, in every form. On the
// Cyclone they are drawn with the armour's mesh, as its exhaust pipes are (./cyclonePipes), and on
// foot out of the same file (./footBoots), so nothing is swapped and nothing changes size.
//
// Such a boot comes half way up the shin, so it is held there and not at the ankle: `HELD.up` over
// its sole, on the line of the shin. The leg over it is two bones as before, the lower one that
// much shorter, and what is left of the shin goes down inside the boot however it is bent. Where
// the bike or the road would be in the way, it is the foot that moves.
//
// Plain maths in the files' frame (glTF: the front +z, the rider's left +x), no scene. That they are
// the armour's is David's; where they sit is a guess (Taste.md).
import {
	add,
	clamp,
	dot,
	length,
	rotateVector,
	scale,
	sub,
	type Quat,
	type Vec3
} from '../../core/math';
import { carry, turnAbout, unit, type JointAt } from './cycloneRider';

// `view`: `?boots=big` (bigBoots.experiment.ts).
export const pickBigBoots = (search: string): boolean =>
	new URLSearchParams(search).get('boots')?.trim().toLowerCase() === 'big';

export type Side = 'L' | 'R';
export const BOOT_JOINTS = ['foot_L', 'foot_R'] as const;
const Y: Vec3 = { x: 0, y: 1, z: 0 };

/**
 * The armour's boots in its file (m, measured): the middle of each one's top, over the sole's
 * plane, and how far its toes point out (radians).
 */
export const BOOT_TOP: Readonly<
	Record<Side, { readonly x: number; readonly z: number; readonly toes: number }>
> = {
	L: { x: 0.25, z: -0.08, toes: 0.6 },
	R: { x: -0.23, z: -0.12, toes: 0.52 }
};
/** Where the shin holds a boot, over its sole (m); and the shin's middle there from its own joint's line, outward and ahead. */
const HELD = { up: 0.3, out: 0.02, ahead: -0.01 } as const;

export const outOf = (side: Side): 1 | -1 => (side === 'L' ? 1 : -1);

/** One boot, in the frame it is held in: turned as in the armour's file, from the middle of its shin `HELD.up` over its sole. */
export interface Boot {
	/** The armour's own joint for it. */
	readonly joint: JointAt;
	/** Its corners that are furthest out, all round: what may touch. */
	readonly round: readonly Vec3[];
	/** The middle of its sole. */
	readonly sole: Vec3;
}
export type Boots = Readonly<Record<Side, Boot>>;

/** A place in the armour's file, in the frame its boot is held in. */
export const heldFrom = (side: Side, { x, y, z }: Vec3): Vec3 => ({
	x: x - BOOT_TOP[side].x + outOf(side) * HELD.out,
	y: y - HELD.up,
	z: z - BOOT_TOP[side].z + HELD.ahead
});

/** The corners of `all` furthest out, in every direction of a ball's worth. */
function furthest(all: readonly Vec3[]): Vec3[] {
	const out = new Set<Vec3>();
	for (const y of [-1, -0.5, 0, 0.5, 1])
		for (let k = 0; k < 16; k++) {
			const a = (Math.PI * k) / 8;
			const flat = Math.sqrt(1 - Math.min(1, y * y) * 0.98);
			const way = { x: Math.sin(a) * flat, y, z: Math.cos(a) * flat };
			out.add(all.reduce((best, p) => (dot(p, way) > dot(best, way) ? p : best)));
		}
	return [...out];
}

/** The two boots from the armour's file: each one's corners there, and its joint. */
export function bootsOf(
	corners: Readonly<Record<Side, readonly Vec3[]>>,
	joints: Readonly<Record<Side, JointAt>>
): Boots {
	const boot = (side: Side): Boot => {
		const round = furthest(corners[side].map((p) => heldFrom(side, p)));
		const low = round.filter((p) => p.y < 0.02 - HELD.up);
		const mid = (k: 'x' | 'z') =>
			(Math.min(...low.map((p) => p[k])) + Math.max(...low.map((p) => p[k]))) / 2;
		return {
			joint: { at: heldFrom(side, joints[side].at), turn: joints[side].turn },
			round,
			sole: { x: mid('x'), y: -HELD.up, z: mid('z') }
		};
	};
	return { L: boot('L'), R: boot('R') };
}

/** How far up the shin, as a share of it from the knee, a boot is held whose sole is where the rider's own was, `sole` under the ankle (m). */
export const heldAt = (shin: number, sole: number): number => 1 - (HELD.up - sole) / shin;

/** Stood flat with its toes `toes` out (radians), as a boot in the armour's file is turned. */
export const pointed = (side: Side, toes: number): Quat =>
	turnAbout(Y, outOf(side) * (toes - BOOT_TOP[side].toes));

/** Where a boot is held when the middle of its sole is at `sole`, turned by `turn`. */
export const heldOver = (boot: Boot, sole: Vec3, turn: Quat): JointAt => ({
	at: sub(sole, rotateVector(turn, boot.sole)),
	turn
});

/** How far under `over` the lowest of a boot comes, up `up`: 0 with all of it over that. */
export function sunk(boot: Boot, { at, turn }: JointAt, up: Vec3, over: number): number {
	let least = Infinity;
	for (const p of boot.round) least = Math.min(least, dot(rotateVector(turn, p), up));
	return Math.max(0, over - (dot(at, up) + least));
}

/** A leg from the hip `from` to a boot at `to`, its two bones `la` and `lb` long, the knee toward `pole`: each bone's end. */
export function legTo(
	from: Vec3,
	to: Vec3,
	la: number,
	lb: number,
	pole: Vec3
): { readonly knee: Vec3; readonly end: Vec3 } {
	const span = sub(to, from);
	const far = clamp(length(span), Math.abs(la - lb) + 1e-3, (la + lb) * 0.999);
	const u = unit(span);
	const side = unit(sub(pole, scale(u, dot(pole, u))));
	const along = (la * la - lb * lb + far * far) / (2 * far);
	const knee = add(scale(u, along), scale(side, Math.sqrt(Math.max(0, la * la - along * along))));
	return { knee: add(from, knee), end: add(from, scale(u, far)) };
}

/** The turn that takes a bone from `a` to `b`, its plane square to `was` before and `now` after. */
export const swung = (a: Vec3, was: Vec3, b: Vec3, now: Vec3): Quat =>
	carry(unit(a), was, unit(b), now);
