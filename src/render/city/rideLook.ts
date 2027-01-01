// What the Cyclone's rider is doing this frame (#4085), eased frame to frame on the
// run's clock from the ride as core has it, for ./ridePose to draw. Looks only: it
// reads the drive and core's own word that it landed, and nothing reads it back.
import type { CarTilt, Drive } from '../../core/drive';
import { CYCLONE_FLAT_OUT, CYCLONE_HANDLING, CYCLONE_SIZE } from '../../core/drive';
import { approach, clamp, multiply, rotateVector, smoothstep } from '../../core/math';
import type { Vec3 } from '../../core/math';
import { createLegSwing, fromBike } from './legSwing';
import { createSaddleDrop, NOT_DROPPED } from './saddleDrop';
import { back, turnAbout, unit } from './cycloneRider';
import { SEATED, type RidePose, type Road } from './ridePose';

// `view`: `?ridepose=off` sits the rider still in the saddle, as before #4085.
export const pickRidePose = (search: string): boolean =>
	new URLSearchParams(search).get('ridepose')?.trim().toLowerCase() !== 'off';

// `view`: `?pushoff=off` has them ride off from a stop with their feet up, as before #4086.
export const pickPushOff = (search: string): boolean =>
	new URLSearchParams(search).get('pushoff')?.trim().toLowerCase() !== 'off';

/** Guesses (Taste.md), not yet seen by David. */
export const RIDE_LOOK = {
	/** Tucked from here to all the way (m/s): hardly at its plain top, right down flat out. */
	tuck: [30, CYCLONE_FLAT_OUT * 0.92],
	/** The knee goes down over this much of the bike's own lean, and from this speed (m/s). */
	knee: { lean: [0.68, 0.92], speed: [17, 25] },
	/** How much further it is drawn over with the knee down (radians): core's own 35 degrees keep it off the road. */
	over: 0.33,
	/** How far it tilts onto a foot at a stop (radians), and the speeds the foot is down and up by (m/s). */
	tilt: 0.12,
	stop: [0.6, 2.6],
	/** Landing (m/s): the least and the most, how far down on its wheels (m), how folded its rider, and for how long (ms). */
	land: { speed: [2.5, 11], squash: [0.035, 0.13], fold: [0.25, 1], ms: [260, 480] },
	/** Pushing off (#4086): stopped under this (m/s) for so long (ms), the boots are down till the bike has gone this far (m), and it is over by the last. */
	push: { still: 0.12, for: 120, down: 0.62, done: 1.3 },
	/** Seconds to go most of the way. */
	ease: {
		tuck: 0.22,
		sit: 0.1,
		hang: 0.11,
		foot: 0.09,
		rise: 0.12,
		set: 0.05,
		slide: 0.12,
		push: [0.03, 0.09]
	}
} as const;

/** How much of it is left `k` through the change (#3428): none by when the first of the armour locks on. */
export const rideIn = (k: number): number => 1 - smoothstep(0, 0.12, k);

/** The tyres are round: this much of a radian's lean lifts the bike to keep them on the road, not in it (m, measured). */
export const TYRE = 0.062;

/** Standing with nobody on it, it leans this far onto its stand, to its left (radians). */
export const STAND_LEAN = 0.14;
const NOT_BESIDE = { beside: 0, side: -1, out: 0, ahead: 0 };

export interface RideLook {
	readonly pose: RidePose;
	/** Drawn this much further over than core has it (radians, + its right side up), and this much higher (m). */
	readonly roll: number;
	readonly lift: number;
	/** The road under it: its nose down along it and its right side up (radians), and its height at the bike's middle over `at` (m). */
	readonly road: { readonly pitch: number; readonly roll: number; readonly lift: number };
}

/** The road in the frame of a bike drawn at `lift` over its spot, turned `turn` from its heading (z ahead, x right). The file's x is its left. */
export function roadUnder(
	road: RideLook['road'],
	turn: ReturnType<typeof turnAbout>,
	lift: number
): Road {
	const up = unit({ x: -Math.tan(road.roll), y: 1, z: Math.tan(road.pitch) });
	const { x, y, z }: Vec3 = rotateVector(back(turn), up);
	return { up: { x: -x, y, z }, over: (lift - road.lift) * up.y };
}

