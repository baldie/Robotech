/** A wave on Earth (#2906). Typed stubs: no run has waves there yet. */
import type { Vec3 } from '../math';
import type { Run, RunRules, RunStep } from '../run';

export const INVID_WAVES = {
	quietMs: 75_000,
	chase: { out: 270, speed: 25, gap: 60 },
	from: 735,
	apart: 9,
	clear: 250,
	strayMs: 90_000
} as const;

export interface InvidWaveRules {
	readonly tuning: typeof INVID_WAVES;
	readonly code: typeof INVID_WAVE_CODE;
	readonly chase: boolean;
	readonly opening: { readonly index: number; readonly lull: boolean };
	readonly seed: (n: number) => number;
}

export const strays = (_run: Run, _rules: RunRules): readonly Vec3[] => [];

export const INVID_WAVE_CODE = {
	begun: (run: Run, _rules: RunRules, _seed: number): Run => run,
	wavesStep: (step: RunStep, _rules: RunRules): RunStep => step,
	lullLeft: (_run: Run, _rules: RunRules): number | null => null,
	called: (step: RunStep, _rules: RunRules): RunStep => step,
	strays
} as const;
