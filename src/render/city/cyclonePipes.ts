// The exhaust pipes of the Cyclone (#4276): the armour's two, on the bike as well. They are one
// pair, drawn with the armour's mesh in both forms, each on a joint of its own (`pipe_L`,
// `pipe_R`), so they go from the tail to the back in one move and nothing swaps. The bike's own
// slim two stay in its file on a joint of theirs (`SLIM_PIPES`), undrawn.
//
// Plain maths in the files' frame (glTF: the front +z, the rider's left +x), no scene: the bake
// (tools/assets/pipes.ts) finds the pipes by the same numbers.
//
// That they are the armour's, on both, is David's; how they fit the bike is a guess (Taste.md).
import {
	add,
	length,
	multiply,
	rotateVector,
	scale,
	dot,
	sub,
	type Quat,
	type Vec3
} from '../../core/math';
import { carry, turnAbout, unit, type JointAt } from './cycloneRider';

export type PipeSide = 'L' | 'R';
export const PIPE_JOINTS = ['pipe_L', 'pipe_R'] as const;
/** The bike's own two, by the joint the bake puts them on, and the part of the bike both pairs hang from. */
export const SLIM_PIPES = 'Part.Pipes';
export const PIPE_TAIL = 'Part.Turbina002';

/** The armour's pipes in its file (m, measured): the middle of each mouth, and which way it points. */
export const PIPE: Readonly<Record<PipeSide, { readonly mouth: Vec3; readonly out: Vec3 }>> = {
	L: { mouth: { x: 0.13, y: 1.201, z: -0.541 }, out: { x: 0.1116, y: -0.7949, z: -0.5964 } },
	R: { mouth: { x: -0.225, y: 1.212, z: -0.549 }, out: { x: -0.1533, y: -0.7701, z: -0.6193 } }
};
/** How far out from its middle a pipe reaches, and how far up from its mouth it is straight (m). */
export const PIPE_SIZE = { reach: 0.104, straight: 0.315 } as const;
/** Where a pipe bends in towards the back, for the left one: up in the print's own body, out of sight. */
export const PIPE_BEND: Vec3 = { x: -1, y: 0.35, z: 0.35 };

/**
 * On the bike, the left one's: its mouth, which way that points, and which way its bend goes, in
 * to the side of the tail. As big as on the armour, so they sit out beside the rear wheel, which
 * comes up between them by 13 cm on the hardest landing.
 */
const ON_BIKE = {
	mouth: { x: 0.25, y: 0.88, z: -0.96 },
	out: { x: 0, y: 0.06, z: -1 },
	bend: { x: -4, y: 1, z: 0.3 }
} as const;
/** Swung out behind on its way from the tail to the back (m), as the tail is. */
const SWUNG: Vec3 = { x: 0, y: 0, z: -0.12 };

// `view`: `?pipes=old` brings back the bike's own slim pipes, and the armour's coming with its engines.
export const pickNewPipes = (search: string): boolean =>
	new URLSearchParams(search).get('pipes')?.trim().toLowerCase() !== 'old';

const mirrored = (v: Vec3, side: PipeSide): Vec3 => (side === 'L' ? v : { ...v, x: -v.x });
const square = (v: Vec3, to: Vec3): Vec3 => unit(sub(v, scale(to, dot(v, to))));

/** A pipe's bend, square to it. */
export const bendOf = (side: PipeSide): Vec3 =>
	square(mirrored(PIPE_BEND, side), unit(PIPE[side].out));

/** Where a pipe's joint is on the bike, in its frame, from where it is in the armour's file. */
export function pipeOnBike(side: PipeSide, inFile: JointAt): JointAt {
	const { mouth, out } = PIPE[side];
	const to = unit(mirrored(ON_BIKE.out, side));
	const turn = carry(unit(out), bendOf(side), to, square(mirrored(ON_BIKE.bend, side), to));
	return {
		at: add(mirrored(ON_BIKE.mouth, side), rotateVector(turn, sub(inFile.at, mouth))),
		turn: multiply(turn, inFile.turn)
	};
}

/** A pipe `u` of the way from the tail to the back, the short way round. */
export function pipeBetween(tail: JointAt, pack: JointAt, u: number): JointAt {
	const by = multiply(pack.turn, { ...negated(tail.turn), w: tail.turn.w });
	const way: Quat = by.w < 0 ? { ...negated(by), w: -by.w } : by;
	const axis = { x: way.x, y: way.y, z: way.z };
	const angle = 2 * Math.atan2(length(axis), way.w) * u;
	return {
		at: add(add(scale(tail.at, 1 - u), scale(pack.at, u)), scale(SWUNG, Math.sin(Math.PI * u))),
		turn: length(axis) < 1e-6 ? pack.turn : multiply(turnAbout(unit(axis), angle), tail.turn)
	};
}
const negated = ({ x, y, z }: Vec3): Vec3 => ({ x: -x, y: -y, z: -z });
