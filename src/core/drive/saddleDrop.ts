/**
 * Jumping into the saddle (#4263, Experimental): a fall from a storey up or more that
 * comes down on the parked Cyclone ends in its saddle, already riding. David: "don't show
 * a button if they are landing on the bike, auto-get on". Coming down beside it is a
 * landing on their feet, as ever, and from the ground getting on keeps its button.
 *
 * What is his: that nothing is pressed or shown. That it takes a storey is the card's;
 * every number is a guess (taste:pacing), not yet seen by him.
 */
import { raycast } from '../collision/proxy';
import { length, scale, sub, type Vec3 } from '../math';
import type { FootSurroundings } from '../onfoot/exit';
import type { Pilot } from '../onfoot/pilot';
import { CYCLONE_SADDLE } from './cyclone';
import {
	carDistance,
	carNow,
	withoutCars,
	type CarCondition,
	type CarOffer,
	type DriveTuning,
	type MovedCar,
	type ParkedCar
} from './drive';
import { lies } from './wipeout';

export interface SaddleDropTuning {
	/** From the top of the fall down to what the bike stands on (m): a storey's 4, near enough, and over any hop's own height. */
	readonly fall: number;
	/** Their middle this far past its body (m) still comes down on it: little more than their own half width. */
	readonly edge: number;
}

export const SADDLE_DROP: SaddleDropTuning = { fall: 3.4, edge: 0.35 };

/** `?saddlejump=on` (Experimental): `sim`. Off, they land on their feet, on the bike or beside it. */
export function pickSaddleDrop(search: string): boolean {
	return new URLSearchParams(search).get('saddlejump')?.trim().toLowerCase() === 'on';
}

/** Heights over their soles (m) that must have a clear way over to the saddle: the hips' and the head's. */
const BODY = [0.9, 1.6] as const;
/** ...and where those come to, over the road, sat on it. */
const SAT = [CYCLONE_SADDLE.hips + 0.15, 1.6] as const;

/** Whether nothing solid is between somebody with their soles at `from` and `car`'s saddle. */
function clearWay(car: ParkedCar, from: Vec3, world: FootSurroundings): boolean {
	const [s, c] = [Math.sin(car.heading), Math.cos(car.heading)];
	const seat = { x: car.x + s * CYCLONE_SADDLE.ahead, z: car.z + c * CYCLONE_SADDLE.ahead };
	const reach = Math.hypot(seat.x - from.x, seat.z - from.z) + 0.5;
	const walls = withoutCars(world, [car])
		.near(from.x, from.z, reach, car.y, from.y + 2)
		// Sand is ground, never a wall (as onfoot/pilot `pushClear`).
		.filter((b) => !b.gentle);
	return BODY.every((up, i) => {
		const a = { ...from, y: from.y + up };
		const way = sub({ ...seat, y: car.y + SAT[i]! }, a);
		const long = length(way);
		return long < 1e-6 || raycast(walls, a, scale(way, 1 / long), long) === null;
	});
}

/**
 * The bike of `cars` that the pilot's fall comes down on in the step from `was` to `now`,
 * or null: whole, standing, still, nobody's, and nothing in the way to its saddle.
 */
export function fallsOnto(
	cars: readonly ParkedCar[],
	moved: readonly MovedCar[] | undefined,
	condition: (id: number) => CarCondition,
	was: Pilot,
	now: Pilot,
	t: DriveTuning,
	world: FootSurroundings
): CarOffer | null {
	const drop = t.saddleDrop;
	if (!drop || was.grounded || now.position.y >= was.position.y) return null;
	// In something's hands or thrown (#4073, #4093), it is no jump of theirs.
	if (was.tossed || now.tossed || was.tumble || now.tumble) return null;
	const { x, y, z } = now.position;
	const top = was.fallFrom ?? was.position.y;
	for (const parked of cars) {
		if (!t.classes[parked.cls].bike) continue;
		const car = carNow(parked, moved);
		if (top - car.y < drop.fall) continue;
		// Past the top of it, and not yet past the seat.
		if (y > car.y + car.h + 0.01 || was.position.y < car.y + CYCLONE_SADDLE.hips) continue;
		const off = carDistance(car, x, z);
		if (off > drop.edge) continue;
		// Down on something else beside it, that is where the fall ended.
		if (now.grounded && (off > 0 || y < car.y + car.h - 0.01)) continue;
		if (car.drivenBy !== undefined || car.loose || car.dead || lies(car.tilt)) continue;
		if (car.health === null && condition(car.id) !== 'whole') continue;
		const m = moved?.find((c) => c.id === car.id);
		if (m?.downs || m?.vx || m?.vz || m?.vy) continue;
		if (!clearWay(car, now.position, world)) continue;
		return { car: parked, runs: true, seat: 'driver' };
	}
	return null;
}
