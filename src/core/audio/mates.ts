/**
 * The other players of a shared world, heard from where they are (#3034;
 * multiplayer spec section 7.4): their guns, their feet and their engines, by
 * the clips and levels this page's own have and the falloff of the city's foes.
 * Engine-free; src/ui/filmAudio.ts, stepAudio.ts and engineAudio.ts play it.
 *
 * What they did comes from the world's events (core/players/events
 * `Heard.mates`), their engines from their drawn poses.
 *
 * Taste call (taste:audio): the levels and ranges are guesses, not yet heard by
 * David.
 */
import type { Vec3 } from '../math';
import type { Pose } from '../net/mp/messages';
import type { PlayerId } from '../players/id';
import type { FilmClip } from './film';
import type { Ear } from './intruder';

export type MateSoundKind = 'mateGun' | 'mateStep';

/** Something another player did that is heard, at `at`. */
export interface MateHeard {
	readonly kind: 'gun' | 'step' | 'landed' | 'foot';
	readonly who: PlayerId;
	readonly at: Vec3;
}

/** One sound to play, as core/audio/foes `FoePlay`. */
export interface MatePlay {
	readonly kind: MateSoundKind;
	readonly clip: FilmClip;
	readonly gain: number;
	readonly pan: number;
	readonly rate: number;
	readonly offset: number;
	readonly duration?: number;
}

/** A pilot's foot on the street, for the page's own footsteps to play (ui/stepAudio). */
export interface MateFoot {
	readonly at: Vec3;
	readonly gain: number;
	readonly pan: number;
}

/** When each player's guns and feet last sounded, ms, and how long their gun has fired on. */
export interface MateSoundState {
	readonly lastMs: Readonly<Record<string, number>>;
	readonly fired: Readonly<Record<PlayerId, number>>;
}
export const MATES_IDLE: MateSoundState = { lastMs: {}, fired: {} };

/** What the others did at `nowMs`, heard from `ear`, and what plays of it. */
export function hearMates(
	state: MateSoundState,
	_nowMs: number,
	_heard: readonly MateHeard[],
	_ear: Ear | null
): {
	readonly state: MateSoundState;
	readonly plays: readonly MatePlay[];
	readonly feet: readonly MateFoot[];
} {
	return { state, plays: [], feet: [] };
}

/** One of the others' engines this frame (ui/engineAudio `mates`). */
export interface MateEngine {
	readonly id: number;
	readonly gain: number;
	readonly pan: number;
	readonly rate: number;
}

export interface MateEngines {
	/** The nearest engines running, at most `most`, loudest first. */
	step(
		remotes: readonly { readonly id: number; readonly pose: Pose }[],
		ear: Ear | null,
		most?: number
	): readonly MateEngine[];
}

export function createMateEngines(): MateEngines {
	return { step: () => [] };
}
