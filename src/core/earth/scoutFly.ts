/**
 * The Invid Scout's flight (#3301): slow, brief, on one ball of thrust.
 * Stubs: the tests come first.
 */
import type { CityLayout } from '../city/layout';
import type { Vec3 } from '../math';
import type { World } from '../world/world';
import type { OpenGround, Spot } from './openGround';

export const FLY = {
	speed: 5,
	climb: 4.5,
	sink: 3.5,
	swellMs: 700,
	outMs: 400,
	longestMs: 9000,
	restMs: 8000
} as const;

export interface Landing extends Spot {
	readonly roof?: number;
}
export interface Flight {
	readonly phase: 'swell' | 'air' | 'out';
	readonly ms: number;
	readonly to: Landing;
	readonly vy: number;
	readonly legs: number;
}
export interface Sky {
	readonly ground: OpenGround;
	roof(id: number): OpenGround | null;
	over(a: Spot, b: Spot): number;
	roofUnder(p: Vec3): number | undefined;
}
export function skyOf(
	_layout: CityLayout,
	_world: World,
	_fallen?: (building: number) => boolean
): Sky {
	return {
		ground: null as unknown as OpenGround,
		roof: () => null,
		over: () => 0,
		roofUnder: () => undefined
	};
}
/** How big its ball of thrust is, 0 (out) to 1. */
export const thrustOf = (_f: Flight | undefined): number => 0;
