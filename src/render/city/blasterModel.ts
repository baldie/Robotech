// The pilot's hand blaster (#2896), a stand-in made of a few boxes: a stubby
// sidearm with one lit strip, no particular pistol of the show's (nothing in
// Canon.md names one). It is skinned whole to one hand of the pilot's rig, so
// it goes where the fist does, inked, shaded and shadowed as the pilot is, in
// one draw. A look guess (taste:materials), not yet seen by David.
import type { PilotPrimitive } from './pilotGeometry';

/** One box: its middle and half size along the barrel, up from the grip, and across (m), and its colour. */
interface Block {
	readonly at: readonly [number, number, number];
	readonly half: readonly [number, number, number];
	readonly color: readonly [number, number, number];
}

const DARK = [0.2, 0.22, 0.25] as const;
const PALE = [0.62, 0.65, 0.66] as const;
const LIT = [1, 0.74, 0.3] as const;

const BLOCKS: readonly Block[] = [
	// The grip, in the fist, and the body over it.
	{ at: [0, -0.02, 0], half: [0.018, 0.055, 0.014], color: DARK },
	{ at: [0.045, 0.055, 0], half: [0.085, 0.026, 0.02], color: PALE },
	// The barrel, its muzzle a touch wider, and the lit strip along the top.
	{ at: [0.165, 0.06, 0], half: [0.04, 0.013, 0.013], color: DARK },
	{ at: [0.21, 0.06, 0], half: [0.01, 0.018, 0.018], color: PALE },
	{ at: [0.03, 0.083, 0], half: [0.05, 0.004, 0.009], color: LIT }
];

/** Each face of a box: its four corners by sign, wound the same way. */
const FACES: readonly (readonly (readonly [number, number, number])[])[] = [
	[
		[1, -1, -1],
		[1, 1, -1],
		[1, 1, 1],
		[1, -1, 1]
	],
	[
		[-1, -1, 1],
		[-1, 1, 1],
		[-1, 1, -1],
		[-1, -1, -1]
	],
	[
		[-1, 1, -1],
		[-1, 1, 1],
		[1, 1, 1],
		[1, 1, -1]
	],
	[
		[-1, -1, 1],
		[-1, -1, -1],
		[1, -1, -1],
		[1, -1, 1]
	],
	[
		[-1, -1, 1],
		[1, -1, 1],
		[1, 1, 1],
		[-1, 1, 1]
	],
	[
		[1, -1, -1],
		[-1, -1, -1],
		[-1, 1, -1],
		[1, 1, -1]
	]
];

/** Triangles it draws. */
export const BLASTER_TRIANGLES = BLOCKS.length * FACES.length * 2;

/**
 * The blaster as the rig's primitives, in the fist at `grip` (m, the hand
 * joint's own frame) of the hand whose joint is `joint` in the skin. There the
 * fingers run out along the arm (`out`, -1 the right's -x, 1 the left's +x)
 * and the thumb is at +z: the barrel along the one, its top to the other.
 * `toBind` takes a point of the joint's frame to the model's bind pose, which
 * may be turned from it.
 */
export function blasterPrimitives(
	grip: readonly [number, number, number],
	out: 1 | -1,
	joint: number,
	toBind: (x: number, y: number, z: number) => readonly [number, number, number]
): PilotPrimitive[] {
	return BLOCKS.map(({ at, half, color }) => {
		const positions: number[] = [];
		const indices: number[] = [];
		for (const face of FACES) {
			const first = positions.length / 3;
			for (const [a, b, c] of face) {
				const along = at[0] + a * half[0];
				const up = at[1] + b * half[1];
				const across = at[2] + c * half[2];
				positions.push(...toBind(grip[0] + out * along, grip[1] + across, grip[2] + up));
			}
			indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
		}
		const n = positions.length / 3;
		return {
			material: 'blaster',
			color,
			positions,
			indices,
			joints: Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : joint)),
			weights: Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1))
		};
	});
}
