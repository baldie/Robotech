/**
 * Flowers of Life hallucination spell (#3713): lingering in an untorn Flower of
 * Life shelter zone past a short grace period draws the player under a pink
 * hallucination timed to a 172-second sim clock (matching David's swap-in track
 * `earth_music_invid_hallucination`). Staying until the end is lethal; escaping
 * before the final beat cancels death, fades the music, and carries the
 * hallucination into a depth-scaled recovery with disabled combat and slowed
 * movement that clears as time passes and the player moves farther from the
 * flowers.
 *
 * Engine-free, pure, deterministic on the fixed 60 Hz tick (`STEP_MS`), plain
 * serializable state on `Run.hallucination` (one per player in multiplayer).
 */
import { STEP_MS } from '../loop';
import { clamp, type Vec3 } from '../math';
import {
	FLOWERS,
	flowerShelterDistance,
	inFlowerShelter,
	type Flowers,
	type FlowerTuning,
	type Patch
} from './flowers';

export const HALLUCINATION = {
	/**
	 * Total spell duration from onset to lethal peak (ms): one number in core
	 * matching David's 172 s song so timing is identical muted or unmuted (#3713).
	 */
	durationMs: 172_000,
	/** Short grace period inside a flower shelter before the spell begins (ms). */
	graceMs: 3_000,
	/** Grace exposure decays this many times faster than it builds once clear. */
	graceDecay: 1.5,
	/**
	 * Minimum foot / Cyclone-armour stride share at progress = 1, multiplied on
	 * top of `FLOWERS.wade` inside vines: kept above Quake's ground-friction
	 * stopSpeed floor so the player never stalls dead, while `trapMinFoot` and
	 * `trapMaxDrag` smoothly cap actual speed.
	 */
	trapMinShare: 0.78,
	/** Foot speed drag cap at progress = 1 (m/s), down from `FLOWERS.wadeFoot`. */
	trapMinFoot: 0.55,
	/** Wheel speed drag cap at progress = 1 (m/s), down from `FLOWERS.wadeWheels`. */
	trapMinWheels: 1.2,
	/** Drag rate at progress = 1 (1/s), up from `FLOWERS.drag`. */
	trapMaxDrag: 40,
	/** Shortest recovery duration for an early escape (ms). */
	minRecoveryMs: 3_000,
	/** Longest recovery duration for a last-second escape (ms). */
	maxRecoveryMs: 16_000,
	/** Foot/armour speed share immediately after an early escape (depth -> 0). */
	recoverEarlyShare: 0.85,
	/** Foot/armour speed share immediately after a last-second escape (depth -> 1). */
	recoverLateShare: 0.45,
	/** Wheel speed cap immediately after an early escape (m/s). */
	recoverEarlyWheels: 18,
	/** Wheel speed cap immediately after a last-second escape (m/s). */
	recoverLateWheels: 7,
	/** Distance outside the nearest active flower shelter at which distance relief peaks (m). */
	clearDistanceM: 18,
	/** Extra recovery clock rate when at full `clearDistanceM` (1 + 1.2 = 2.2x). */
	distanceSpeedup: 1.2,
	/** Immediate visual & slowdown relief from putting `clearDistanceM` away from the flowers. */
	distanceRelief: 0.5
} as const;

export type HallucinationPhase = 'grace' | 'trapped' | 'recovering';

/** Plain serializable per-player hallucination state on `Run`. */
export interface HallucinationState {
	readonly phase: HallucinationPhase;
	/**
	 * In `'grace'`: ms lingered toward `graceMs`.
	 * In `'trapped'`: ms since spell start (`0..durationMs`).
	 * In `'recovering'`: effective ms recovered toward `recoveryMs`.
	 */
	readonly elapsedMs: number;
	/**
	 * In `'grace'`: 0.
	 * In `'trapped'`: current spell progress `0..1`.
	 * In `'recovering'`: peak depth `0..1` reached at escape.
	 */
	readonly depth: number;
	/** Total recovery time (ms) in `'recovering'`, derived from `depth`; 0 otherwise. */
	readonly recoveryMs: number;
	/** Visual intensity `0..1` for the renderer to read directly. */
	readonly visual: number;
	/**
	 * Remaining recovery impairment `0..1` in `'recovering'` (1 right at escape,
	 * decreasing with recovery time and distance from the flowers); 0 otherwise.
	 */
	readonly impairment: number;
}

/** Transitions emitted on `RunStep.hallucination` so audio/UI react without diffing state. */
export interface HallucinationEvent {
	readonly started?: true;
	readonly escaped?: true;
	readonly recovered?: true;
	readonly peaked?: true;
	readonly depth?: number;
}

