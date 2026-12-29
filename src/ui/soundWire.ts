/**
 * What an Earth or Cyclone sound's `*.wire.ts` module receives and returns
 * (#3721, following #1812). Each `*Audio.wire.ts` file beside its sound imports
 * types from here — never from `soundWires.ts`, which gathers those files.
 *
 * Render only reads: wires react to `RunStep` and read `run`/`rules` each frame,
 * never writing into `run`.
 */
import type { Ear } from '../core/audio/intruder';
import type { StepSurface } from '../core/audio/steps';
import type { Placement } from '../core/city/dressing';
import type { CityLayout } from '../core/city/layout';
import type { Ruins } from '../core/city/ruin';
import type { MovedCar } from '../core/drive';
import type { Vec3 } from '../core/math';
import type { Run, RunRules, RunStep } from '../core/run';
import { victorious, WAVES } from '../core/waves/waves';
import type { EngineAudio } from './engineAudio';

export interface SoundWireDeps {
	readonly engine: EngineAudio;
	readonly search: string;
	readonly onEarth: boolean;
	readonly lowPower: () => boolean;
}

export interface SoundStepCtx {
	readonly step: RunStep;
	readonly run: Run;
	readonly rules: RunRules;
	readonly stepMs: number;
	readonly ear: Ear | null;
	readonly layout: CityLayout | null;
}

export interface SoundFrameCtx {
	readonly run: Run;
	readonly rules: RunRules;
	readonly inCity: boolean;
	readonly paused: boolean;
	readonly ended: number | null;
	readonly frozen: boolean;
	/** Camera listener ear (used by fireAudio, invidAudio, etc.). */
	readonly ear: Ear | null;
	/** Drawn-eye ear (used by decoyHumAudio, etc.). */
	readonly seenEar: Ear | null;
	readonly layout: CityLayout | null;
	readonly placements: readonly Placement[];
	readonly ruins: Ruins | null;
	readonly carsDrawn: readonly MovedCar[];
	/** Current sandstorm wind (0..1), or null when there is no storm view. */
	readonly stormWind: number | null;
}

/** A pilot's foot coming down, this page's own or (with `from`) another player's. */
export interface SoundFootstep {
	readonly at: Vec3;
	readonly surface: StepSurface;
	readonly rules: RunRules;
	/** Speed down (m/s) for a landing. */
	readonly landed?: number | undefined;
	readonly from?: { readonly gain: number; readonly pan: number } | undefined;
}

export interface SoundWire {
	step?(ctx: SoundStepCtx): void;
	frame?(ctx: SoundFrameCtx): void;
	reset?(): void;
	/** True when this sound played the footstep, so the floor's own stays quiet. */
	footstep?(foot: SoundFootstep): boolean;
}

export type SoundWireFactory = (deps: SoundWireDeps) => SoundWire;

/** One `*Audio.wire.ts` file's exports when auto-registered by `soundWires.ts`. */
export interface SoundWireModule {
	readonly default?: SoundWireFactory;
}

/** Updates a `document.body.dataset` check hook when running in a browser. */
export function setDataset(key: string, value: string): void {
	if (typeof document === 'undefined') return;
	if (document.body.dataset[key] !== value) document.body.dataset[key] = value;
}

/**
 * Whether the run's world has ended or frozen for a wave ending (#3791):
 * space portal end, the Victory stamp down, or End run in endless.
 */
export function runSoundEnded(
	run: Pick<Run, 'waves'> & Partial<Pick<Run, 'mission'>>,
	rules?: Pick<RunRules, 'waves'> | null
): boolean {
	return (
		run.mission?.phase === 'ended' ||
		run.waves?.over === 'quit' ||
		!!run.waves?.quit ||
		victorious(run.waves ?? null, rules?.waves ?? WAVES)
	);
}

/** Whether continuous world/vehicle sound in a frame should be silent (#3791). */
export function frameSoundEnded(ctx: Pick<SoundFrameCtx, 'run' | 'rules' | 'ended'>): boolean {
	return ctx.ended !== null || runSoundEnded(ctx.run, ctx.rules);
}
