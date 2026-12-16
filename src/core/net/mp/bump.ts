/**
 * Players bump softly (#1788). Stub: the shapes only, so the tests fail on
 * behaviour, not on a missing file. The rule lands in the next commit.
 */
import type { CityLayout } from '../../city/layout';
import { PILOT } from '../../onfoot/pilot';

export const BUMP = { slow: 0.5, ramp: 0.5, lotFade: 2 } as const;

export const BODY_RADIUS = { pilot: PILOT.radius, guardian: 3, battloid: 2.5, fighter: 3 } as const;

export interface BumpBody {
	readonly id: number;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly vx: number;
	readonly vz: number;
	readonly r: number;
	readonly flying: boolean;
}

export type GroundsWeight = (x: number, y: number, z: number) => number;

export interface BumpStep {
	readonly scales: ReadonlyMap<number, number>;
	readonly brushes: readonly (readonly [number, number])[];
}

export function bumpStep(
	bodies: readonly BumpBody[],
	_grounds: GroundsWeight,
	_on = true
): BumpStep {
	return { scales: new Map(bodies.map((b) => [b.id, 1])), brushes: [] };
}

export function pickBump(_search: string): boolean {
	return true;
}

export function carHarmsMachine(_driver: number | null, _owner: number | null): boolean {
	return true;
}

export function spacyGroundsOf(_layout: CityLayout): GroundsWeight {
	return () => 1;
}
