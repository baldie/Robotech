/**
 * The opening on Earth (#2913; the design is #2734, beats 1 to 5): what stands
 * and walks where, when, and from where it is seen. Stubs: the tests come first.
 */
import type { Carried } from '../continue/continue';
import type { Vec3 } from '../math';
import type { Spot } from './passage';

export type OpeningPhase = 'land' | 'yard' | 'start' | 'turn';

export interface Opening {
	readonly phase: OpeningPhase;
	readonly ms: number;
	readonly walkMs: number;
	readonly seed: number;
	readonly carried?: Carried;
}

export interface Pose extends Spot {
	readonly y: number;
	readonly heading: number;
	readonly speed: number;
	readonly walked: number;
	readonly sees: boolean;
}

export const OPENING = {
	landMs: 6400,
	startMs: 2000,
	turnMs: 2800,
	deafMs: 600,
	beatMs: 500,
	aboutMs: 420,
	patrol: 5
} as const;

export const openingStart = (): Spot & { heading: number } => ({ x: 0, z: 0, heading: 0 });
export const openingBike = (): Vec3 & { heading: number } => ({ x: 0, y: 0, z: 0, heading: 0 });
export const openingCell = (): Vec3 => ({ x: 0, y: 0, z: 0 });
export function posesAt(_o: Pick<Opening, 'phase' | 'ms' | 'walkMs'>): readonly Pose[] {
	return [];
}
export function openingView(
	_o: Opening | undefined,
	_alpha: number
): { eye: Vec3; target: Vec3; near: number | null } | null {
	return null;
}
export function gazeAt(_o: Opening | undefined, _alpha: number): { from: Vec3; to: Vec3 } | null {
	return null;
}
