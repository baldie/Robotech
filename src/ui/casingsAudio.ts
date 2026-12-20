/**
 * Procedural Web Audio synth for GU-11 55 mm brass casings (#2226).
 * Stub for TDD gate.
 */
import type { CasingCascade, CasingInput } from '../core/audio/casings';
import type { EngineAudio } from './engineAudio';

export function playCasingCascade(
	_ctx: BaseAudioContext,
	_out: AudioNode,
	_at: number,
	_cascade: CasingCascade
): number {
	return 0;
}

export interface CasingsAudio {
	frame(input: CasingInput): void;
}

export function createCasingsAudio(
	_engine: Pick<EngineAudio, 'bus'>,
	_opts: { lowPower: boolean; random?: () => number }
): CasingsAudio {
	return {
		frame() {
			// stub
		}
	};
}
