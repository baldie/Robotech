/**
 * David's own sounds for every Invid shot and for its charging up on Earth
 * (#3747): `invid_laser_1` (adjusted by Invid size: bigger = louder and lower)
 * and `earth_invid_laser_powering_up` (aligned so its end lands on the shot,
 * heard over everything else, cut short when a shot is called off).
 *
 * Engine-free: clip measurements, size ladder, distance fall-off, stereo pan,
 * charge timing alignment, and burst voice-capping/tail-fading numbers.
 * `src/ui/invidWeaponAudio.ts` plays what this says on the engine's unmuffled
 * master bus (`bus.out`), so indoor walls never hide a Soldier or an Enforcer
 * beaming through a house, while Sound mute, hidden-tab suspend, world cover
 * and MIA hush all cover both clips.
 *
 * Taste call (taste:audio): the files are David's; the size scaling (levels and
 * playback rates), fall-off, burst tail length and voice caps are guesses, not
 * yet heard by him.
 */
import type {
	InvidWeaponCharge,
	InvidWeaponFire,
	InvidWeaponKind
} from '../earth/invidWeaponEvents';
import type { Vec3 } from '../math';
import { voiceAt, type Ear } from './intruder';

/** A mono file copied at unity to both L and R in Web Audio measures +3.01 dB louder in stereo. */
export const MONO_UPMIX_DB = 10 * Math.log10(2);

/**
 * The shipped clips as encoded (`assets/audio/sfx/<name>.ogg` and `.m4a`),
 * measured with ffmpeg's ebur128:
 * - `invid_laser_1`: 1.401 s mono (trimmed 0.215-1.616 s of David's 1.616 s Ogg
 *   to drop silent/hiss lead-in, encoded -3 dB for codec headroom; -16.7 LUFS
 *   mono / -13.7 LUFS stereo-equivalent, worst true peak -3.5 dBFS on AAC).
 * - `earth_invid_laser_powering_up`: 0.905 s stereo (trimmed 0.000-0.905 s of
 *   David's 1.000 s WAV to drop silent tail past 0.90 s; -13.3 LUFS stereo,
 *   worst true peak -1.8 dBFS on AAC).
 */
export const INVID_WEAPON_CLIPS = {
	invid_laser_1: { lufs: -16.7, peakDb: -3.5, seconds: 1.401, mono: true },
	earth_invid_laser_powering_up: { lufs: -13.3, peakDb: -1.8, seconds: 0.905, mono: false }
} as const;

export type InvidWeaponClip = keyof typeof INVID_WEAPON_CLIPS;
export const INVID_WEAPON_CLIP_NAMES = Object.keys(INVID_WEAPON_CLIPS) as InvidWeaponClip[];

export interface WeaponVoiceSpec {
	/** Target stereo-equivalent loudness at `near` (LUFS). */
	readonly lufs: number;
	/** Playback rate (pitch): smaller = higher, bigger = lower. */
	readonly rate: number;
	/** Full level within this distance (m). */
	readonly near: number;
	/** Metres past `near` at which level halves. */
	readonly halfAt: number;
	/** Silent at or beyond this distance (m). */
	readonly far: number;
}

/**
 * Every armed Earth Invid weapon's shot and warning tuning, ordered strictly by
 * size (Soldier 2.28 m < Scout 2.5 m < Shock Trooper 4.8 m < Royal Command 8.75 m < Enforcer
 * 9.7 m): bigger Invid are louder and lower.
 *
 * Warnings sit 2 to 5.5 LU above the Cyclone's standing hum (-20 LUFS) and keep
 * rate >= 0.76 so the rising sweep stays clear on a phone speaker.
 */
export const INVID_WEAPON_SPECS: Readonly<
	Record<InvidWeaponKind, { readonly shot: WeaponVoiceSpec; readonly charge: WeaponVoiceSpec }>
