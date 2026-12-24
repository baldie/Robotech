// Counts the GitHub calls one run makes (#2975). The Robotech Runner app's
// hourly quota is shared by the whole crew, so the merge sweep, its refresh job
// and dispatch each end with one line saying what they spent, and on what.
//
// It only watches: every request goes out as asked and every answer comes back
// untouched. It wraps `fetch` itself, inside `patientFetch`, so a request sent
// again after a rate-limit wait counts again, as GitHub may count it.

export type Send = (url: string, init: RequestInit) => Promise<Response>;

/** Global `fetch`, looked up at each call so a test's stub is seen. */
export const plainFetch: Send = (url, init) => fetch(url, init);

/**
 * The kind of path a call is for: the repo prefix and query dropped, numbers
 * as `N`, commits as `SHA`, a write's method in front. `GET .../pulls/12/files?page=2`
 * is `pulls/N/files`.
 */
export function callKind(method: string, url: string): string {
	const path = new URL(url).pathname
		.replace(/^\/repos\/[^/]+\/[^/]+/, '')
		.replace(/^\//, '')
		.replace(/^compare\/.*/, 'compare')
		.replace(/^(git\/refs\/heads)\/.+/, '$1/REF')
		.split('/')
		.map((part) => (/^\d+$/.test(part) ? 'N' : /^[0-9a-f]{40}$/.test(part) ? 'SHA' : part))
		.join('/');
	return method === 'GET' ? path : `${method} ${path}`;
}

export interface CallCounter {
	/** `send`, counted. */
	send: Send;
	/** `GitHub calls: 9 (4 repeat reads); 6 pulls/N (4), …; x-ratelimit-used 812 of 5000`. */
	line(): string;
}

/**
 * A counter around `send`. A repeat read (the number in brackets) is a GET of
 * the very URL this run has read already; a `since=` that moved with the clock is
 * another URL. Not all are waste: a fresh read before a merge is one too.
 */
export function countCalls(send: Send = plainFetch): CallCounter {
	const kinds = new Map<string, { calls: number; repeats: number }>();
	const seen = new Set<string>();
	let used = 'not seen';
	return {
		async send(url, init) {
			const method = init.method ?? 'GET';
			const kind = callKind(method, url);
			const n = kinds.get(kind) ?? { calls: 0, repeats: 0 };
			n.calls++;
			if (method === 'GET') {
				if (seen.has(url)) n.repeats++;
				seen.add(url);
			}
			kinds.set(kind, n);
			const res = await send(url, init);
			const now = res.headers.get('x-ratelimit-used');
			if (now !== null) {
				const limit = res.headers.get('x-ratelimit-limit');
				used = limit === null ? now : `${now} of ${limit}`;
			}
			return res;
		},
		line() {
			const rows = [...kinds].sort(
				([a, x], [b, y]) => y.calls - x.calls || (a < b ? -1 : a > b ? 1 : 0)
			);
			const calls = rows.reduce((sum, [, n]) => sum + n.calls, 0);
			const repeats = rows.reduce((sum, [, n]) => sum + n.repeats, 0);
			const list = rows.map(([k, n]) => `${n.calls} ${k}${n.repeats ? ` (${n.repeats})` : ''}`);
			return [
				`GitHub calls: ${calls} (${repeats} repeat reads)`,
				...(list.length ? [list.join(', ')] : []),
				`x-ratelimit-used ${used}`
			].join('; ');
		}
	};
}
