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

const NOTE =
	'<div id="cover-stuck" role="alert"><p>Still loading. If it stays stuck, reload.</p>' +
	'<button type="button">Reload</button></div>';

/** Starts watching; returns the stop. `files` is how many files have come in so far. */
export function watchCover(page: WatchedPage, files: () => number, reload: () => void): () => void {
	let seen = '';
	let still = 0;
	/** Nobody is waiting on a load: the world shows, or the page waits for the player, or said it failed. */
	const idle = (why: string | undefined) =>
		!why ||
		(why === 'title' && !!page.querySelector('#intro.ready')) ||
		!!page.querySelector('dialog[open]') ||
		!!page.querySelector('#boot-fail');
	const beat = () => {
		if (page.hidden) return;
		const why = page.body.dataset['covered'];
		const note = page.querySelector('#cover-stuck');
		if (idle(why)) {
			still = 0;
			note?.remove();
			return;
		}
		const now = `${why}:${files()}:${page.querySelector('.intro-progress')?.getAttribute('aria-valuenow') ?? ''}`;
		// Counted in beats, not by the clock: a page frozen by its own work is not stuck.
		still = now === seen ? still + 1 : 0;
		seen = now;
		if (still < STUCK_S || note) return;
		page.body.insertAdjacentHTML('beforeend', NOTE);
		page.querySelector('#cover-stuck')?.querySelector('button')?.addEventListener('click', reload);
	};
	const timer = setInterval(beat, 1000);
	return () => clearInterval(timer);
}
