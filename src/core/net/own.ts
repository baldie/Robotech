/** Stub (#2432): what two states of one player's own record differ by. */
import type { Machine, Player } from '../players/world';
import { SOLO, type PlayerId } from '../players/id';
import type { Run } from '../run';

export interface Own {
	readonly player: Player;
	readonly machine: Machine;
}
export interface PoseError {
	readonly metres: number;
	readonly radians: number;
}
export const EPSILON = 1e-4;
export const TOLERANCE: PoseError = { metres: 0.01, radians: 0.001 };

export function ownOf(_run: Run, _me: PlayerId = SOLO): Own {
	return { player: {}, machine: {} } as unknown as Own;
}
export function near(_a: unknown, _b: unknown): boolean {
	return true;
}
export function ownHash(_run: Run, _me: PlayerId = SOLO): string {
	return '';
}
export function poseError(_a: Run, _b: Run): PoseError {
	return { metres: 0, radians: 0 };
}
export function isDesync(_error: PoseError): boolean {
	return false;
}