> = {
	soldierLaser: {
		shot: { lufs: -22, rate: 1.18, near: 12, halfAt: 28, far: 160 },
		charge: { lufs: -18, rate: 1.1, near: 18, halfAt: 38, far: 140 }
	},
	scoutDiscs: {
		shot: { lufs: -21, rate: 1.1, near: 14, halfAt: 32, far: 180 },
		charge: { lufs: -17.5, rate: 1.04, near: 20, halfAt: 44, far: 160 }
	},
	trooperDiscs: {
		shot: { lufs: -19.5, rate: 0.98, near: 18, halfAt: 45, far: 240 },
		charge: { lufs: -16.5, rate: 0.96, near: 26, halfAt: 60, far: 220 }
	},
	royalGun: {
		shot: { lufs: -17.5, rate: 0.84, near: 26, halfAt: 70, far: 340 },
		charge: { lufs: -15.5, rate: 0.86, near: 40, halfAt: 85, far: 320 }
	},
	enforcerChin: {
		shot: { lufs: -16.5, rate: 0.78, near: 26, halfAt: 70, far: 340 },
		charge: { lufs: -15, rate: 0.82, near: 32, halfAt: 75, far: 280 }
	},
	enforcerBeam: {
		shot: { lufs: -15, rate: 0.68, near: 35, halfAt: 95, far: 480 },
		charge: { lufs: -14.5, rate: 0.76, near: 55, halfAt: 115, far: 420 }
	}
};

export const INVID_WEAPON_SOUND = {
	/** Voice limits: keep bursts crisp and never saturate a phone speaker. */
	voices: {
		shot: { desktop: 4, lowPower: 2 },
		burst: { desktop: 2, lowPower: 1 },
		charge: { desktop: 3, lowPower: 2 }
	},
	/** Burst disc pulse shaping (s): punchy attack + smooth tail fade instead of 1.4 s per disc. */
	burstHoldS: 0.14,
	burstFadeOutS: 0.2,
	/** Single shot edge fades (s). */
	shotFadeInS: 0.005,
	shotFadeOutS: 0.04,
	/** Charge warning edge fades (s), and quick fade-out when a shot is called off (#3586). */
	chargeFadeInS: 0.015,
	chargeFadeOutS: 0.02,
	cancelFadeS: 0.045,
	/** Smooth fade-out when a louder/newer shot displaces an older tail (s). */
	tailCutS: 0.05,
	/** Subtle pitch wander so consecutive shots in a burst never phase-comb. */
	rateJitter: { single: 0.015, burst: 0.025 }
} as const;

/** Stereo-equivalent integrated loudness of `clip` played at unity gain. */
export function invidWeaponStereoLufs(clip: InvidWeaponClip): number {
	const meta = INVID_WEAPON_CLIPS[clip];
	return meta.lufs + (meta.mono ? MONO_UPMIX_DB : 0);
}

/** Linear gain that lands `clip` at `targetLufs` stereo-equivalent LUFS. */
export function invidWeaponGain(clip: InvidWeaponClip, targetLufs: number): number {
	return 10 ** ((targetLufs - invidWeaponStereoLufs(clip)) / 20);
}

/** 0..1 distance fall-off: full within `near`, halving every `halfAt`, smooth taper to 0 at `far`. */
export function weaponFalloff(
	distance: number,
	spec: Pick<WeaponVoiceSpec, 'near' | 'halfAt' | 'far'>
): number {
	if (!(distance >= 0) || distance >= spec.far) return 0;
	const past = Math.max(0, distance - spec.near);
	const law = spec.halfAt / (spec.halfAt + past);
	const taperStart = spec.far * 0.7;
	if (distance <= taperStart) return law;
	const k = (distance - taperStart) / (spec.far - taperStart);
	return law * (1 - k * k * (3 - 2 * k));
}

/**
 * Lines up the end of the charge-up clip with the instant the shot fires:
 * - If the clip (at `rate`) is shorter than `chargeMs`, delays start by `delayS`.
 * - If longer, starts `offsetS` seconds into the buffer so it finishes right on the shot.
 */
export function alignCharge(
	chargeMs: number,
	clipSeconds: number,
	rate: number
): { readonly delayS: number; readonly offsetS: number; readonly playS: number } {
	const chargeS = Math.max(0, chargeMs / 1000);
	const effectiveS = clipSeconds / rate;
	if (effectiveS <= chargeS) {
		return { delayS: chargeS - effectiveS, offsetS: 0, playS: effectiveS };
	}
	const trimWallS = effectiveS - chargeS;
	return { delayS: 0, offsetS: trimWallS * rate, playS: chargeS };
}

