import type { Load, Place } from './part';

/** One frame, as far as a wait goes. */
export interface LoadFrame {
	/** The title is up: nothing is chosen yet. */
	readonly title: boolean;
	/** A world is being joined. */
	readonly joining: boolean;
	/** The place is loading, or its card holds the run. */
	readonly loading: boolean;
	/** Nothing covers the world and the run's clock moves. */
	readonly playable: boolean;
	readonly paused: boolean;
}

export interface LoadWatch {
	/** Once a frame: the wait that ended with it, or null. */
	frame(frame: LoadFrame, nowMs: number): Load | null;
	/** The tab was hidden: a wait under way can't be measured. */
	away(): void;
}

export function createLoadWatch(options: {
	/** The page opened on the title. */
	readonly titled: boolean;
	readonly place: () => Place;
	/** Whether the page was in the background before `ms`, before anything here ran. */
	readonly hiddenBefore: (ms: number) => boolean;
}): LoadWatch {
	void options;
	return { frame: () => null, away: () => {} };
}
