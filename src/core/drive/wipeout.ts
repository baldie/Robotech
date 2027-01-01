/**
 * The Cyclone pulled over backward (#3378, ./wheelie): its rider comes off, on
 * their feet and whole, and it falls from its tail onto its side as it skids to
 * a stop, whole too. They walk to it and get back on, and it stands up again.
 * What it costs is the time, with whatever is after them.
 *
 * How it lies is its tilt alone (`MovedCar.tilt`), so it is parked, stepped with
 * the shoved cars (./impact `slideCars`) and sent to other players as any car is.
 */
import type { FootSurroundings } from '../onfoot/exit';
import type { Pilot, PilotTuning } from '../onfoot/pilot';
import {
	leaveCar,
	TILT_MAX,
	type CarTilt,
	type Drive,
	type MovedCar,
	type ParkedCar
} from './drive';
import { parkCar } from './left';
import { reared, type WheelieTuning } from './wheelie';

/** How it lies on its side (radians, m): with the stand's lean the view adds, as a burnt-out one lies. */
export const LYING = { roll: 1.06, lift: 0.1 } as const;
/** How fast it falls from its tail to its side (radians a second). */
const FALLS = 3.2;
const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 } as const;

/** Whether it is still falling over: its nose up further than any slope tilts a car. */
export const goingOver = (tilt: CarTilt | undefined): boolean => !!tilt && tilt.pitch < -TILT_MAX;

/** Whether it is on its side, or on the way there. */
export const lies = (tilt: CarTilt | undefined): boolean =>
	!!tilt && (goingOver(tilt) || tilt.roll > LYING.roll * 0.75);

/** On its tail by `angle`, and over on its side by as much as it has come down from `from`. */
function falling(angle: number, from: number): CarTilt {
	const side = 1 - angle / from;
	return {
		pitch: -angle,
		roll: LYING.roll * side,
		lift: reared(UPRIGHT, angle).shift.y + LYING.lift * side
	};
}

/** Its fall one step on. Down past where a slope could hold it so, the rest of the way goes at once. */
export function fallStep(tilt: CarTilt, dt: number): CarTilt {
	if (!goingOver(tilt)) return tilt;
	const from = -tilt.pitch / (1 - tilt.roll / LYING.roll);
	const angle = -tilt.pitch - FALLS * dt;
	return angle > TILT_MAX ? falling(angle, from) : { pitch: 0, ...LYING };
}

/** `m` as it goes down on its side from however it was: up on its tail, or on its wheels and leaning by `lean`. */
export function goesDown(
	m: MovedCar,
	{ wheelie = 0, roll: lean }: Pick<Drive, 'wheelie' | 'roll'>
): MovedCar {
	if (wheelie > TILT_MAX) return { ...m, tilt: falling(wheelie, wheelie) };
	const { pitch, roll, lift } = m.tilt ?? { pitch: 0, roll: 0, lift: 0 };
	return { ...m, tilt: { pitch, roll: roll + lean, lift }, downs: true };
}

/** One step of that from its wheels (`MovedCar.downs`), as fast as it falls from its tail; at `LYING` it is down. */
export function downStep(tilt: CarTilt, dt: number): CarTilt {
	const left = LYING.roll - tilt.roll;
	if (left <= FALLS * dt) return { pitch: 0, ...LYING };
	const k = (FALLS * dt) / left;
	return {
		pitch: tilt.pitch * (1 - k),
		roll: tilt.roll + left * k,
		lift: tilt.lift + (LYING.lift - tilt.lift) * k
	};
}

/** Whether the bike has gone over backward, and its rider with it. */
export const wentOver = (d: Pick<Drive, 'wheelie'>, t: WheelieTuning | undefined): boolean =>
	!!t && (d.wheelie ?? 0) >= t.front.over;

/**
 * Its rider thrown off beside it, looking where they looked, and the bike left
 * skidding. Null where there is no room for them beside it.
 */
export function wipeout(
	d: Drive,
	car: Pick<ParkedCar, 'hw' | 'hd'>,
	world: FootSurroundings,
	was: Pilot,
	foot: PilotTuning,
	clock: number,
	t: WheelieTuning
): { readonly pilot: Pilot; readonly car: MovedCar } | null {
	const out = leaveCar(d, car, world, foot);
	if (!out) return null;
	const speed = Math.hypot(d.vx, d.vz);
	const at = (most: number) => (speed > most ? most / speed : 1);
	const { skid, rider, hop } = t.wipeout;
	const [slides, flies] = [at(skid), at(rider)];
	return {
		pilot: {
			...out,
			yaw: was.yaw,
			pitch: was.pitch,
			vx: d.vx * flies,
			vz: d.vz * flies,
			vy: hop,
			grounded: false
		},
		car: {
			...parkCar(d, clock),
			tilt: falling(t.front.over, t.front.over),
			vx: d.vx * slides,
			vz: d.vz * slides,
			spin: 0
		}
	};
}
