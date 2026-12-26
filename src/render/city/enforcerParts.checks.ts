// What an Enforcer's pieces may do to each other as it moves (#3247).
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Meeting } from './modelParts.checks';

/** Its lights sit on it, and are pieces of their own. */
export const enforcerPiece = (joint: string, mesh: AbstractMesh): string =>
	mesh.name.endsWith('chin')
		? 'Chin'
		: /port\d$/.test(mesh.name)
			? joint.replace('Gun', 'Ports')
			: joint;

/**
 * `[a, b, joint, gap, socket]` for a left side; the right is the same. A socket is as wide
 * as the two pieces' own seat and no more: a gun's barrel is 1.7 m from its middle to its
 * rim, a knee turns at the back edge of a face 1.5 m long, and a claw lies along the hand.
 */
const PAIRS: readonly (readonly [string, string, string, number, number])[] = [
	['Gun', 'Body', 'Gun', 0.03, 1.8],
	['Ports', 'Gun', 'Gun', 0.03, 9],
	['Arm', 'Body', 'Arm', 0.03, 1.15],
	['Fore', 'Arm', 'Fore', 0.03, 0.5],
	['Claw1', 'Fore', 'Claw1', 0.02, 0.8],
	['Claw2', 'Fore', 'Claw2', 0.02, 0.8],
	['Claw3', 'Fore', 'Claw3', 0.02, 0.8],
	['Thigh', 'Body', 'Thigh', 0.03, 1],
	['Shin', 'Thigh', 'Shin', 0.03, 1.55],
	['Heel', 'Shin', 'Heel', 0.03, 0.8],
	['Toe', 'Shin', 'Toe', 0.03, 1.25]
];

export const ENFORCER_MEETINGS: readonly Meeting[] = [
	...PAIRS.flatMap(([a, b, joint, gap, socket]) =>
		(['L', 'R'] as const).map((side) => ({
			pieces: [`${a}.${side}`, b === 'Body' ? b : `${b}.${side}`] as const,
			joint: `${joint}.${side}`,
			gap,
			socket
		}))
	),
	// These never leave their seats.
	{ pieces: ['Eye', 'Body'], joint: 'Eye', gap: 0.03, socket: 9 },
	{ pieces: ['Chin', 'Body'], joint: 'Body', gap: 0.03, socket: 9 }
];
