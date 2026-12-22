/** Cars shared between the players in a room (#2489). Typed stubs. */
import type { Drive, MovedCar, ParkedCar } from '../../drive';
import type { RemotePlayer } from './client';
import type { CarDown, CarUp, Pose, SeatId } from './messages';

/** What of a page's run and rules its cars are read from. */
export interface CarWorld {
	readonly drive?: Drive | null | undefined;
	readonly cars?: readonly MovedCar[] | undefined;
	/** The city's drivable cars, by id (`rules.drive.cars`). */
	readonly stock: readonly ParkedCar[];
}

export interface RoomCars {
	join(seat: SeatId): void;
	leave(seat: SeatId): void;
	/** A seat's pose heard: the pose as the others may see it. */
	pose(seat: SeatId, pose: Pose): Pose;
	/** The cars a seat changed. */
	up(seat: SeatId, cars: readonly CarUp[]): void;
	/** What to tell a seat in this snapshot. */
	down(seat: SeatId): readonly CarDown[];
	/** One more car told to everyone again, in case a snapshot was lost. */
	again(): void;
	readonly count: number;
}

export const CARS_MOST = 1024;
export const CARS_A_SNAP = 16;

export function carKey(_car: Pick<ParkedCar, 'x' | 'y' | 'z'>): number {
	return 0;
}

export function createRoomCars(): RoomCars {
	return {
		join() {},
		leave() {},
		pose: (_, pose) => pose,
		up() {},
		down: () => [],
		again() {},
		count: 0
	};
}

export function drawnCars(
	cars: readonly MovedCar[] | undefined,
	_remotes: readonly RemotePlayer[],
	_stock: readonly ParkedCar[]
): readonly MovedCar[] | undefined {
	return cars;
}
