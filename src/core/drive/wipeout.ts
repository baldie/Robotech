import type { FootSurroundings } from '../onfoot/exit';
import type { Pilot, PilotTuning } from '../onfoot/pilot';
import type { CarTilt, Drive, MovedCar, ParkedCar } from './drive';
import type { WheelieTuning } from './wheelie';

/** How it lies on its side (m, radians). */
export const LYING = { roll: 1.06, lift: 0.1 } as const;

export function goingOver(tilt: CarTilt | undefined): boolean {
	void tilt;
	return false;
}

export function lies(tilt: CarTilt | undefined): boolean {
	void tilt;
	return false;
}

export function fallStep(tilt: CarTilt, dt: number): CarTilt {
	void dt;
	return tilt;
}

export function wipeout(
	d: Drive,
	car: Pick<ParkedCar, 'hw' | 'hd'>,
	world: FootSurroundings,
	was: Pilot,
	foot: PilotTuning,
	clock: number,
	t: WheelieTuning
): { readonly pilot: Pilot; readonly car: MovedCar } | null {
	void [d, car, world, was, foot, clock, t];
	return null;
}
