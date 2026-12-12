/**
 * Riding the tram (#932): the pilot on foot boards the train at a station
 * while it waits there, rides it along the beam standing in a car, and gets
 * off at any stop, each on the Use key, as the Veritech is boarded. Riding,
 * the pilot is carried with the car every fixed step: their place in it is
 * kept as an offset from the train's middle, so nothing slides and nothing
 * falls through, and the camera, following the pilot, follows the car.
 *
 * The train's time is the run's clock (`trainState`, levels.ts), and the
 * city's draw takes the same clock while the run is live, so the car the
 * pilot stands in is the car drawn. Engine-free, on the run's fixed steps.
 * Standard; `?tramride=off` is the kill switch: the train runs, nobody rides.
 */
import {
	PLATFORM_EDGE,
	platformTop,
	TRAIN_LENGTH,
	TRAM,
	trainState,
	type Station,
	type Tram
} from '../city/levels';
import { clamp } from '../math';
import { ridePilot, type FootIntent, type Pilot, type PilotTuning } from './pilot';

/** The pilot in the train (#932): where in it they stand. */
export interface TramRide {
	/** Along x from the train's middle, inside one car. */
	readonly dx: number;
	/** Across from the beam's crown: inside the car, toward the side boarded from. */
	readonly dz: number;
}

export const TRAM_RIDE = {
	/** How far (m) off the platform's top the soles may be and still board. */
	standing: 0.35,
	/** Kept this far (m) inside a car's ends. */
	endRoom: 1.4,
	/** Where in the car the pilot stands, across from its middle (m), and the car's own half width. */
	inCar: 0.7,
	/** Off the car, set down this far (m) out from the platform's inner edge. */
	stepOff: 1.6
} as const;

/** The train's middle and the stop it waits at, `ms` into the run. */
const stateAt = (tram: Tram, ms: number) => trainState(tram, ms / 1000);

/** Whether the pilot stands on one of `station`'s platforms. */
function onPlatform(tram: Tram, station: Station, pilot: Pilot): boolean {
	const { x, y, z } = pilot.position;
	const off = Math.abs(z - tram.z);
	return (
		pilot.grounded &&
		x >= station.x0 &&
		x <= station.x1 &&
		off >= PLATFORM_EDGE - 0.01 &&
		off <= PLATFORM_EDGE + TRAM.platform + 0.01 &&
		Math.abs(y - platformTop(tram)) <= TRAM_RIDE.standing
	);
}

/** Each car's span along x from the train's middle. */
function cars(): { a: number; b: number }[] {
	const out: { a: number; b: number }[] = [];
	let a = -TRAIN_LENGTH / 2;
	for (let i = 0; i < TRAM.cars; i++) {
		out.push({ a, b: a + TRAM.car.length });
		a += TRAM.car.length + TRAM.car.gap;
	}
	return out;
}

/**
 * Where the pilot would stand in the train boarding now, or null when they
 * cannot: not on a platform of the station the train waits at, or beyond its
 * ends. They step into the car beside them, as far along as they stood.
 */
export function tramBoarding(tram: Tram, pilot: Pilot, ms: number): TramRide | null {
	const { x, stop } = stateAt(tram, ms);
	const station = tram.stations[stop];
	if (!station || !onPlatform(tram, station, pilot)) return null;
	const along = pilot.position.x - x;
	if (Math.abs(along) > TRAIN_LENGTH / 2) return null;
	const room = TRAM_RIDE.endRoom;
	const car = cars().reduce((best, c) => {
		const d = (c: { a: number; b: number }) => Math.max(c.a - along, along - c.b, 0);
		return d(c) < d(best) ? c : best;
	});
	const side = Math.sign(pilot.position.z - tram.z) || 1;
	return { dx: clamp(along, car.a + room, car.b - room), dz: side * TRAM_RIDE.inCar };
}

/** Whether the train waits at a station now, so a rider may get off. */
export function tramStopped(tram: Tram, ms: number): boolean {
	return stateAt(tram, ms).stop >= 0;
}

/** Where a rider stands `ms` into the run: carried with the car. */
export function tramSpot(tram: Tram, ride: TramRide, ms: number) {
	const { x } = stateAt(tram, ms);
	return { x: x + ride.dx, y: platformTop(tram), z: tram.z + ride.dz };
}

/**
 * One step riding (#932): the pilot stands where they stand in the car, the
 * car where the train is at `ms`. The look turns; nothing else in the intent
 * counts, as in a lift car (#634).
 */
export function ridingPilot(
	tram: Tram,
	ride: TramRide,
	pilot: Pilot,
	intent: FootIntent,
	ms: number,
	dtMs: number,
	tuning: PilotTuning
): Pilot {
	const at = tramSpot(tram, ride, ms);
	return ridePilot({ ...pilot, position: at }, intent, at.y, dtMs, tuning);
}

/**
 * Getting off (#932): at the station the train waits at, onto the platform on
 * the side its stair is, so the pilot can always walk down; as far along as
 * they stood in the car, inside the platform's ends. Null while it runs.
 */
export function tramAlighting(tram: Tram, ride: TramRide, pilot: Pilot, ms: number): Pilot | null {
	const { x, stop } = stateAt(tram, ms);
	const station = tram.stations[stop];
	if (!station) return null;
	const side = station.stair.side;
	const along = clamp(x + ride.dx, station.x0 + 1, station.x1 - 1);
	return {
		...pilot,
		position: {
			x: along,
			y: platformTop(tram),
			z: tram.z + side * (PLATFORM_EDGE + TRAM_RIDE.stepOff)
		},
		vx: 0,
		vy: 0,
		vz: 0,
		grounded: true
	};
}
