/**
 * A per-frame callback that cannot take the game down (#1380). A render
 * observer that throws inside `scene.render()` stops the whole render loop:
 * one building's furniture would freeze the game. Wrapped, the first throw is
 * logged once, with what it was drawing, and `onFail` lets that one thing go
 * (removes its observer, hides it); every later frame skips it.
 *
 * View only: it never decides what happened in the game, and the real fix for
 * whatever threw still belongs at its source. This is the backstop.
 */
export function guardFrame(
	what: string,
	frame: () => void,
	onFail: () => void = () => {}
): () => void {
	let failed = false;
	return () => {
		if (failed) return;
		try {
			frame();
		} catch (error: unknown) {
			failed = true;
			console.error(`${what} threw while drawing, so it is skipped from now on.`, error);
			try {
				onFail();
			} catch (again: unknown) {
				console.error(`${what} could not be let go after it threw.`, again);
			}
		}
	};
}
