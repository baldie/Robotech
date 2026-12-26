/** The Flowers of Life turning (#3228): a stub, for its test. */
import type { EngineAudio } from './engineAudio';

export const RUSTLE = {
	/** Level with every flower turning, beside it. */
	gain: 0.05
} as const;

export interface RustleAudio {
	/** Every frame: how loud it is heard (0..1 of full; 0 lets it go) and to which side. */
	frame(level: number, pan: number): void;
}

export function createRustleAudio(_engine: Pick<EngineAudio, 'bus'>): RustleAudio {
	return { frame() {} };
}

/** How much of it reaches an ear `d` m off. */
export const rustleShare = (_d: number): number => 1;
