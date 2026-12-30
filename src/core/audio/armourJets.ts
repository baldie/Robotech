/**
 * The Cyclone armour's back jets on Earth (#3449): David's `earth_armour_jets_loop`
 * while gliding at a sprint (#3393), `earth_armour_jump` leaving the ground
 * (#3299), and his Veritech's `afterburner_loop` under it while the thrusters
 * push. Engine-free; src/ui/armourJetsAudio plays them on the engine's bus,
 * so the Sound mute, the hidden-tab suspend and the MIA hush cover them.
 *
 * Render only reacts (CLAUDE.md "Loop features"): the glide reads core's
 * `drive.armour.hover` and speed, the burn its `burnMs`, and the jump answers
 * `RunStep.armour.jumped`. None changes any game rule.
 *
 * Taste call (taste:audio): David's files ship as they come; the levels,
 * the fade times and the afterburner as the burn are guesses, not yet heard by him.
 */
import { ARMOUR, standsArmoured } from '../drive/armour';
import type { Drive } from '../drive/drive';
import { clamp } from '../math';

/** Decibels the jump one-shot is encoded down: the master peaks at full scale. */
export const ARMOUR_JUMP_HEADROOM_DB = 3;

/**
 * Where David's jump sound actually starts and ends in the master (#3449): the
 * supplied Ogg opens on 0.34 s of a faint lead-in click (-33 dB) and digital
 * silence before the thrusters catch, and decays past -75 dB by 2.14 s. The
 * master is untouched; only this stretch ships so the kick lands on the press.
 */
export const ARMOUR_JUMP_TRIM = {
	from: 0.34,
	to: 2.14,
	fadeInS: 0.005,
	fadeOutS: 0.02
} as const;

/** The glide loop as shipped (mono, crossfaded), measured with ffmpeg's ebur128 on the Ogg. */
export const ARMOUR_JETS_LOOP_CLIP = { name: 'earth_armour_jets_loop', lufs: -18.6 } as const;

/**
 * The jump's burn (#3449): David made no file for it, so it borrows his
 * Veritech's afterburner (his answer on #3480: "use existing sounds from city").
 * A loop, as the burn is as long as jump is held. Measured with ffmpeg's ebur128
 * on the Ogg, and level throughout.
 */
export const ARMOUR_BURN_CLIP = { name: 'afterburner_loop', lufs: -13.4 } as const;

/**
 * The jump takes as shipped (trimmed, ARMOUR_JUMP_HEADROOM_DB down), measured
 * with ffmpeg's ebur128 on each shipped Ogg. Adding another take here rotates
 * through them without back-to-back repeats.
 */
export const ARMOUR_JUMP_CLIPS = {
	earth_armour_jump: { lufs: -15.9 }
} as const;

export type ArmourJumpClip = keyof typeof ARMOUR_JUMP_CLIPS;
export const ARMOUR_JUMP_CLIP_NAMES = Object.keys(ARMOUR_JUMP_CLIPS) as ArmourJumpClip[];

export const ARMOUR_JETS = {
	/**
	 * Loudness at the ear (LUFS): clearly heard on a phone's speaker alongside
	 * the Cyclone's hum (-20..-17), while leaving room under Invid alerts and
	 * guns (-18) so the player still hears what is hunting them.
	 * The burn sits over the glide, just under the kick it follows.
	 */
	lufs: { glide: -23, burn: -22, jump: -21 },
	/** Seconds the glide loop fades in and out with the jets (render/city/cycloneArmour). */
	fadeInS: 0.12,
	fadeOutS: 0.16,
	/** Seconds the glide level tracks speed changes over, as a time constant. */
	followS: 0.04,
	/** Seconds the burn catches and dies over: as its flame does (render/city/cycloneArmour EASE). */
	burnInS: 0.03,
	burnOutS: 0.08
} as const;

const GLIDE_GAIN = 10 ** ((ARMOUR_JETS.lufs.glide - ARMOUR_JETS_LOOP_CLIP.lufs) / 20);

/** Linear gain for the glide loop on `drive`; 0 when not gliding in armour. */
export function armourGlideGain(
	drive: Pick<Drive, 'vx' | 'vz' | 'dead' | 'armour'> | null | undefined,
	jog: number = ARMOUR.legs.jog
): number {
	if (!drive || drive.dead || !standsArmoured(drive) || !drive.armour?.hover) return 0;
	const speed = Math.hypot(drive.vx, drive.vz);
	const share = clamp(speed / Math.max(jog, 1e-6), 0, 1);
	return GLIDE_GAIN * share;
}

const BURN_GAIN = 10 ** ((ARMOUR_JETS.lufs.burn - ARMOUR_BURN_CLIP.lufs) / 20);

/** Linear gain for the jump's burn on `drive`: full while core says its thrusters push, else 0. */
export function armourBurnGain(drive: Pick<Drive, 'dead' | 'armour'> | null | undefined): number {
	if (!drive || drive.dead || !standsArmoured(drive)) return 0;
	return (drive.armour?.burnMs ?? 0) > 0 ? BURN_GAIN : 0;
}

/**
 * Picks one take from `takes` deterministically from `pick` (the sim clock's
 * step count), never repeating `last` back to back when more than one take
 * exists. Null only if `takes` is empty.
 */
export function pickArmourJump<T>(takes: readonly T[], last: T | null, pick: number): T | null {
	if (!takes.length) return null;
	if (takes.length === 1) return takes[0]!;
	const i = ((Math.trunc(pick) % takes.length) + takes.length) % takes.length;
	const chosen = takes[i]!;
	return chosen === last ? takes[(i + 1) % takes.length]! : chosen;
}

/** Which jump clip plays and at what gain, given the `last` clip played and the sim `pick`. */
export function armourJumpCue(
	last: ArmourJumpClip | null,
	pick: number
): { readonly clip: ArmourJumpClip; readonly gain: number } {
	const clip = pickArmourJump(ARMOUR_JUMP_CLIP_NAMES, last, pick)!;
	const gain = 10 ** ((ARMOUR_JETS.lufs.jump - ARMOUR_JUMP_CLIPS[clip].lufs) / 20);
	return { clip, gain };
}

/** The kill switch, `view`: `?armourjets=off` silences the glide and the burn and restores the Battloid hop on jump. */
export function pickArmourJetsSound(search: string): boolean {
	const raw = new URLSearchParams(search).get('armourjets')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
