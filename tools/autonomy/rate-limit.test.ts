import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_WAIT_MS, patientFetch, rateLimitWait } from './rate-limit.ts';

const NOW = Date.parse('2026-12-24T02:43:13Z');
const refused = (resetInS: number): Response =>
	new Response('{"message":"API rate limit exceeded for installation"}', {
		status: 403,
		headers: {
			'x-ratelimit-remaining': '0',
			'x-ratelimit-reset': String(NOW / 1000 + resetInS)
		}
	});

/** A patientFetch over canned answers, on a clock that only its waits move. */
function world(answers: Response[]) {
	let t = NOW;
	const waits: number[] = [];
	const sent: (string | undefined)[] = [];
	const gaveUp: string[] = [];
	const get = patientFetch(
		async (_url, init) => {
			sent.push(init.method);
			return answers.shift()!;
		},
		async (ms) => {
			waits.push(ms);
			t += ms;
		},
		() => t,
		(until) => gaveUp.push(until)
	);
	return { get, waits, sent, gaveUp };
}

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe('rateLimitWait (#2856)', () => {
	it('reads the reset of the counter that refused, or Retry-After', () => {
		expect(rateLimitWait(refused(63), NOW)).toBe(64_000);
		const secondary = new Response('', { status: 429, headers: { 'retry-after': '7' } });
		expect(rateLimitWait(secondary, NOW)).toBe(7000);
	});

	it('leaves other refusals and good answers alone', () => {
		expect(rateLimitWait(new Response('Resource not accessible', { status: 403 }), NOW)).toBeNull();
		expect(rateLimitWait(new Response('[]'), NOW)).toBeNull();
	});
});

describe('patientFetch (#2856)', () => {
	it('waits for a near reset, then sends the same request again', async () => {
		const { get, waits, sent } = world([refused(63), new Response('[1]')]);
		const res = await get('https://api.github.com/x', { method: 'PUT' });
		expect(await res.json()).toEqual([1]);
		expect(waits).toEqual([64_000]);
		expect(sent).toEqual(['PUT', 'PUT']);
	});

	it('returns the refusal at once when the reset is too far off', async () => {
		const { get, waits } = world([refused(MAX_WAIT_MS / 1000 + 1)]);
		expect((await get('https://api.github.com/x', {})).status).toBe(403);
		expect(waits).toEqual([]);
	});

	it('never waits longer than the limit in total, over all its calls', async () => {
		const again = (): Response =>
			new Response('', { status: 429, headers: { 'retry-after': '100' } });
		const { get, waits } = world([again(), new Response('[]'), again()]);
		expect((await get('https://api.github.com/a', {})).status).toBe(200);
		expect((await get('https://api.github.com/b', {})).status).toBe(429);
		expect(waits).toEqual([100_000]);
	});

	it('shares one wait between calls refused together', async () => {
		const { get, waits } = world([
			refused(100),
			refused(100),
			new Response('[]'),
			new Response('[]')
		]);
		const both = await Promise.all([
			get('https://api.github.com/a', {}),
			get('https://api.github.com/b', {})
		]);
		expect(both.map((r) => r.status)).toEqual([200, 200]);
		expect(waits).toEqual([101_000]);
	});

	it('reports the reset it gave up on, so a sweep that did nothing can fail (#2863)', async () => {
		const { get, gaveUp } = world([refused(600)]);
		await get('https://api.github.com/x', {});
		expect(gaveUp).toEqual(['2026-12-24T02:53:14.000Z']);
	});

	it('reports nothing when the wait got an answer, or for another refusal (#2863)', async () => {
		const { get, gaveUp } = world([
			refused(63),
			new Response('[]'),
			new Response('Resource not accessible', { status: 403 })
		]);
		await get('https://api.github.com/x', {});
		await get('https://api.github.com/y', {});
		expect(gaveUp).toEqual([]);
	});
});
