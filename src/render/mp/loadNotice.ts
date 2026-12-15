/**
 * A model the tracer needs that would not load (#1607): said on screen while
 * the tracer is on, beside its name field, not only in the console. Before
 * this, a Veritech that failed to load left only a console line, and the
 * other players were a name tag over nothing.
 */

/** The line it is said on: a DOM element, or anything shaped like one. */
export interface NoticeLine {
	textContent: string | null;
	// The DOM also allows "until-found".
	hidden: boolean | string;
}

/** `load`'s result, or null when it failed, and then `what` is said on `line` (and logged). */
export async function watchLoad<T>(
	what: string,
	load: Promise<T>,
	line: NoticeLine
): Promise<T | null> {
	try {
		return await load;
	} catch (error: unknown) {
		console.warn(`mptabs: ${what} could not load`, error);
		const said = `${what} could not load: the other players may not show. Reload to retry.`;
		line.textContent = line.hidden || !line.textContent ? said : `${line.textContent} ${said}`;
		line.hidden = false;
		return null;
	}
}
