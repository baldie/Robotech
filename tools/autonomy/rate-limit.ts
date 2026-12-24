// Waits out a short GitHub rate limit (#2856). The Robotech Runner app's quota
// is a fixed hour shared by dispatch, the merge sweep, Keel and the builders,
// so a run that starts just before the reset is refused for a minute or two.
//
// GitHub answers from more than one counter, so only the refused response's
// own headers say which reset to wait for: `gh api rate_limit` may show another.

/** The longest one process waits in total: a sweep job has 10 minutes. */
export const MAX_WAIT_MS = 3 * 60_000;

/** How long a refused response asks us to wait, or null when it is no rate limit. */
export function rateLimitWait(
	res: Pick<Response, 'status' | 'headers'>,
	now: number
): number | null {
	if (res.status !== 403 && res.status !== 429) return null;
	const after = Number(res.headers.get('retry-after'));
	if (after > 0) return after * 1000;
	if (res.headers.get('x-ratelimit-remaining') !== '0') return null;
	const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
	// A second past the reset, since the header is in whole seconds.
	return reset > 0 ? Math.max(0, reset - now) + 1000 : null;
}

/**
 * `fetch` that waits for the reset and asks again, while the waits of all its
 * calls add up to at most `MAX_WAIT_MS`. Past that it returns the refusal.
 * A refused request was never carried out, so a write is safe to send again.
 * Calls waiting at the same moment share one wait. `gaveUp` hears the reset of
 * each refusal it returned, for a caller whose passes catch their own errors.
 */
export function patientFetch(
	send: (url: string, init: RequestInit) => Promise<Response> = (url, init) => fetch(url, init),
	wait: (ms: number) => Promise<unknown> = (ms) => new Promise((r) => setTimeout(r, ms)),
	now: () => number = Date.now,
	gaveUp: (until: string) => void = () => {}
): (url: string, init: RequestInit) => Promise<Response> {
	let left = MAX_WAIT_MS;
	let resting: Promise<unknown> | null = null;
	return async (url, init) => {
		for (;;) {
			const res = await send(url, init);
			const ms = rateLimitWait(res, now());
			if (ms === null) return res;
			if (!resting) {
				const until = new Date(now() + ms).toISOString();
				if (ms > left) {
					console.error(`GitHub rate limit: resets at ${until}, too far off to wait`);
					gaveUp(until);
					return res;
				}
				left -= ms;
				console.error(`GitHub rate limit: waiting until ${until}`);
				resting = wait(ms).finally(() => {
					resting = null;
				});
			}
			await resting;
		}
	};
}
