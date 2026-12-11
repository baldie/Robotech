/**
 * The dead radio (#787): a stereo destroyed while it plays stays on its desk,
 * its PLAYING display dark, a thin plume of smoke rising out of it for the
 * rest of the run, so the player sees why the music stopped (David: "a
 * destroyed radio should show a radio with 'playing' sign off and smoke
 * coming out of it, instead of disappearing, unless the whole building has
 * come down").
 *
 * Its building fallen (#454, #581), it goes with the building, as before.
 * Nothing here touches the song or the Zentraedi it held (#449): only what
 * is drawn. Engine-free; render/city/cassetteView draws it.
 *
 * Standard; `?deadradio=off` is the kill switch: the stereo vanishes, as
 * before #787.
 *
 * Taste call (colour-lighting): the plume's size, rate, rise and tone are a
 * guess, not yet seen by David (Taste.md).
 */
import type { CassettePhase } from './cassette';
import {
	addEmitter,
	createSmokeSystem,
	stepSmoke,
	steadyRate,
	type Emitter,
	type SmokeSpec,
	type SmokeSystem
} from '../smoke/system';

/** Whether the dead radio is on: anything but `?deadradio=off` (or 0, false). */
export function pickDeadRadio(search: string): boolean {
	const word = new URLSearchParams(search).get('deadradio')?.trim().toLowerCase();
	return word !== 'off' && word !== '0' && word !== 'false';
}

/**
 * Capture only (#787): `?radioshow=dead` draws the stereo as destroyed, and
 * `?radioshow=playing` as playing, whatever the run's tape is doing. Only the
 * drawing: the song and the Zentraedi are the run's. Null without it.
 */
export function pickRadioShow(search: string): { phase: CassettePhase; played: boolean } | null {
	const word = new URLSearchParams(search).get('radioshow')?.trim().toLowerCase();
	if (word === 'dead') return { phase: 'silent', played: true };
	if (word === 'playing') return { phase: 'playing', played: true };
	return null;
}

/** What the stereo shows: whether it stands, its PLAYING display lit, and smoke rising out of it. */
export interface StereoLook {
	readonly stereo: boolean;
	readonly display: boolean;
	readonly smoke: boolean;
}

/**
 * The stereo this frame, by the tape's phase, whether the tape was ever put
 * on (`played`: a silent stereo that played was destroyed; one that never did
 * lost its tape with the record store, #531, and stands unharmed), and
 * whether its building has come down (`fallen`: it goes with it).
 *
 * `dead` false is the kill switch: silent, it is gone, as before #787.
 */
export function stereoLook(
	phase: CassettePhase,
	{
		played = false,
		fallen = false,
		dead = true
	}: { played?: boolean; fallen?: boolean; dead?: boolean } = {}
): StereoLook {
	if (fallen || (phase === 'silent' && !dead))
		return { stereo: false, display: false, smoke: false };
	const wrecked = phase === 'silent' && played;
	return { stereo: true, display: phase === 'playing', smoke: wrecked };
}

/** The plume: thin, dark where it leaves the box, greying as it climbs, slow, indoors so almost no drift. */
export const RADIO_SMOKE: SmokeSpec = {
	life: [3.2, 4.4],
	size: [0.05, 0.42],
	sizeJitter: [0.8, 1.15],
	rise: 0.6,
	scatter: 0.1,
	drag: 1.5,
	spread: 0.05,
	wind: [0.05, 0.02],
	spin: 0.35,
	alpha: 0.6,
	fadeIn: 0.1,
	fadeOut: 0.5,
	tone: [0.9, 0.3],
	flame: false
};

export const DEAD_RADIO = {
	/** Puffs alive at most: two triangles each. */
	puffs: 14,
	/** Metres under the boombox's top the smoke leaves it: out of the deck, not off its lid. */
	sink: 0.08
} as const;

export interface RadioSmoke {
	readonly system: SmokeSystem;
	/** Puffs it can show at once. */
	readonly capacity: number;
	/**
	 * A frame at `now` (seconds, on any clock that runs forward): smoking out of
	 * `at` while `on`. Off, its puffs finish their lives; a clock gone back (a
	 * new run) lets every puff go at once.
	 */
	frame(
		on: boolean,
		at: { readonly x: number; readonly y: number; readonly z: number },
		now: number
	): void;
	/** Whether a puff is in the air. */
	readonly busy: boolean;
}

export function createRadioSmoke(rnd: () => number): RadioSmoke {
	const capacity = DEAD_RADIO.puffs;
	const system = createSmokeSystem(capacity, rnd);
	const life = (RADIO_SMOKE.life[0] + RADIO_SMOKE.life[1]) / 2;
	const plume: Emitter = addEmitter(system, RADIO_SMOKE, {
		at: { x: 0, y: 0, z: 0 },
		cap: capacity,
		rate: steadyRate(capacity, life, 0.9),
		on: false
	});
	let last = -Infinity;
	return {
		system,
		capacity,
		frame(on, at, now) {
			if (now < last) stepSmoke(system, Number.MAX_SAFE_INTEGER / 2, 0);
			const dt = now >= last && Number.isFinite(last) ? now - last : 0;
			last = now;
			plume.x = at.x;
			plume.y = at.y;
			plume.z = at.z;
			if (on && !plume.on) plume.carry = 1;
			plume.on = on;
			stepSmoke(system, now, dt);
		},
		get busy() {
			return system.liveCount > 0;
		}
	};
}
