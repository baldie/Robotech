/* eslint-disable @typescript-eslint/no-unused-vars -- typed stubs for the test-only commit (#1557) */
/**
 * A damaged car smokes from under its bonnet (#1497). STUB for the test-only
 * commit: typed, every function returning nothing or the wrong value, so the
 * tests load and fail on an assertion. The next commit builds it.
 */
import {
	DRIVE,
	type CarClass,
	type DriveTuning,
	type MovedCar,
	type ParkedCar
} from '../drive/drive';
import type { Vec3 } from '../math';
import { createSmokeSystem, type SmokeSystem } from './system';

export const CAR_SMOKE = {
	puffs: { desktop: 0, lowPower: 0 },
	sources: { desktop: 0, lowPower: 0 }
} as const;

/** Stub: never smokes. */
export function smokeLevel(_health: number, _full: number, _dead: boolean): number {
	return 0;
}

/** Stub: no puffs. */
export function smokeRate(_level: number): number {
	return 0;
}

/** Stub: the car's own middle. */
export function bonnet(car: {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly heading: number;
	readonly hd: number;
	readonly h: number;
}): Vec3 {
	return { x: car.x, y: car.y, z: car.z };
}

export interface SmokeSource {
	readonly id: number;
	readonly at: Vec3;
	readonly cls: CarClass;
	readonly level: number;
}

/** Stub: no car smokes. */
export function carSmokeSources(
	_drive: (MovedCar & { readonly cls: CarClass }) | null | undefined,
	_pose: { readonly position: Vec3; readonly facing: number } | null,
	_moved: readonly MovedCar[] | undefined,
	_parked: readonly ParkedCar[],
	_wrecked: (id: number) => boolean,
	_eye: Vec3,
	_n: number,
	_t: DriveTuning = DRIVE
): SmokeSource[] {
	return [];
}

export interface CarSmoke {
	readonly system: SmokeSystem;
	readonly capacity: number;
	readonly sources: number;
	step(now: number, dt: number, sources: readonly SmokeSource[]): void;
	readonly busy: boolean;
	reset(): void;
}

/** Stub: an empty pool that never puffs. */
export function createCarSmoke({ rnd }: { lowPower: boolean; rnd: () => number }): CarSmoke {
	const system = createSmokeSystem(0, rnd);
	return {
		system,
		capacity: 0,
		sources: 0,
		step() {},
		busy: false,
		reset() {}
	};
}
