// What a Royal Command Battloid's pieces may do to each other as it moves (#3427).
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Meeting } from './modelParts.checks';

/** Its lights sit on it, and are pieces of their own. */
export const royalPiece = (joint: string, mesh: AbstractMesh): string => {
	const light = /(rounds|thrust|muzzle)$/.exec(mesh.name)?.[1];
	return light ? `${light}.${joint}` : joint;
};

/**
 * `[a, b, joint, gap, socket]` for a left side; the right is the same. A socket is as wide
 * as the two pieces' own seat and no more: the shield runs up past the elbow
 * beside the upper arm, the head is 2.3 m long and lies along the trunk, a kneecap's foot is 1.7 m long and sinks in the shin's top, a foot slides 1.7 m of
 * itself in the shin's hollow, and a lid lies along the whole of its pod.
 */
const PAIRS: readonly (readonly [string, string, string, number, number])[] = [
	['Arm', 'Body', 'Arm', 0.03, 0.9],
	['Fore', 'Arm', 'Fore', 0.02, 0.95],
	['Hand', 'Fore', 'Hand', 0.02, 0.7],
	['Fingers', 'Hand', 'Fingers', 0.02, 0.42],
	['Index', 'Hand', 'Index', 0.02, 0.42],
	['Fingers', 'Fore', 'Fingers', Infinity, 0.85],
	['Index', 'Fore', 'Index', Infinity, 0.85],
	['Fingers', 'Index', 'Index', Infinity, 0.75],
	['LidO', 'Body', 'LidO', 0.03, 1.5],
	['LidI', 'Body', 'LidI', 0.03, 1.5],
	['LidO', 'LidI', 'LidO', Infinity, 1.6],
	['Thigh', 'Body', 'Thigh', 0.03, 0.75],
	['Shin', 'Thigh', 'Shin', 0.03, 1.4],
	['Foot', 'Shin', 'Foot', 0.03, 1.75]
];

export const ROYAL_MEETINGS: readonly Meeting[] = [
	...PAIRS.flatMap(([a, b, joint, gap, socket]) =>
		(['L', 'R'] as const).map((side) => ({
			pieces: [`${a}.${side}`, b === 'Body' ? b : `${b}.${side}`] as const,
			joint: `${joint}.${side}`,
			gap,
			socket
		}))
	),
	{ pieces: ['Head', 'Body'], joint: 'Head', gap: 0.03, socket: 1.45 },
	// These never leave their seats.
	{ pieces: ['muzzle.Fore.R', 'Fore.R'], joint: 'Fore.R', gap: 0.05, socket: 9 },
	{ pieces: ['rounds.Body', 'Body'], joint: 'Body', gap: 0.03, socket: 9 },
	{ pieces: ['thrust.Body', 'Body'], joint: 'Body', gap: 0.03, socket: 9 }
];
