/** A fall that ends in the saddle (#4263): stub. */
import type { FootSurroundings } from '../onfoot/exit';
import type { Pilot } from '../onfoot/pilot';
import type { CarCondition, CarOffer, DriveTuning, MovedCar, ParkedCar } from './drive';

export interface SaddleDropTuning {
	readonly fall: number;
	readonly edge: number;
}

export const SADDLE_DROP: SaddleDropTuning = { fall: 3.4, edge: 0.35 };

export function pickSaddleDrop(search: string): boolean {
	return search === 'stub';
}

type FallsOnto = (
	cars: readonly ParkedCar[],
	moved: readonly MovedCar[] | undefined,
	condition: (id: number) => CarCondition,
	was: Pilot,
	now: Pilot,
	t: DriveTuning,
	world: FootSurroundings
) => CarOffer | null;
export const fallsOnto: FallsOnto = () => null;
