/**
 * Riding a building's lift (#465, #571, #577, #634), in the step (#2430;
 * multiplayer spec section 10, phase 4a item 8): stood in its car with the
 * look resting on another floor's button, the use press rides there. The
 * pilot stands on the car's floor until it lands, looking round and going
 * nowhere. The ride is the pilot's own record (core/run `Run.lift`), so in a
 * shared world each player's lift is theirs, as its doors and car are drawn.
 *
 * Engine-free. The page draws the ride from the record (render/city/footStage).
 */
import { aimedButton, buttonPanel } from '../city/liftButtons';
import {
	carAt,
	carStop,
	liftFor,
	startTrip,
	stepTrip,
	type Lift,
	type LiftTrip
} from '../city/lifts';
import type { FootWorld } from './world';
import { lookFrom, ridePilot, type FootIntent, type Pilot, type PilotTuning } from './pilot';

/** The city's lifts, by building. */
export interface Lifts {
	/** Building `id`'s lift; null with none, and once the building is down. */
	of(id: number): Lift | null;
	/** The lift whose car (x, y, z) stands in, and the stop it is at; null in none. */
	at(x: number, y: number, z: number): { readonly lift: Lift; readonly stop: number } | null;
}

export function createLifts(
	world: Pick<FootWorld, 'layout' | 'at' | 'interior' | 'interiors'>
): Lifts {
	const made = new Map<number, Lift | null>();
	const of = (id: number): Lift | null => {
		if (world.interiors.isClosed(id)) return null;
		let lift = made.get(id);
		if (lift === undefined) made.set(id, (lift = liftFor(world.layout, world.interior(id))));
		return lift;
	};
	return {
		of,
		at(x, y, z) {
			for (const id of world.at(x, z)) {
				const lift = of(id);
				const stop = lift ? carStop(lift, x, y, z) : -1;
				if (lift && stop >= 0) return { lift, stop };
			}
			return null;
		}
	};
}

/**
 * The floor whose button the pilot's eyes rest on in the car at `stop`, or -1:
 * never the car's own. The camera in a car is at their eyes (onfoot/camera
 * `carCamera`), so it is the button under the reticle.
 */
export function aimedStop(lift: Lift, stop: number, pilot: Pilot, tuning: PilotTuning): number {
	const { head, dir } = lookFrom(pilot, tuning);
	const to = aimedButton(buttonPanel(lift, stop), head, dir);
	return to === stop ? -1 : to;
}

/**
 * One step in a lift: the ride `trip` on, or one the use press starts. `trip`
 * after it is null on the step the car lands. Null altogether where the pilot
 * is free to walk: no ride, or its building came down.
 */
export function rideLift(
	lifts: Lifts,
	trip: LiftTrip | null,
	pilot: Pilot,
	intent: FootIntent,
	dtMs: number,
	tuning: PilotTuning
): { readonly pilot: Pilot; readonly trip: LiftTrip | null } | null {
	if (trip) {
		const lift = lifts.of(trip.building);
		if (!lift) return null;
		const next = stepTrip(lift, trip, dtMs);
		const y = next ? carAt(lift, next) : lift.stops[trip.to]!.y;
		return { pilot: ridePilot(pilot, intent, y, dtMs, tuning), trip: next };
	}
	if (!intent.use) return null;
	const { x, y, z } = pilot.position;
	const here = lifts.at(x, y, z);
	const to = here ? aimedStop(here.lift, here.stop, pilot, tuning) : -1;
	const start = here && startTrip(here.lift, here.stop, to);
	if (!start) return null;
	// The press is the button's, not the suit's radar's (#1158).
	const stood = ridePilot(pilot, intent, carAt(here.lift, start), dtMs, tuning, true);
	return { pilot: stood, trip: start };
}
