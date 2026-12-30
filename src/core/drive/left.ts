/**
 * A car as it is left (#810). Apart from drive.ts so that a world
 * (core/players/world) can keep its cars without loading the driving.
 */
import type { Drive, MovedCar } from './drive';
import { fireOf } from './fuse';

/**
 * The car left where it stands, at rest: what `run.cars` keeps of it. `clock`
 * is the run's as its driver gets out: its missiles go on loading by it (#3275).
 */
export function parkCar(d: Drive, clock?: number): MovedCar {
	const reloadMs = d.armour?.missiles.reloadMs ?? 0;
	// Left in mid-air or falling (#3777): keep its vertical velocity so `slideCars` brings it down.
	const falling = d.drivenBy === undefined && (d.air || d.vy !== 0);
	return {
		id: d.id,
		x: d.x,
		y: d.y,
		z: d.z,
		heading: d.heading,
		health: d.health,
		dead: d.dead,
		doorOpen: d.doorOpen ?? false,
		// Parked on a slope or half on a kerb, it keeps its angle (#2331).
		...(d.tilt ? { tilt: d.tilt } : {}),
		...(falling ? { vy: d.vy } : {}),
		// Out of another player's car (#2490): it is theirs still, this seat free again.
		...(d.drivenBy !== undefined ? { drivenBy: d.drivenBy, seatFree: d.seat } : {}),
		...(clock !== undefined && reloadMs > 0 ? { loadedAt: clock + reloadMs } : {}),
		...fireOf(d)
	};
}

/** `moved` with `car` in place of any older record of it. */
export function withMoved(moved: readonly MovedCar[] | undefined, car: MovedCar): MovedCar[] {
	return [...(moved ?? []).filter((c) => c.id !== car.id), car];
}
