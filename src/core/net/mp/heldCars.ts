/**
 * A car another player's Battloid holds or has thrown, as this page draws it (#3006).
 */
import type { MovedCar, ParkedCar } from '../../drive';
import type { RemotePlayer } from './client';
import type { Pose, SeatId } from './messages';

export interface HeldCars {
	/** The run's moved cars, those in another's hand or air where their thrower is drawn. */
	frame(
		cars: readonly MovedCar[],
		remotes: readonly RemotePlayer[],
		latest: (id: SeatId) => Pose | null,
		stock: readonly ParkedCar[]
	): readonly MovedCar[];
}

export function createHeldCars(): HeldCars {
	return { frame: (cars) => cars };
}
