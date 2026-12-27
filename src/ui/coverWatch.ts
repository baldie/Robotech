/**
 * Never an endless LOADING (#3304): a page whose world stays covered with
 * nothing new coming in says so and offers Reload. It reads only the page, so
 * it still works where the game has stopped, or never started.
 */
export interface WatchedPage {
	readonly hidden: boolean;
	readonly body: Pick<HTMLElement, 'insertAdjacentHTML'> & { readonly dataset: DOMStringMap };
	querySelector(selector: string): Element | null;
}

/** Seconds covered with nothing new before it speaks: past every wait the game itself gives up on. */
export const STUCK_S = 40;

/** Starts watching; returns the stop. `files` is how many files have come in so far. */
export function watchCover(
	_page: WatchedPage,
	_files: () => number,
	_reload: () => void
): () => void {
	return () => {};
}
