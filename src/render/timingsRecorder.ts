/** A session's timings as they are taken (#3864). */
import type { Freeze, PlayLook, Stretch } from '../core/timings/part';

export interface SessionRecorder {
	idle: boolean;
	/** One frame. True when it closed a stretch. */
	frame(intervalMs: number, loopMs: number, renderMs: number, gpuMs: number): boolean;
	step(clockMs: number, step: object): void;
	fell(metres: number): void;
	/** The tab was hidden: its next interval is the time away. */
	gap(): void;
	/** The part so far, the stretch under way in it. */
	part(): { readonly stretches: readonly Stretch[]; readonly freezes: readonly Freeze[] };
	/** Seconds of play in the part so far. */
	readonly seconds: number;
	/** The part holds all it may. */
	readonly full: boolean;
	/** Starts the next part, empty. */
	next(): void;
}

export function createSessionRecorder(look: () => PlayLook): SessionRecorder {
	return {
		idle: !look,
		frame: () => false,
		step() {},
		fell() {},
		gap() {},
		part: () => ({ stretches: [], freezes: [] }),
		seconds: -1,
		full: false,
		next() {}
	};
}
