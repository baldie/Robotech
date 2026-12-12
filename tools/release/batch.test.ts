import { describe, expect, it } from 'vitest';
import {
	BATCH_MINUTES,
	MAX_ANCESTORS,
	batchCheck,
	batchDecision,
	githubReader,
	lastAncestorBuildStart,
	lastBuildStart,
	type CommitStatus
} from './batch.mjs';
import { decideBuild } from './quiet-hours.mjs';

const T0 = Date.parse('2026-07-15T18:00:00Z'); // 11:00 PDT
const at = (min: number) => new Date(T0 + min * 60_000);
const iso = (min: number) => at(min).toISOString();
const st = (min: number, state: string, description: string): CommitStatus => ({
	state,
	description,
	created_at: iso(min),
	context: 'Vercel'
});
const pending = (min: number) => st(min, 'pending', 'Vercel is deploying your app');
const done = (min: number) => st(min, 'success', 'Deployment has completed');
const ignored = (min: number) => st(min, 'success', 'Canceled by Ignored Build Step');

describe('BATCH_MINUTES', () => {
	it('starts at 15, as the issue asks', () => {
		expect(BATCH_MINUTES).toBe(15);
	});
});

describe('lastBuildStart', () => {
	it('a completed build started at its pending', () => {
		expect(lastBuildStart([done(1), pending(0)])).toBe(T0);
	});
	it('a build the Ignored Build Step skipped is not a build', () => {
		expect(lastBuildStart([pending(0), ignored(0.1)])).toBeNull();
	});
	it('a rate-limited attempt is not a build', () => {
		expect(
			lastBuildStart([st(0, 'failure', 'Deployment rate limited — retry in 24 hours.')])
		).toBeNull();
		expect(
			lastBuildStart([
				pending(0),
				st(0.1, 'failure', 'Deployment rate limited — retry in 24 hours.')
			])
		).toBeNull();
	});
	it('a failed or dashboard-canceled build still started', () => {
		expect(
			lastBuildStart([pending(0), st(1, 'failure', 'Canceled from the Vercel Dashboard')])
		).toBe(T0);
		expect(lastBuildStart([pending(0), st(1, 'error', 'Build failed')])).toBe(T0);
	});
	it('an open pending is in flight and counts', () => {
		expect(lastBuildStart([pending(3)])).toBe(at(3).getTime());
	});
	it('a skip then a catch-up build of the same commit: the catch-up start', () => {
		expect(lastBuildStart([pending(0), ignored(0.1), pending(20), done(21)])).toBe(
			at(20).getTime()
		);
	});
	it('ignores other contexts', () => {
		expect(lastBuildStart([{ ...pending(0), context: 'ci/other' }])).toBeNull();
	});
});

describe('batchDecision', () => {
	it('skips inside the window and builds at its edge or later', () => {
		for (const ago of [0, 1, 5, 14.9]) {
			expect(batchDecision({ now: at(ago), lastStart: T0 }).build).toBe(false);
		}
		for (const ago of [15, 15.1, 60, 600]) {
			expect(batchDecision({ now: at(ago), lastStart: T0 }).build).toBe(true);
		}
	});
	it('builds when no earlier build is known', () => {
		expect(batchDecision({ now: at(0), lastStart: null }).build).toBe(true);
	});
	it('BATCH_MINUTES=0 is the kill switch: every merge builds', () => {
		expect(batchDecision({ now: at(0.1), lastStart: T0, minutes: 0 })).toEqual({
			build: true,
			reason: 'build: batching off (BATCH_MINUTES=0)'
		});
	});
	it('says why it skipped', () => {
		expect(batchDecision({ now: at(4), lastStart: T0 }).reason).toMatch(
			/started 4\.0 min ago \(batch window 15 min\).*catch-up/
		);
	});
});

/** A first-parent chain c0 <- c1 <- … with statuses per sha. */
function fakeGh(chain: string[], statuses: Record<string, CommitStatus[]>) {
	const calls: string[] = [];
	return {
		calls,
		gh: {
			async commit(sha: string) {
				calls.push(`commit ${sha}`);
				const i = chain.indexOf(sha);
				if (i < 0) throw new Error(`no ${sha}`);
				return { parents: i > 0 ? [chain[i - 1]!] : [] };
			},
			async statuses(sha: string) {
				calls.push(`statuses ${sha}`);
				return statuses[sha] ?? [];
			}
		}
	};
}

