/**
 * A car another player's Battloid holds or has thrown, as this page draws it
 * (#3006). The room says where it is now; whoever has it is drawn 100 ms back
 * (./interp), so the car went up and flew off ahead of the hand. Here it keeps
 * to its thrower's clock from the lift till it lies still: on the palm while
 * they are drawn holding it, then where the room had it at the moment they are
 * drawn at. Render only reads it; the run's cars stay where they are.
 */
import type { CarTilt, MovedCar, ParkedCar } from '../../drive';
import { carriedCar, stoodAt, type CarriedCar } from '../../guardian/carThrow';
import { STEP_MS } from '../../loop';
import { facing } from './arms';
import { carId } from './cars';
import type { RemotePlayer } from './client';
import type { Pose, SeatId } from './messages';

export interface HeldCars {
	/**
	 * The run's moved cars, those in another's hand or air where their thrower
	 * is drawn. `latest` is a seat's newest pose, `remotes` those drawn now.
	 */
	frame(
		cars: readonly MovedCar[],
		remotes: readonly RemotePlayer[],
		latest: (id: SeatId) => Pose | null,
		stock: readonly ParkedCar[]
	): readonly MovedCar[];
}

interface Moment {
	/** The thrower's tick. */
	readonly tick: number;
	readonly at: CarriedCar;
}

interface Track {
	readonly seat: SeatId;
	/** Where the room had it, oldest first. */
	moments: Moment[];
}

const placeOf = ({ x, y, z, heading, tilt }: MovedCar): CarriedCar => ({
	x,
	y,
	z,
	heading,
	...(tilt ? { tilt } : {})
});
const still = (a: CarriedCar, b: CarriedCar) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.003;

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** An angle the short way round. */
const turn = (a: number, b: number, k: number) =>
	a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const LEVEL: CarTilt = { pitch: 0, roll: 0, lift: 0 };

function between(a: CarriedCar, b: CarriedCar, k: number): CarriedCar {
	const at = {
		x: mix(a.x, b.x, k),
		y: mix(a.y, b.y, k),
		z: mix(a.z, b.z, k),
		heading: turn(a.heading, b.heading, k)
	};
	if (!a.tilt && !b.tilt) return at;
	const [from, to] = [a.tilt ?? LEVEL, b.tilt ?? LEVEL];
	const mid = to.mid ?? from.mid;
	const tilt = {
		pitch: turn(from.pitch, to.pitch, k),
		roll: turn(from.roll, to.roll, k),
		lift: mix(from.lift, to.lift, k),
		...(mid === undefined ? {} : { mid })
	};
	return { ...at, tilt };
}

/** Where `moments` have it at `tick`; null past the last of them. */
function placeAt(moments: readonly Moment[], tick: number): CarriedCar | null {
	const next = moments.findIndex((m) => m.tick > tick);
	if (next < 0) return null;
	const b = moments[next]!;
	const a = moments[next - 1];
	return a ? between(a.at, b.at, (tick - a.tick) / (b.tick - a.tick)) : b.at;
}

export function createHeldCars(): HeldCars {
	const tracks = new Map<number, Track>();
	return {
		frame(cars, remotes, latest, stock) {
			for (const { id: seat } of remotes) {
				const newest = latest(seat);
				const carry = newest?.arms?.carry;
				const id = carry && carId(stock, carry.key);
				if (id === undefined || tracks.get(id)?.seat === seat) continue;
				// Lifted: till then it stood where the lift began.
				const { from, ms } = carry!;
				const tick = newest!.tick - ms / STEP_MS;
				tracks.set(id, { seat, moments: from ? [{ tick, at: from }] : [] });
			}
			if (!tracks.size) return cars;
			const drawn = new Map<number, CarriedCar>();
			for (const [id, track] of tracks) {
				const car = cars.find((c) => c.id === id);
				const pose = remotes.find((r) => r.id === track.seat)?.pose;
				const newest = latest(track.seat);
				if (!car || !pose || !newest || car.blown || car.drivenBy !== undefined) {
					tracks.delete(id);
					continue;
				}
				// The run takes a snapshot in on its next step: the newest moment is written till there is a newer.
				const now = { tick: newest.tick, at: placeOf(car) };
				const { moments } = track;
				if (moments.at(-1)?.tick === now.tick) moments.pop();
				if ((moments.at(-1)?.tick ?? -Infinity) < now.tick) moments.push(now);
				while (moments.length > 1 && moments[1]!.tick <= pose.tick) moments.shift();
				const holds = ({ arms }: Pose) => !!arms?.carry && carId(stock, arms.carry.key) === id;
				if (holds(pose)) {
					drawn.set(id, carriedCar(pose, facing(pose), pose.arms!.carry!));
					continue;
				}
				const at = placeAt(moments, pose.tick);
				if (at) drawn.set(id, at);
				// Let go, and nothing left to play: the run's own again.
				if (!holds(newest) && moments.every((m) => still(m.at, now.at))) tracks.delete(id);
			}
			return cars.map((c) => {
				const at = drawn.get(c.id);
				return at ? stoodAt(c, at) : c;
			});
		}
	};
}