/** The bike's turn from its heading, as the view turns it: rolled, then pitched. */
export const leantBy = ({ pitch, roll }: Pick<CarTilt, 'pitch' | 'roll'>) =>
	multiply(turnAbout({ x: 1, y: 0, z: 0 }, pitch), turnAbout({ x: 0, y: 0, z: 1 }, roll));

/** Down fast, and back up past where it was before it settles: 0 .. 1 .. a little under 0. */
export function springAt(t: number): number {
	if (t <= 0 || t >= 1) return 0;
	const hit = 0.22;
	if (t < hit) return Math.sin((t / hit) * (Math.PI / 2));
	const s = (t - hit) / (1 - hit);
	return Math.cos(s * Math.PI * 1.5) * (1 - s) ** 1.6;
}

const mix = ([a, b]: readonly [number, number], k: number) => a + (b - a) * k;

/** One Cyclone's rider, eased; null with nobody on it. */
export function createRideLook({ pushes = true }: { readonly pushes?: boolean } = {}) {
	let now = { ...SEATED } as { -readonly [K in keyof RidePose]: number };
	let last = Number.NaN;
	/** The side its foot goes down on: the last slide's, else the left, where its stand is. */
	let side = -1;
	let landed = 0;
	let since = Infinity;
	let hard = 0;
	const swing = createLegSwing();
	const drop = createSaddleDrop();
	/** How long it has stood still (ms), and whether it is being pushed off from there (#4086). */
	let stood = -1;
	let pushing = false;
	/** How far it was drawn over as its rider got off (radians). */
	let rolled = 0;
	const clear = () => {
		stood = -1;
		pushing = false;
		now = { ...SEATED };
		side = -1;
		landed = hard = 0;
		since = Infinity;
	};
	/** On to `clock`: how long since the last (ms). One gone back is a new run. */
	const tick = (clock: number): number => {
		if (clock < last) {
			clear();
			swing.stop();
			drop.stop();
		}
		const dt = Math.min(100, Math.max(0, clock - last)) || 0;
		last = clock;
		return dt;
	};
	/** `across`: how the ground lies over across it (radians, + its right side up). */
	const at = (drive: Drive | null, clock: number, across = 0): RideLook | null => {
		const dt = tick(clock);
		if (!drive || drive.dead) {
			clear();
			if (swing.way === 'on' || drive) swing.stop();
			drop.stop();
			return null;
		}
		const { ease, knee, land, stop } = RIDE_LOOK;
		const speed = Math.hypot(drive.vx, drive.vz);
		const armoured = !!drive.armour && drive.armour.k > 0;
		const air = !!drive.air;
		const slides = !!drive.slide && !drive.slide.grips && !air;
		if (slides) side = drive.slide!.side;
		else if (speed > stop[1]) side = -1;
		// A wheel up is played as it was: sat still.
		const still = 1 - smoothstep(0.02, 0.2, Math.abs(drive.wheelie ?? 0));
		const on = swing.mounts(dt, speed);
		const falls = drop.step(dt);
		// The boot that is down already stays down.
		if (on && !slides) side = on.side;
		// Pushed off (#4086) from a full stop, with the engine pulling: never from a roll.
		const { push } = RIDE_LOOK;
		const ahead = drive.vx * Math.sin(drive.heading) + drive.vz * Math.cos(drive.heading);
		const gone = (ahead * dt) / 1000;
		if (stood < 0) stood = speed > 1 ? 0 : push.for;
		if (air || slides || armoured || !pushes) pushing = false;
		else if (stood >= push.for && drive.gas > 0 && ahead > push.still) {
			pushing = true;
			now.stroke = 0;
		}
		stood = speed > push.still ? 0 : on ? push.for : stood + dt;
		if (pushing) now.stroke += Math.max(0, gone);
		if (now.stroke > push.done || speed <= push.still) pushing = false;
		const lean = Math.abs(drive.roll / CYCLONE_HANDLING.lean.roll);
		const braking = smoothstep(0.35, 0.8, drive.pitch / CYCLONE_HANDLING.lean.pitch);
		const want = {
			tuck: air ? 0 : still * (1 - braking) * smoothstep(...RIDE_LOOK.tuck, speed),
			sit: air || slides ? 0 : braking * smoothstep(3, 9, speed),
			hang:
				air || slides
					? 0
					: -Math.sign(drive.roll) *
						still *
						smoothstep(...knee.lean, lean) *
						smoothstep(...knee.speed, speed),
			foot: air || falls ? 0 : side * (slides ? 1 : 1 - smoothstep(...stop, speed)),
			slide: slides ? smoothstep(1, 6, speed) : 0,
			rise: air ? 1 : 0
		};
		now.tuck = approach(now.tuck, want.tuck, dt, ease.tuck);
		now.sit = approach(now.sit, want.sit, dt, ease.sit);
		now.hang = approach(now.hang, want.hang, dt, ease.hang);
		now.foot = approach(now.foot, want.foot, dt, ease.foot);
		now.slide = approach(now.slide, want.slide, dt, ease.slide);
		now.rise = approach(now.rise, want.rise, dt, air ? ease.rise : ease.set);
		const heaves = pushing && now.stroke < push.down;
		now.push = approach(now.push, heaves ? still : 0, dt, ease.push[heaves ? 0 : 1]);
		if (!pushing && !now.push) now.stroke = 0;
		since += dt;
		// Not till they are down in the saddle (#4263).
		if (landed && !falls) {
			hard = clamp((landed - land.speed[0]) / (land.speed[1] - land.speed[0]), 0, 1);
			since = armoured ? Infinity : 0;
			landed = 0;
		} else if (air) since = Infinity;
		const spring = springAt(since / mix(land.ms, hard));
		now.squash = mix(land.squash, hard) * spring;
		// The rider goes on down a moment after the bike has stopped.
		now.fold =
			mix(land.fold, hard) * Math.max(0, springAt((since - 30) / (mix(land.ms, hard) * 1.25)));
		for (const k of ['tuck', 'sit', 'hang', 'foot', 'slide', 'rise', 'push'] as const)
			if (Math.abs(now[k]) < 1e-4) now[k] = 0;
		const share = rideIn(drive.armour?.k ?? 0);
		const pose = Object.fromEntries(
			Object.entries({ ...now, ...(on ?? NOT_BESIDE), ...(falls ?? NOT_DROPPED) }).map(([k, v]) => [
				k,
				v * share
			])
		) as unknown as RidePose;
		const beside = pose.beside;
		const roll =
			// Gone with the pose, by when the first of the armour locks on (#4158).
			share *
				(1 - beside) *
				(-now.hang * RIDE_LOOK.over - now.foot * (1 - now.slide) * RIDE_LOOK.tilt) +
			// Up off its stand as their weight comes over (#4086).
			beside * STAND_LEAN;
		const over = drive.roll + roll;
		rolled = over;
		// Core lifts it as a car on four wheels (drive `bodyTilt`): on two, no more than its tyres' roundness.
		const lift = TYRE * Math.abs(over) - (CYCLONE_SIZE.hw * Math.abs(Math.sin(drive.roll))) / 2;
		return {
			pose,
			roll,
			lift,
			road: { pitch: drive.tilt?.pitch ?? 0, roll: across, lift: drive.tilt?.lift ?? 0 }
		};
	};
	return Object.assign(at, {
		/** Core's word that its rider got on from this side (#4086), or off it. */
		gotOn: (from: -1 | 1) => swing.on(from),
		gotOff: () => swing.off(),
		/** Core's word that they came down into the saddle out of the air (#4263), from `at` beside and `up` over it (m), at `speed` (m/s). */
		dropped: drop.on,
		/** On their own feet from now on, if they were getting off. */
		stopLeaving() {
			if (swing.way === 'off') swing.stop();
		},
		/**
		 * Getting off (#4086), once a frame in place of the ride: `bike` as it was left, on
		 * its stand, their own feet at `feet`. Null once they are drawn on those.
		 */
		leaving(
			clock: number,
			bike: Parameters<typeof fromBike>[1] & { readonly tilt?: CarTilt },
			feet: Vec3,
			across = 0
		): RideLook | null {
			if (swing.way !== 'off') return null;
			const dt = tick(clock);
			const off = swing.leaves(dt, fromBike(feet, bike));
			if (!off) return null;
			const roll = (rolled - STAND_LEAN) * (1 - off.beside);
			const { pitch = 0, lift = 0 } = bike.tilt ?? {};
			return {
				pose: { ...SEATED, foot: off.side * (1 - off.beside), ...off },
				roll,
				lift: TYRE * Math.abs(STAND_LEAN + roll),
				road: { pitch, roll: across, lift }
			};
		},
		/** Core's word that its wheels came down, at this speed (m/s). */
		landed(speed: number) {
			landed = Math.max(landed, speed);
		}
	});
}
