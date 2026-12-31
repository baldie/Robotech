// A leg over the Cyclone (#4086): how far on or off it its rider is drawn, on the
// run's clock, from core's word that they got on or off (`RunStep.drive`). Core has
// them on it, or on their feet, from that very step: this only draws them getting
// there, and hurries when they are already on their way. ./ridePose has the pose.
import type { Pilot } from '../../core/onfoot/pilot';
import { DRIVER_SIDE, leaveCar, type Drive, type ParkedCar } from '../../core/drive';
import { clamp, type Vec3 } from '../../core/math';
import { RIDE } from './ridePose';

/** `?legswing=on` (./legSwing.experiment.ts): `view`. */
export const pickLegSwing = (search: string): boolean =>
	new URLSearchParams(search).get('legswing')?.trim().toLowerCase() === 'on';

/** Guesses (Taste.md), not yet seen by David. */
export const LEG_SWING = {
	/** How long it takes (ms), stood still. */
	on: 460,
	off: 400,
	/** Riding off, it goes this much faster for each m/s; and walking off, this many times. */
	hurry: 0.22,
	walks: 2.2,
	/** Further than this from where they got off (m), they are drawn on their own feet. */
	gone: 1.6,
	/** Nearer the bike's own line than this (m), they came at it from an end. */
	end: 0.3
} as const;

type Spot = { readonly x: number; readonly z: number; readonly heading: number };

/** `at` in the bike's frame (m): to its right, and ahead of its middle. */
export function fromBike(at: Pick<Vec3, 'x' | 'z'>, bike: Spot): { right: number; ahead: number } {
	const [s, c] = [Math.sin(bike.heading), Math.cos(bike.heading)];
	const [x, z] = [at.x - bike.x, at.z - bike.z];
	return { right: x * c - z * s, ahead: x * s + z * c };
}

/**
 * The side of the bike they are seen to get on from (-1 its left, 1 its right): the one
 * they stand on, where there is room to stand by it (core's own rule for getting off,
 * drive `leaveCar`). Null where there is none: then they are on it at once, and in no wall.
 */
export function mountSide(
	from: Pick<Vec3, 'x' | 'z'>,
	drive: Drive,
	car: Pick<ParkedCar, 'hw' | 'hd'>,
	world: Parameters<typeof leaveCar>[2],
	pilot: Parameters<typeof leaveCar>[3]
): -1 | 1 | null {
	const { right } = fromBike(from, drive);
	const own = right > 0 ? 1 : -1;
	const seat = own === DRIVER_SIDE ? 'driver' : 'passenger';
	const beside = leaveCar({ ...drive, seat }, car, world, pilot);
	if (!beside) return null;
	const room = fromBike(beside.position, drive);
	// Room only past an end of it.
	if (Math.abs(room.right) < car.hw) return null;
	const side = room.right > 0 ? 1 : -1;
	return side === own || Math.abs(right) < LEG_SWING.end ? side : null;
}

export interface Beside {
	/** 0 sat on it .. 1 stood beside it. */
	readonly beside: number;
	readonly side: number;
	readonly out: number;
	readonly ahead: number;
}

export function createLegSwing() {
	let way: 'on' | 'off' | null = null;
	let k = 0;
	let side: -1 | 1 = -1;
	let [out, ahead] = [0, 0];
	/** Off it since the last frame: which side is yet to be seen. */
	let fresh = false;
	const now = (): Beside | null => (way && k > 0 ? { beside: k, side, out, ahead } : null);
	return {
		get way() {
			return way;
		},
		on(from: -1 | 1) {
			// Turned back half way off, on the same side, they go on from there.
			if (way !== 'off' || side !== from) k = 1;
			if (way !== 'off') [out, ahead] = [0, 0];
			way = 'on';
			side = from;
		},
		off() {
			if (way !== 'on') k = 0;
			fresh = true;
			way = 'off';
		},
		stop() {
			way = null;
			k = 0;
		},
		/** Getting on, `dt` ms on, the bike at `speed` (m/s). */
		mounts(dt: number, speed: number): Beside | null {
			if (way !== 'on') return null;
			k -= (dt / LEG_SWING.on) * (1 + speed * LEG_SWING.hurry);
			// They stood where they stood: the difference goes as they get on.
			const left = Math.exp(-dt / 60);
			[out, ahead] = [out * left, ahead * left];
			if (k <= 0) way = null;
			return now();
		},
		/** Getting off, `dt` ms on, their own feet at `at` in the bike's frame; null once they are on them. */
		leaves(dt: number, at: ReturnType<typeof fromBike>): Beside | null {
			if (way !== 'off') return null;
			if (fresh) {
				// The side core set them down on; past an end of it, there is no leg to swing.
				const down = at.right > 0 ? 1 : -1;
				if (down !== side) k = 0;
				side = down;
				if (Math.abs(at.right) < LEG_SWING.end) way = null;
				fresh = false;
			}
			if (Math.hypot(at.right, at.ahead) > LEG_SWING.gone) way = null;
			const { out: o, ahead: a } = RIDE.mount;
			const spot = { out: at.right * side - o, ahead: at.ahead - a };
			const walks = Math.abs(spot.out) > 0.35 || Math.abs(spot.ahead) > 0.45;
			k = clamp(k + (dt / LEG_SWING.off) * (walks ? LEG_SWING.walks : 1), 1e-3, 1);
			// Drawn over to their feet as they come off, wherever those have gone.
			[out, ahead] = [spot.out * k, spot.ahead * k];
			if (k >= 1) way = null;
			if (!way) k = 0;
			return now();
		}
	};
}

/** Whether they are only standing there: anything else they do is drawn on their own feet at once. */
export const standsStill = (p: Pilot): boolean =>
	p.grounded && !p.slide && !p.tossed && !p.tumble && !((p.crouch ?? 0) > 0.05);