describe('lastAncestorBuildStart', () => {
	it('walks parents past skipped commits to the newest real build', async () => {
		const f = fakeGh(['a', 'b', 'c', 'd'], {
			a: [pending(-30), done(-29)],
			b: [pending(0), done(1)],
			c: [pending(3), ignored(3.1)],
			d: [pending(6)] // this very attempt: never read
		});
		expect(await lastAncestorBuildStart('d', f.gh)).toBe(T0);
		expect(f.calls).not.toContain('statuses d');
		expect(f.calls).not.toContain('statuses a');
	});
	it(`gives up after ${MAX_ANCESTORS} ancestors`, async () => {
		const chain = Array.from({ length: 30 }, (_, i) => `c${i}`);
		const f = fakeGh(chain, { c0: [pending(0)] });
		expect(await lastAncestorBuildStart('c29', f.gh)).toBeNull();
		expect(f.calls.filter((c) => c.startsWith('statuses'))).toHaveLength(MAX_ANCESTORS);
	});
});

describe('batchCheck (the Ignored Build Step part)', () => {
	it('skips when the parent started a build minutes ago', async () => {
		const f = fakeGh(['a', 'b'], { a: [pending(0), done(1)] });
		const r = await batchCheck({ sha: 'b', repo: 'o/r', now: at(5), gh: f.gh });
		expect(r.build).toBe(false);
	});
	it('builds once the window has passed', async () => {
		const f = fakeGh(['a', 'b'], { a: [pending(0), done(1)] });
		expect((await batchCheck({ sha: 'b', repo: 'o/r', now: at(16), gh: f.gh })).build).toBe(true);
	});
	it('builds when GitHub cannot be read: never fail closed', async () => {
		const gh = {
			commit: async () => {
				throw new Error('GET /commits/b: 403');
			},
			statuses: async () => []
		};
		const r = await batchCheck({ sha: 'b', repo: 'o/r', now: at(1), gh });
		expect(r.build).toBe(true);
		expect(r.reason).toMatch(/could not read earlier builds \(GET \/commits\/b: 403\)/);
	});
	it('builds without a sha or repo to look at', async () => {
		expect((await batchCheck({ sha: undefined, repo: 'o/r', now: at(1) })).build).toBe(true);
		expect((await batchCheck({ sha: 'b', repo: undefined, now: at(1) })).build).toBe(true);
	});
	it('makes no request at all with batching off', async () => {
		const f = fakeGh(['a', 'b'], { a: [pending(0)] });
		expect(
			(await batchCheck({ sha: 'b', repo: 'o/r', now: at(1), minutes: 0, gh: f.gh })).build
		).toBe(true);
		expect(f.calls).toEqual([]);
	});
});

describe('githubReader', () => {
	it('reads the public REST API without a token and maps parents', async () => {
		const seen: { url: string; headers: Headers }[] = [];
		const fetch = (async (url: string, init?: RequestInit) => {
			seen.push({ url, headers: new Headers(init?.headers) });
			const body = url.endsWith('/statuses?per_page=100')
				? [pending(0)]
				: { parents: [{ sha: 'p1' }, { sha: 'p2' }] };
			return new Response(JSON.stringify(body), { status: 200 });
		}) as unknown as typeof globalThis.fetch;
		const r = githubReader('baldie/Robotech', fetch);
		expect(await r.commit('abc')).toEqual({ parents: ['p1', 'p2'] });
		expect(await r.statuses('abc')).toHaveLength(1);
		expect(seen.map((s) => s.url)).toEqual([
			'https://api.github.com/repos/baldie/Robotech/commits/abc',
			'https://api.github.com/repos/baldie/Robotech/commits/abc/statuses?per_page=100'
		]);
		expect(seen[0]!.headers.get('Authorization')).toBeNull();
	});
	it('throws on a non-2xx, which batchCheck turns into a build', async () => {
		const fetch = (async () =>
			new Response('{}', { status: 403 })) as unknown as typeof globalThis.fetch;
		await expect(githubReader('o/r', fetch).commit('abc')).rejects.toThrow('403');
	});
});

describe('decideBuild (the whole Ignored Build Step)', () => {
	const never = async () => {
		throw new Error('batching must not run');
	};
	it('quiet hours and non-main refs skip before any network', async () => {
		const night = new Date('2026-07-15T23:30:00-07:00');
		expect(
			(await decideBuild({ ref: 'main', sha: 'b', repo: 'o/r', now: night, batch: never })).build
		).toBe(false);
		expect(
			(await decideBuild({ ref: 'feature', sha: 'b', repo: 'o/r', now: at(0), batch: never })).build
		).toBe(false);
	});
	it('in the day, main goes to the batching check', async () => {
		const r = await decideBuild({
			ref: 'main',
			sha: 'b',
			repo: 'o/r',
			now: at(0),
			batch: async () => ({ build: false, reason: 'skip: batched' })
		});
		expect(r).toEqual({ build: false, reason: 'skip: batched' });
	});
});
