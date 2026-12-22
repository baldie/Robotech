/**
 * Riding the tram the classic way (#932), behind `?tramride=classic` since
 * #1016: the pilot on foot boards a train at a station while it waits there,
 * on the Use key, rides it along its track standing in a car, and gets off at
 * any stop the same way. Riding, the pilot is carried with the car every
 * fixed step: their place in it is kept as an offset from the train's middle.
 *
 * The standard tram (#1016) needs none of this: its cars are moving solids
 * (core/city/trams, core/world/movers), walked into and out of like any other
 * geometry. Engine-free, on the run's fixed steps.
 */
import {
	PLATFORM_EDGE,
	platformTop,
	TRAM,
	TRAIN_LENGTH,
	TRACKS,
	trackSide,
	trackZ,
	type Station,
	type Track,
	type Tram
} from '../city/levels';
import { carSpans, tramState } from '../city/trams';
import { clamp } from '../math';
import type { Footprint } from './facing';
import { ridePilot, type FootIntent, type Pilot, type PilotTuning } from './pilot';

/** The pilot in the train (#932): where in it they stand. */
export interface TramRide {
	/** The track of the train ridden (#1016); absent reads as 0. */
	readonly track?: Track;
	/** Along x from the train's middle, inside one car. */
	readonly dx: number;
	/** Across from the track's middle: inside the car, toward the island boarded from. */
	readonly dz: number;
}

export const TRAM_RIDE = {
	/** How far (m) off the platform's top the soles may be and still board. */
	standing: 0.35,
	/** Kept this far (m) inside a car's ends. */
	endRoom: 1.4,
	/** Where in the car the pilot stands, across from its middle (m), and the car's own half width. */
	inCar: 0.7,
	/** Off the car, set down this far (m) in from the island's edge. */
	stepOff: 1
} as const;

/** The train on `track`'s middle and the stop it waits at, `ms` into the run. */
const stateAt = (tram: Tram, track: Track, ms: number) => tramState(tram, track, ms / 1000);

/** Whether the pilot stands on `station`'s island platform. */
function onPlatform(tram: Tram, station: Station, pilot: Pilot): boolean {
	const { x, y, z } = pilot.position;
	return (
		pilot.grounded &&
		x >= station.x0 &&
		x <= station.x1 &&
		Math.abs(z - tram.z) <= PLATFORM_EDGE + 0.01 &&
		Math.abs(y - platformTop(tram)) <= TRAM_RIDE.standing
	);
}

/**
 * Where the pilot would stand in a train boarding now, or null when they
 * cannot: not on the island of a station a train waits at, or beyond its
 * ends. Of two trains waiting, the one on the pilot's side of the island.
 * They step into the car beside them, as far along as they stood.
 */
export function tramBoarding(tram: Tram, pilot: Pilot, ms: number): TramRide | null {
	const near: Track = pilot.position.z >= tram.z ? 1 : 0;
	for (const track of [near, near === 1 ? 0 : 1] as Track[]) {
		const { x, stop } = stateAt(tram, track, ms);
		const station = tram.stations[stop];
		if (!station || !onPlatform(tram, station, pilot)) continue;
		const along = pilot.position.x - x;
		if (Math.abs(along) > TRAIN_LENGTH / 2) continue;
		const room = TRAM_RIDE.endRoom;
		const car = carSpans().reduce((best, c) => {
			const d = (c: { a: number; b: number }) => Math.max(c.a - along, along - c.b, 0);
			return d(c) < d(best) ? c : best;
		});
		return {
			track,
			dx: clamp(along, car.a + room, car.b - room),
			dz: -trackSide(track) * TRAM_RIDE.inCar
		};
	}
	return null;
}

/**
 * The train a boarding steps into, on plan (#1175): the whole train on its
 * track, `ms` into the run, for the Use's facing test (./facing).
 */
export function trainFootprint(tram: Tram, ride: TramRide, ms: number): Footprint {
	const track = ride.track ?? 0;
	const { x } = stateAt(tram, track, ms);
	return { x, z: trackZ(tram, track), hx: TRAIN_LENGTH / 2, hz: TRAM.car.width / 2 };
}

/** Whether the ridden train waits at a station now, so a rider may get off. */
export function tramStopped(tram: Tram, ms: number, ride?: TramRide): boolean {
	return stateAt(tram, ride?.track ?? 0, ms).stop >= 0;
}

/** Where a rider stands `ms` into the run: carried with the car. */
export function tramSpot(tram: Tram, ride: TramRide, ms: number) {
	const track = ride.track ?? 0;
	const { x } = stateAt(tram, track, ms);
	return { x: x + ride.dx, y: platformTop(tram), z: trackZ(tram, track) + ride.dz };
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
 * Getting off (#932): at the station the train waits at, onto its island, as
 * far along as they stood in the car, inside the platform's ends. Null while
 * it runs.
 */
export function tramAlighting(tram: Tram, ride: TramRide, pilot: Pilot, ms: number): Pilot | null {
	const track = ride.track ?? 0;
	const { x, stop } = stateAt(tram, track, ms);
	const station = tram.stations[stop];
	if (!station) return null;
	const along = clamp(x + ride.dx, station.x0 + 1, station.x1 - 1);
	return {
		...pilot,
		position: {
			x: along,
			y: platformTop(tram),
			z: tram.z + trackSide(track) * (PLATFORM_EDGE - TRAM_RIDE.stepOff)
		},
		vx: 0,
		vy: 0,
		vz: 0,
		grounded: true
	};
}

/** Every track (#1016), for the tests. */
export const TRAM_TRACKS = TRACKS;
