/**
 * The release boot check's view into the game (spec §4): it waits for
 * `window.__robotechReady` and watches `window.__robotechFrames` climb, so a
 * build that loads but never draws, or stops drawing, is not promoted.
 */
export interface ReadyTarget {
	__robotechReady?: boolean;
	__robotechFrames?: number;
}

declare global {
	// eslint-disable-next-line @typescript-eslint/no-empty-object-type
	interface Window extends ReadyTarget {}
}

/** Returns the function to call once per rendered frame. */
export function createReadySignal(target: ReadyTarget): () => void {
	let frames = 0;
	return () => {
		frames++;
		target.__robotechFrames = frames;
		target.__robotechReady = true;
	};
}
