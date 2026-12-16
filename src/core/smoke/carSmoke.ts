/**
 * A damaged car smokes from under its bonnet (#1497). Typed stubs: the tests
 * come first (the TDD gate, #1557); the code lands in the next commit.
 */
import type { CarClass, DriveTuning, MovedCar, ParkedCar } from '../drive/drive';
import type { Vec3 } from '../math';
import { createSmokeSystem, type SmokeSystem } from './system';

export const CAR_SMOKE = {
	puffs: { desktop: 0, lowPower: 0 },
	sources: { desktop: 0, lowPower: 0 }
} as const;

export function smokeLevel(_health: number, _full: number, _dead: boolean): number {
	return 0;
}

export function smokeRate(_level: number): number {
	return 0;
}

export function bonnet(car: { readonly x: number; readonly y: number; readonly z: number }): Vec3 {
	return { x: car.x, y: car.y, z: car.z };
}

export interface SmokeSource {
	readonly id: number;
	readonly at: Vec3;
	readonly cls: CarClass;
	readonly level: number;
}

export function carSmokeSources(
	_drive: (MovedCar & { readonly cls: CarClass }) | null | undefined,
	_pose: { readonly position: Vec3; readonly facing: number } | null,
	_moved: readonly MovedCar[] | undefined,
	_parked: readonly ParkedCar[],
	_wrecked: (id: number) => boolean,
	_eye: Vec3,
	_n: number,
	_t?: DriveTuning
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

export function createCarSmoke({ rnd }: { lowPower: boolean; rnd: () => number }): CarSmoke {
	const system = createSmokeSystem(1, rnd);
	return { system, capacity: 1, sources: 0, step() {}, busy: false, reset() {} };
}
