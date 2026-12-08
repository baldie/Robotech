/**
 * Guardian after the arrival (#302). A page that opens in space has no Guardian
 * at boot: its code and the hero's `guardian` variant are fetched once, the
 * first time a run heads into the city, and swapped in under the arrival's
 * black. A space-only run never pays for them.
 *
 * It never rejects: a failed fetch is logged and the city plays on as a
 * fighter; the next arrival tries again.
 */
export interface GuardianLoad<T> {
	/** Starts the fetch, once; resolves to what loaded, or null (failed, or `?guardian=off`). */
	start(): Promise<T | null>;
	/** What has loaded so far: null until it has. */
	readonly ready: T | null;
}

/** `load` is null with `?guardian=off`: there is nothing to fetch. */
export function createGuardianLoad<T>(
	load: (() => Promise<T>) | null,
	log: (message: string, error: unknown) => void
): GuardianLoad<T> {
	let ready: T | null = null;
	let pending: Promise<T | null> | null = null;
	return {
		get ready() {
			return ready;
		},
		start() {
			if (!load) return Promise.resolve(null);
			pending ??= load().then(
				(loaded) => (ready = loaded),
				(error: unknown) => {
					log('Guardian could not load; the city plays on as a fighter.', error);
					pending = null;
					return null;
				}
			);
			return pending;
		}
	};
}
