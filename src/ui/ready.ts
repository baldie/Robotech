/**
 * The release boot check's view into the game (spec §4): it waits for
 * `window.__robotechReady` and watches `window.__robotechFrames` climb, so a
 * build that loads but never draws, or stops drawing, is not promoted.
 *
 * `__robotechBackdrop` goes true once the backdrop has its final ships
 * (#155): play never waits for them, but the visual capture does, so its
 * fake-clock frames are the same on every run.
 */
export interface ReadyTarget {
	__robotechReady?: boolean;
	__robotechFrames?: number;
	__robotechBackdrop?: boolean;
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

/** Sets `__robotechBackdrop` once `backdrop` settles, whichever way. */
export function signalBackdrop(target: ReadyTarget, backdrop: Promise<unknown>): Promise<void> {
	return backdrop
		.then(
			() => undefined,
			() => undefined
		)
		.then(() => {
			target.__robotechBackdrop = true;
		});
}