/** Distance-attenuated linear gain for a charging warning `distance` metres away. */
export function chargeGainAt(weapon: InvidWeaponKind, distance: number): number {
	const spec = INVID_WEAPON_SPECS[weapon].charge;
	const fall = weaponFalloff(distance, spec);
	return fall > 0 ? invidWeaponGain('earth_invid_laser_powering_up', spec.lufs) * fall : 0;
}

/** Distance (m) over which stereo pan ramps from centred at the ear to full width. */
const PAN_RAMP_M = 4;

/** Stereo pan (-1..1) toward `at` from `ear`, centred right beside the ear. */
export function weaponPan(at: Vec3, ear: Ear | null): number {
	if (!ear) return 0;
	const d = Math.hypot(at.x - ear.eye.x, at.y - ear.eye.y, at.z - ear.eye.z);
	return voiceAt(at, ear).pan * Math.min(1, d / PAN_RAMP_M);
}

export interface ChargeCue {
	readonly clip: 'earth_invid_laser_powering_up';
	readonly gain: number;
	readonly pan: number;
	readonly rate: number;
	readonly delayS: number;
	readonly offsetS: number;
	readonly playS: number;
}

export interface ShotCue {
	readonly clip: 'invid_laser_1';
	readonly gain: number;
	readonly pan: number;
	readonly rate: number;
	readonly burst: boolean;
	/** Playback duration (s) for burst voices; undefined plays the full clip. */
	readonly durationS?: number;
	readonly fadeInS: number;
	readonly fadeOutS: number;
}

/** Computes how a charge-up warning plays from `ear`; null when out of earshot. */
export function chargeCue(
	event: Pick<InvidWeaponCharge, 'weapon' | 'at' | 'chargeMs'>,
	ear: Ear | null,
	clipSeconds: number = INVID_WEAPON_CLIPS.earth_invid_laser_powering_up.seconds
): ChargeCue | null {
	if (!ear) return null;
	const spec = INVID_WEAPON_SPECS[event.weapon].charge;
	const d = Math.hypot(event.at.x - ear.eye.x, event.at.y - ear.eye.y, event.at.z - ear.eye.z);
	const gain = chargeGainAt(event.weapon, d);
	if (gain <= 0) return null;
	const { delayS, offsetS, playS } = alignCharge(event.chargeMs, clipSeconds, spec.rate);
	return {
		clip: 'earth_invid_laser_powering_up',
		gain,
		pan: weaponPan(event.at, ear),
		rate: spec.rate,
		delayS,
		offsetS,
		playS
	};
}

/** Computes how an Invid shot plays from `ear`; null when out of earshot. */
export function shotCue(
	event: Pick<InvidWeaponFire, 'weapon' | 'at' | 'burst'>,
	ear: Ear | null,
	// eslint-disable-next-line robotech/no-wall-clock -- default draw for subtle pitch variety only
	random: () => number = Math.random
): ShotCue | null {
	if (!ear) return null;
	const spec = INVID_WEAPON_SPECS[event.weapon].shot;
	const d = Math.hypot(event.at.x - ear.eye.x, event.at.y - ear.eye.y, event.at.z - ear.eye.z);
	const fall = weaponFalloff(d, spec);
	if (fall <= 0) return null;
	const jitter = event.burst
		? INVID_WEAPON_SOUND.rateJitter.burst
		: INVID_WEAPON_SOUND.rateJitter.single;
	const rate = spec.rate * (1 + (random() * 2 - 1) * jitter);
	const gain = invidWeaponGain('invid_laser_1', spec.lufs) * fall;
	return {
		clip: 'invid_laser_1',
		gain,
		pan: weaponPan(event.at, ear),
		rate,
		burst: event.burst,
		...(event.burst
			? {
					durationS: INVID_WEAPON_SOUND.burstHoldS + INVID_WEAPON_SOUND.burstFadeOutS,
					fadeInS: INVID_WEAPON_SOUND.shotFadeInS,
					fadeOutS: INVID_WEAPON_SOUND.burstFadeOutS
				}
			: {
					fadeInS: INVID_WEAPON_SOUND.shotFadeInS,
					fadeOutS: INVID_WEAPON_SOUND.shotFadeOutS
				})
	};
}
