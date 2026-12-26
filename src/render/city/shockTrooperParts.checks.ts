// What a Shock Trooper's pieces may do to each other as it moves (#3246).
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Meeting } from './modelParts.checks';

/** The gun mounts and the caps ride on the body, and are pieces of their own. */
export const trooperPiece = (joint: string, mesh: AbstractMesh): string =>
	joint === 'Body' && mesh.name.endsWith('guns')
		? 'Mounts'
		: joint === 'Body' && mesh.name.endsWith('caps')
			? 'Caps'
			: joint.startsWith('Gun') && mesh.name.endsWith('muzzles')
				? joint.replace('Gun', 'Muzzle')
				: joint;

/** `[a, b, joint, gap, socket]` for a left side; the right is the same. */
const PAIRS: readonly (readonly [string, string, string, number, number])[] = [
	['Arm', 'Body', 'Arm', 0.02, 0.48],
	['Fore', 'Arm', 'Fore', 0.02, 0.3],
	['Claw1', 'Fore', 'Claw1', 0.01, 0.35],
	['Claw2', 'Fore', 'Claw2', 0.01, 0.35],
	['Claw3', 'Fore', 'Claw3', 0.01, 0.35],
	['Thigh', 'Body', 'Thigh', 0.02, 0.74],
	['Shin', 'Thigh', 'Shin', 0.02, 0.45],
	['Toe', 'Shin', 'Toe', 0.01, 0.42],
	['Heel', 'Shin', 'Heel', 0.01, 0.42],
	// Under the shoulder's ball, where nobody sees, its thigh comes up against it.
	['Arm', 'Thigh', 'Arm', Infinity, 0.42]
];
const GUNS: typeof PAIRS = [['Gun', 'Mounts', 'Gun', 0.01, 0.35]];
const ONE = new Set(['Body', 'Mounts', 'Caps']);

export function trooperMeetings(guns: boolean): readonly Meeting[] {
	const both = [...PAIRS, ...(guns ? GUNS : [])].flatMap(([a, b, joint, gap, socket]) =>
		(['L', 'R'] as const).map((side) => ({
			pieces: [`${a}.${side}`, ONE.has(b) ? b : `${b}.${side}`] as const,
			joint: `${joint}.${side}`,
			gap,
			socket
		}))
	);
	// These never turn on the body: their whole seat is a socket.
	const fixed: Meeting[] = [
		{ pieces: ['Eye', 'Body'], joint: 'Eye', gap: 0.02, socket: 9 },
		{ pieces: [guns ? 'Mounts' : 'Caps', 'Body'], joint: 'Body', gap: 0.01, socket: 9 }
	];
	const lit: Meeting[] = (guns ? (['L', 'R'] as const) : []).map((side) => ({
		pieces: [`Muzzle.${side}`, `Gun.${side}`],
		joint: `Gun.${side}`,
		gap: 0.03,
		socket: 9
	}));
	return [...both, ...fixed, ...lit];
}