export interface HallucinationStep {
	readonly state: HallucinationState | undefined;
	readonly event?: HallucinationEvent;
	/** True on the exact tick the spell reaches `durationMs` while the player is still inside. */
	readonly kills: boolean;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Whether combat (weapons, missiles, mines) is temporarily disabled by the hallucination spell. */
export function hallucinationDisarms(state: HallucinationState | undefined): boolean {
	return state?.phase === 'trapped' || state?.phase === 'recovering';
}

/** Visual intensity (0..1) for the renderer. */
export function hallucinationVisual(state: HallucinationState | undefined): number {
	return state ? clamp(state.visual, 0, 1) : 0;
}

/** Recovery duration (ms) for an escape at `depth` (0..1). */
export function recoveryDurationMs(depth: number): number {
	return Math.round(
		mix(HALLUCINATION.minRecoveryMs, HALLUCINATION.maxRecoveryMs, clamp(depth, 0, 1))
	);
}

/** Remaining impairment (0..1) in recovery given time cleared (0..1) and distance from flowers (m). */
function recoveryRemaining(timeClear: number, distanceM: number): number {
	const dist = clamp(distanceM / HALLUCINATION.clearDistanceM, 0, 1);
	return clamp((1 - clamp(timeClear, 0, 1)) * (1 - HALLUCINATION.distanceRelief * dist), 0, 1);
}

/**
 * Movement parameters for a player under the hallucination spell or recovering
 * from it. Returns `null` when unaffected (clear or still in grace).
 */
export interface HallucinationMove {
	/** Multiplier on foot / Cyclone-armour movement intent (0..1), applied on top of any vine wade. */
	readonly strideShare: number;
	/** Horizontal speed cap on foot / in armour (m/s). */
	readonly maxFootSpeed: number;
	/** Horizontal speed cap on wheels (m/s). */
	readonly maxWheelSpeed: number;
	/** Velocity drag rate (1/s) above the cap. */
	readonly drag: number;
}

export function hallucinationMove(
	state: HallucinationState | undefined,
	flowerTuning: FlowerTuning = FLOWERS
): HallucinationMove | null {
	if (!state) return null;
	if (state.phase === 'trapped') {
		const curve = Math.pow(clamp(state.depth, 0, 1), 0.85);
		return {
			strideShare: mix(1, HALLUCINATION.trapMinShare, curve),
			// Cap from the base jog-wade speed (~2.35 m/s) down to trapMinFoot so even mid-progress visibly slows walking.
			maxFootSpeed: mix(2.4, HALLUCINATION.trapMinFoot, curve),
			maxWheelSpeed: mix(flowerTuning.wadeWheels, HALLUCINATION.trapMinWheels, curve),
			drag: mix(flowerTuning.drag, HALLUCINATION.trapMaxDrag, curve)
		};
	}
	if (state.phase === 'recovering') {
		const imp = clamp(state.impairment, 0, 1);
		const d = clamp(state.depth, 0, 1);
		const worstShare = mix(HALLUCINATION.recoverEarlyShare, HALLUCINATION.recoverLateShare, d);
		const worstWheels = mix(HALLUCINATION.recoverEarlyWheels, HALLUCINATION.recoverLateWheels, d);
		return {
			strideShare: mix(1, worstShare, imp),
			maxFootSpeed: mix(8.5, 8.5 * worstShare, imp),
			maxWheelSpeed: mix(40, worstWheels, imp),
			drag: flowerTuning.drag
		};
	}
	return null;
}

/**
 * Advances one fixed tick (`STEP_MS`) of a player's Flower of Life hallucination
 * state given their current world position `at` and the town's patches.
 */
export function stepHallucination(
	was: HallucinationState | undefined,
	patches: readonly Patch[] | undefined,
	flowers: Flowers | undefined,
	clock: number,
	at: Vec3 | null,
	flowerTuning: FlowerTuning = FLOWERS,
	dtMs: number = STEP_MS
): HallucinationStep {
	if (!patches?.length || !at) return { state: undefined, kills: false };

	// Once it has begun to take hold, height is no way out: a jump straight up over the plant is still in it.
	const held = was?.phase === 'grace' || was?.phase === 'trapped';
	const where = held ? { ...at, y: 0 } : at;
	const inside = inFlowerShelter(patches, flowers, clock, where, flowerTuning);

	if (inside) {
		if (!was) {
			const elapsedMs = dtMs;
			if (elapsedMs >= HALLUCINATION.graceMs) {
				const spellMs = elapsedMs - HALLUCINATION.graceMs;
				const depth = clamp(spellMs / HALLUCINATION.durationMs, 0, 1);
				return {
					state: {
						phase: 'trapped',
						elapsedMs: spellMs,
						depth,
						recoveryMs: 0,
						visual: depth,
						impairment: 0
					},
					event: { started: true },
					kills: spellMs >= HALLUCINATION.durationMs
				};
			}
			return {
				state: {
					phase: 'grace',
					elapsedMs,
					depth: 0,
					recoveryMs: 0,
					visual: 0,
					impairment: 0
				},
				kills: false
			};
		}

		if (was.phase === 'grace') {
			const elapsedMs = was.elapsedMs + dtMs;
			if (elapsedMs >= HALLUCINATION.graceMs) {
				const spellMs = elapsedMs - HALLUCINATION.graceMs;
				const depth = clamp(spellMs / HALLUCINATION.durationMs, 0, 1);
				return {
					state: {
						phase: 'trapped',
						elapsedMs: spellMs,
						depth,
						recoveryMs: 0,
						visual: depth,
						impairment: 0
					},
					event: { started: true },
					kills: spellMs >= HALLUCINATION.durationMs
				};
			}
			return {
				state: { ...was, elapsedMs },
				kills: false
			};
		}

		if (was.phase === 'recovering') {
			// Re-entering an untorn flower during recovery resumes the spell from the
			// remaining depth instead of granting a fresh grace window.
			const timeLeft = was.recoveryMs > 0 ? clamp(1 - was.elapsedMs / was.recoveryMs, 0, 1) : 0;
			const resumedDepth = clamp(was.depth * timeLeft, 0, 1);
			const spellMs = Math.min(
				HALLUCINATION.durationMs,
				resumedDepth * HALLUCINATION.durationMs + dtMs
			);
			const depth = clamp(spellMs / HALLUCINATION.durationMs, 0, 1);
			const kills = spellMs >= HALLUCINATION.durationMs;
			return {
				state: {
					phase: 'trapped',
					elapsedMs: spellMs,
					depth,
					recoveryMs: 0,
					visual: depth,
					impairment: 0
				},
				event: kills ? { started: true, peaked: true, depth: 1 } : { started: true },
				kills
			};
		}

		// Already `'trapped'`: advance the 172 s sim clock toward lethal peak.
		const alreadyPeaked = was.elapsedMs >= HALLUCINATION.durationMs;
		const elapsedMs = Math.min(HALLUCINATION.durationMs, was.elapsedMs + dtMs);
		const depth = clamp(elapsedMs / HALLUCINATION.durationMs, 0, 1);
		const peakedNow = !alreadyPeaked && elapsedMs >= HALLUCINATION.durationMs;
		return {
			state: {
				phase: 'trapped',
				elapsedMs,
				depth,
				recoveryMs: 0,
				visual: depth,
				impairment: 0
			},
			...(peakedNow ? { event: { peaked: true, depth: 1 } } : {}),
			kills: peakedNow
		};
	}

	// Outside every untorn flower shelter zone.
	if (!was) return { state: undefined, kills: false };

	if (was.phase === 'grace') {
		const elapsedMs = was.elapsedMs - dtMs * HALLUCINATION.graceDecay;
		if (elapsedMs <= 0) return { state: undefined, kills: false };
		return { state: { ...was, elapsedMs }, kills: false };
	}

	const distM = flowerShelterDistance(patches, flowers, clock, at, flowerTuning);

	if (was.phase === 'trapped') {
		// Escaped before the final beat: cancel lethal outcome and enter depth-scaled recovery.
		const depth = clamp(was.depth, 0, 1);
		const recoveryMs = recoveryDurationMs(depth);
		const impairment = recoveryRemaining(0, distM);
		return {
			state: {
				phase: 'recovering',
				elapsedMs: 0,
				depth,
				recoveryMs,
				visual: depth * impairment,
				impairment
			},
			event: { escaped: true, depth },
			kills: false
		};
	}

	// `'recovering'`: moving farther from the flowers speeds up recovery and clears visuals & slowdown.
	const distFactor = clamp(distM / HALLUCINATION.clearDistanceM, 0, 1);
	const elapsedMs = was.elapsedMs + dtMs * (1 + HALLUCINATION.distanceSpeedup * distFactor);
	if (elapsedMs >= was.recoveryMs) {
		return {
			state: undefined,
			event: { recovered: true },
			kills: false
		};
	}
	const timeClear = was.recoveryMs > 0 ? clamp(elapsedMs / was.recoveryMs, 0, 1) : 1;
	const impairment = recoveryRemaining(timeClear, distM);
	return {
		state: {
			...was,
			elapsedMs,
			impairment,
			visual: was.depth * impairment
		},
		kills: false
	};
}

/**
 * Capture / debug preview (`view`, never read in `stepRun`): `?hallucinationshow=0.55`
 * renders the hallucination post-process at that fixed intensity (0..1) so shots can
 * inspect every escalation stage without waiting 172 real seconds. Null when absent.
 */
export function pickHallucinationShow(search: string): number | null {
	const raw = new URLSearchParams(search).get('hallucinationshow')?.trim();
	if (!raw) return null;
	const n = Number(raw);
	return Number.isFinite(n) && n > 0 ? clamp(n, 0, 1) : null;
}
