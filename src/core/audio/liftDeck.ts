/**
 * Heavy hydraulic groan, latch release, and mechanical stop thud for the
 * spare Veritech street bay (#451) and U.N. Spacy underground hangar lift
 * (#1258), on by default (#2228, #2477).
 * Since #2419 main.ts feeds it the spare's bay alone: the hangar lift plays
 * David's recording (core/audio/hangarLift).
 *
 * Engine-free and pure: reads existing bay/lift state without mutating it.
 * `src/ui/liftDeckAudio.ts` synthesises the sounds on the engine's bus (so
 * Sound mute, hidden-tab suspend, and MIA hush all cover it) with a 1-voice
 * cap and zero external assets.
 *
 * Taste call (taste:audio): level, falloff, and pitch range were heard and
 * kept by David on 2026-12-21 (#2477).
 */
import type { SpacyHangar } from '../city/spacyHangar';
import type { Vec3 } from '../math';
import { deckTop, type SpacyLift } from '../spacy/lift';
import type { Bay, Rise } from '../spare/spare';

/** Peak gain within `LIFT_DECK_NEAR` metres (taste:audio guess). */
export const LIFT_DECK_GAIN = 0.22;

/** Metres: full gain within this distance (riding on or standing beside the deck). */
export const LIFT_DECK_NEAR = 18;

/** Metres: silent at or beyond this distance. */
export const LIFT_DECK_MAX = 180;

/** Hydraulic motor fundamental frequency range (Hz) across 0..1 deck travel. */
export const LIFT_DECK_GROAN_MIN_HZ = 52;
export const LIFT_DECK_GROAN_MAX_HZ = 64;

export type LiftDeckPhase = 'idle' | 'opening' | 'rising' | 'stopped';

export interface LiftDeckSample {
	readonly phase: LiftDeckPhase;
	readonly at: Vec3;
	/** 0..1 normalized travel progress (for subtle hydraulic pitch modulation). */
	readonly progress: number;
	/** Silent at this distance (m), where it carries further than a lift does (#2902). Absent: `LIFT_DECK_MAX`. */
	readonly reach?: number;
}

export interface LiftDeckCue {
	readonly phase: LiftDeckPhase;
	/** Heavy metallic latch release when a lift cycle begins. */
	readonly latch: boolean;
	/** Continuous low-pass hydraulic motor groan while the deck travels. */
	readonly groan: boolean;
	/** Solid mechanical thud when the moving deck hits its stops. */
	readonly thud: boolean;
}

/** Distance-attenuated gain `distance` metres from the lift deck; 0 beyond `reach` or for invalid distances. */
export function liftDeckGain(distance: number, reach: number = LIFT_DECK_MAX): number {
	if (!Number.isFinite(distance) || distance < 0 || distance >= reach) return 0;
	if (distance <= LIFT_DECK_NEAR) return LIFT_DECK_GAIN;
	const t = (distance - LIFT_DECK_NEAR) / (reach - LIFT_DECK_NEAR);
	const falloff = 1 - t;
	return LIFT_DECK_GAIN * falloff * falloff;
}

/** Hydraulic motor fundamental (Hz) at `progress` (0..1 clamped). */
export function liftDeckGroanHz(progress: number): number {
	const p = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
	return LIFT_DECK_GROAN_MIN_HZ + (LIFT_DECK_GROAN_MAX_HZ - LIFT_DECK_GROAN_MIN_HZ) * p;
}

/** Read-only sample of the spare Veritech street bay (#451) this frame. */
export function spareBaySample(bay: Bay | null, rise: Rise | null): LiftDeckSample | null {
	if (!bay || !rise) return null;
	if (rise.up) return { phase: 'stopped', at: bay.at, progress: 1 };
	if (rise.rise > 0) return { phase: 'rising', at: bay.at, progress: rise.rise };
	if (rise.doors > 0) return { phase: 'opening', at: bay.at, progress: 0 };
	return { phase: 'idle', at: bay.at, progress: 0 };
}

/** Read-only sample of the U.N. Spacy underground hangar lift (#1258) this frame. */
export function spacyLiftSample(
	hangar: SpacyHangar | undefined,
	lift: SpacyLift | null | undefined
): LiftDeckSample | null {
	if (!hangar || !lift) return null;
	const at: Vec3 = { x: hangar.at.x, y: deckTop(hangar, lift.deck), z: hangar.at.z };
	if (lift.ride === 'up') {
		const progress = 1 - lift.deck;
		return lift.door < 1 ? { phase: 'opening', at, progress } : { phase: 'rising', at, progress };
	}
	if (lift.ride === 'down') {
		return { phase: 'rising', at, progress: lift.deck };
	}
	if (lift.door > 0 && lift.door < 1) {
		return { phase: 'opening', at, progress: lift.deck };
	}
	return { phase: 'stopped', at, progress: lift.deck };
}

/**
 * Transitions the 1-voice lift deck cue state machine:
 * - `latch` fires once when a cycle begins (`idle`/`stopped` -> `opening`/`rising`)
 * - `groan` holds true while `next === 'rising'`
 * - `thud` fires once when a moving deck hits its stops (`rising` -> `stopped`)
 */
export function stepLiftDeckCue(prev: LiftDeckPhase, next: LiftDeckPhase): LiftDeckCue {
	const starting =
		(prev === 'idle' || prev === 'stopped') && (next === 'opening' || next === 'rising');
	const stopped = prev === 'rising' && next === 'stopped';
	return {
		phase: next,
		latch: starting,
		groan: next === 'rising',
		thud: stopped
	};
}

const PHASE_RANK: Record<LiftDeckPhase, number> = {
	rising: 3,
	opening: 2,
	stopped: 1,
	idle: 0
};

/** Picks at most one active lift/bay sample (1-voice cap), preferring rising > opening > stopped, then nearest to `ear`. */
export function pickActiveLiftDeck(
	samples: readonly (LiftDeckSample | null)[],
	ear: Vec3 | null
): LiftDeckSample | null {
	let best: LiftDeckSample | null = null;
	let bestRank = -1;
	let bestDist = Infinity;
	for (const s of samples) {
		if (!s) continue;
		const rank = PHASE_RANK[s.phase];
		const dist = ear ? Math.hypot(s.at.x - ear.x, s.at.y - ear.y, s.at.z - ear.z) : 0;
		if (rank > bestRank || (rank === bestRank && dist < bestDist)) {
			best = s;
			bestRank = rank;
			bestDist = dist;
		}
	}
	return best;
}

/**
 * `?liftdeckaudio=off` (or 0, false): `view`. Kill switch for the spare bay
 * hydraulic groan and latch/stop sounds (#2228); on by default (#2477).
 */
export function pickLiftDeckAudio(search: string): boolean {
	const raw = new URLSearchParams(search).get('liftdeckaudio')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
