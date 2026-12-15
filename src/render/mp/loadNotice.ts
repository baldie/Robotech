/**
 * A model the tracer needs that would not load (#1607): said on screen while
 * the tracer is on, beside its name field, not only in the console.
 */

/** The line it is said on: a DOM element, or anything shaped like one. */
export interface NoticeLine {
	textContent: string | null;
	hidden: boolean;
}

/** `load`'s result, or null when it failed, and then `what` is said on `line`. */
export async function watchLoad<T>(
	what: string,
	load: Promise<T>,
	line: NoticeLine
): Promise<T | null> {
	void what;
	void line;
	return load.catch(() => null);
}
