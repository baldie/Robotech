/**
 * What the page has fetched so far (#3010), for a wait that lasts as long as
 * things keep coming in (render/settle `settleWhileMoving`). Counted as each
 * lands: the browser's own list of them stops at its first 250.
 */
export interface Arrivals {
	/** Changes whenever something has landed; and on every ask while the page is hidden, where nothing is drawn. */
	count(): number;
	stop(): void;
}

export function countArrivals(): Arrivals {
	let landed = 0;
	const watch =
		typeof PerformanceObserver === 'function'
			? new PerformanceObserver((list) => (landed += list.getEntries().length))
			: null;
	watch?.observe({ type: 'resource' });
	return {
		count: () => (document.hidden ? ++landed : landed),
		stop: () => watch?.disconnect()
	};
}
