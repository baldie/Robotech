import { describe, expect, it } from 'vitest';
import { BATCH_MINUTES, batchCheck, type CommitStatus } from './batch.mjs';
import {
	MARGIN_MS,
	MAX_ROUNDS,
	SETTLE_MS,
	lastBuildAt,
	planDeploy,
	runDeploy,
	type DeployDeps
} from './catch-up.ts';
import { decideBuild } from './quiet-hours.mjs';
import type { DeploymentSummary } from './vercel.ts';

const T0 = Date.parse('2026-07-15T18:00:00Z'); // 11:00 PDT
const MIN = 60_000;
/** The batch window, in minutes. */
const W = BATCH_MINUTES;
const at = (min: number) => new Date(T0 + min * MIN);
const row = (sha: string, state: string, min: number): DeploymentSummary => ({
	id: `dpl_${sha}_${min}`,
	target: 'production',
	state,
	sha,
	createdAt: T0 + min * MIN
});

describe('lastBuildAt', () => {
	it('is the newest production build Vercel did not skip', () => {
		expect(
			lastBuildAt([row('a', 'READY', 0), row('b', 'CANCELED', 5), row('c', 'BUILDING', 3)])
		).toBe(T0 + 3 * MIN);
		expect(lastBuildAt([row('b', 'CANCELED', 5)])).toBeNull();
	});
});

describe('planDeploy, a catch-up run (push / CI)', () => {
	it('skips when main head already has a production build', () => {
		expect(
			planDeploy({
				event: 'push',
				now: at(1),
				headSha: 'h',
				deployments: [row('h', 'BUILDING', 0)]
			})
		).toEqual({ plan: 'skip:already-deployed' });
	});
	it('waits out the window (plus a margin) when the last build is recent', () => {
		expect(
			planDeploy({
				event: 'push',
				now: at(5),
				headSha: 'h',
				deployments: [row('old', 'READY', 0), row('h', 'CANCELED', 4)]
			})
		).toEqual({ plan: 'wait', ms: (W - 5) * MIN + MARGIN_MS });
	});
	it('deploys once the window has passed', () => {
		expect(
			planDeploy({
				event: 'push',
				now: at(17),
				headSha: 'h',
				deployments: [row('old', 'READY', 0), row('h', 'CANCELED', 4)]
			})
		).toEqual({ plan: 'deploy' });
		expect(
			planDeploy({
				event: 'push',
				now: at(17),
				headSha: 'h',
				deployments: []
			})
		).toEqual({ plan: 'deploy' });
	});
	it('waits for a just-merged head to get its own push build first', () => {
		expect(
			planDeploy({
				event: 'push',
				now: at(17),
				headSha: 'h',
				headMergedAt: T0 + 16.5 * MIN,
				deployments: []
			})
		).toEqual({ plan: 'wait', ms: SETTLE_MS - 0.5 * MIN });
		expect(
			planDeploy({
				event: 'push',
				now: at(17),
				headSha: 'h',
				headMergedAt: T0 + 14 * MIN,
				deployments: []
			})
		).toEqual({ plan: 'deploy' });
	});
	it('leaves quiet hours to the morning deploy', () => {
		expect(
			planDeploy({
				event: 'push',
				now: new Date('2026-07-15T23:00:00-07:00'),
				headSha: 'h',
				deployments: []
			})
		).toEqual({ plan: 'skip:quiet-hours' });
	});
	it('BATCH_MINUTES=0 turns it off', () => {
		expect(
			planDeploy({
				event: 'push',
				now: at(17),
				headSha: 'h',
				deployments: [],
				minutes: 0
			})
		).toEqual({
			plan: 'skip:batching-off'
		});
	});
});

function fakeDeps(rows: DeploymentSummary[], over: Partial<DeployDeps> = {}) {
	let clock = T0 + 5 * MIN;
	const created: unknown[] = [];
	const sleeps: number[] = [];
	const heads = ['h'];
	const deps: DeployDeps = {
		event: 'push',
		now: () => new Date(clock),
		sleep: async (ms) => {
			sleeps.push(ms);
			clock += ms;
		},
		log: () => {},
		projectId: 'prj_1',
		repoId: 42,
		mainHead: () => ({ sha: heads[Math.min(sleeps.length, heads.length - 1)]!, mergedAt: null }),
		vercel: {
			listProductionDeployments: async () => rows,
			getProject: async () => ({
				productionDeploymentId: null,
				lastAliasRequest: null,
				name: 'robotech'
			}),
			createProductionDeployment: async (project, source) => {
				created.push({ project, source });
				return { id: 'dpl_new', url: 'https://robotech-new.vercel.app' };
			}
		},
		...over
	};
	return { deps, created, sleeps, heads };
}

describe('runDeploy, a catch-up run', () => {
	it('waits until the window has passed, then builds main head once', async () => {
		const f = fakeDeps([row('old', 'READY', 0), row('h', 'CANCELED', 4)]);
		const r = await runDeploy(f.deps);
		expect(f.sleeps).toEqual([(W - 5) * MIN + MARGIN_MS]);
		expect(r.plan).toBe('deploy');
		expect(f.created).toEqual([
			{ project: { id: 'prj_1', name: 'robotech' }, source: { repoId: 42, ref: 'main', sha: 'h' } }
		]);
	});
	it('builds the head as it is after the wait, not as it was', async () => {
		const f = fakeDeps([row('old', 'READY', 0)]);
		f.heads.push('h2');
		const r = await runDeploy(f.deps);
		expect(r.sha).toBe('h2');
		expect(f.created).toHaveLength(1);
	});
	it('does nothing when the head is already built', async () => {
		const f = fakeDeps([row('h', 'READY', 4)]);
		expect((await runDeploy(f.deps)).plan).toBe('skip:already-deployed');
		expect(f.created).toEqual([]);
		expect(f.sleeps).toEqual([]);
	});
	it(`gives up after ${MAX_ROUNDS} waits; the next push or CI run checks again`, async () => {
		// A build that keeps looking fresh: its createdAt follows the clock.
		const f = fakeDeps([]);
		f.deps.vercel.listProductionDeployments = async () => [
			{ ...row('x', 'READY', 0), createdAt: f.deps.now().getTime() }
		];
		expect((await runDeploy(f.deps)).plan).toBe('skip:still-in-window');
		expect(f.sleeps).toHaveLength(MAX_ROUNDS);
		expect(f.created).toEqual([]);
	});
	it('with batching off it reads nothing and builds nothing', async () => {
		const f = fakeDeps([], {
			minutes: 0,
			mainHead: () => {
				throw new Error('must not read');
			}
		});
		expect((await runDeploy(f.deps)).plan).toBe('skip:batching-off');
	});
});

// ---------------------------------------------------------------------------
// A simulated burst: the real Ignored Build Step decision (decideBuild, with
// batchCheck reading fake GitHub statuses) and the real catch-up plan, on one
// virtual clock. Each merge starts a Vercel build attempt whose step runs 4 s
// later; each merge's CI finishes 8 min later and starts a catch-up run, and a
// newer run cancels a waiting older one (the workflow's cancel-in-progress).

interface Attempt {
	sha: string;
	createdAt: number;
	decidedAt: number;
	built: boolean | null;
}

function simulate(opts: { mergesAt: number[]; earlierBuildAt?: number; ciMinutes?: number }) {
	const ci = (opts.ciMinutes ?? 8) * MIN;
	const chain = ['base', ...opts.mergesAt.map((_, i) => `m${i + 1}`)];
	const mergedAt = new Map<string, number>([['base', T0 - 120 * MIN]]);
	opts.mergesAt.forEach((m, i) => mergedAt.set(`m${i + 1}`, T0 + m * MIN));
	const attempts: Attempt[] = [];
	if (opts.earlierBuildAt !== undefined) {
		const t = T0 + opts.earlierBuildAt * MIN;
		attempts.push({ sha: 'base', createdAt: t, decidedAt: t, built: true });
	}
	let now = 0;

	const headAt = (t: number) =>
		[...chain].reverse().find((s) => (mergedAt.get(s) ?? Infinity) <= t)!;
	const statusesOf = (sha: string): CommitStatus[] =>
		attempts
			.filter((a) => a.sha === sha && a.createdAt <= now)
			.flatMap((a) => {
				const out: CommitStatus[] = [
					{
						state: 'pending',
						description: 'Vercel is deploying your app',
						created_at: new Date(a.createdAt).toISOString()
					}
				];
				if (a.built === false && a.decidedAt <= now) {
					out.push({
						state: 'success',
						description: 'Canceled by Ignored Build Step',
						created_at: new Date(a.decidedAt + 1000).toISOString()
					});
				}
				if (a.built === true && a.createdAt + MIN <= now) {
					out.push({
						state: 'success',
						description: 'Deployment has completed',
						created_at: new Date(a.createdAt + MIN).toISOString()
					});
				}
				return out;
			});
	const gh = {
		async commit(sha: string) {
			const i = chain.indexOf(sha);
			return { parents: i > 0 ? [chain[i - 1]!] : [] };
		},
		async statuses(sha: string) {
			return statusesOf(sha);
		}
	};
	const vercelRows = (): DeploymentSummary[] =>
		attempts
			.filter((a) => a.createdAt <= now)
			.map((a, i) => ({
				id: `dpl_${i}`,
				target: 'production',
				state: a.built === false ? 'CANCELED' : a.built === null ? 'QUEUED' : 'READY',
				sha: a.sha,
				createdAt: a.createdAt
			}));

	type Ev =
		| { t: number; kind: 'attempt'; sha: string }
		| { t: number; kind: 'step'; attempt: Attempt }
		| { t: number; kind: 'catchup'; run: number };
	const queue: Ev[] = [];
	opts.mergesAt.forEach((m, i) => {
		queue.push({ t: T0 + m * MIN, kind: 'attempt', sha: `m${i + 1}` });
		queue.push({ t: T0 + m * MIN + ci, kind: 'catchup', run: i + 1 });
	});
	let latestRun = 0;

	return (async () => {
		while (queue.length) {
			queue.sort((a, b) => a.t - b.t);
			const ev = queue.shift()!;
			now = ev.t;
			if (ev.kind === 'attempt') {
				const a: Attempt = { sha: ev.sha, createdAt: now, decidedAt: now + 4000, built: null };
				attempts.push(a);
				queue.push({ t: a.decidedAt, kind: 'step', attempt: a });
			} else if (ev.kind === 'step') {
				const r = await decideBuild({
					ref: 'main',
					sha: ev.attempt.sha,
					repo: 'o/r',
					now: new Date(now),
					batch: (input) => batchCheck({ ...input, gh })
				});
				ev.attempt.built = r.build;
			} else {
				latestRun = Math.max(latestRun, ev.run);
				if (ev.run !== latestRun) continue; // canceled by a newer run
				const p = planDeploy({
					event: 'push',
					now: new Date(now),
					headSha: headAt(now),
					headMergedAt: mergedAt.get(headAt(now)) ?? null,
					deployments: vercelRows()
				});
				if (p.plan === 'wait') queue.push({ t: now + p.ms, kind: 'catchup', run: ev.run });
				if (p.plan === 'deploy') queue.push({ t: now, kind: 'attempt', sha: headAt(now) });
			}
		}
		return {
			builds: attempts.filter((a) => a.built && a.sha !== 'base'),
			head: chain[chain.length - 1]!
		};
	})();
}

describe('a simulated burst of 8 merges inside one window', () => {
	const span = W - 2; // the burst's length in minutes, inside one window
	const burst = Array.from({ length: 8 }, (_, i) => (i * span) / 7); // 0 … span min

	it('inside a batch window: exactly one production build, of the last merge', async () => {
		const { builds, head } = await simulate({ mergesAt: burst, earlierBuildAt: -1 });
		expect(builds.map((b) => b.sha)).toEqual([head]);
	});

	it('after a quiet spell: the first merge builds at once, then the last merge once, and nothing between', async () => {
		const { builds, head } = await simulate({ mergesAt: burst });
		expect(builds.map((b) => b.sha)).toEqual(['m1', head]);
		expect(builds[1]!.createdAt - builds[0]!.createdAt).toBeGreaterThanOrEqual(W * MIN);
	});

	it('the head deploys within the window (plus margin) of its merge, whenever CI finishes inside it', async () => {
		for (const ciMinutes of [2, W / 2, W - 1]) {
			const { builds } = await simulate({ mergesAt: burst, earlierBuildAt: -1, ciMinutes });
			const last = builds[builds.length - 1]!;
			expect(last.sha).toBe('m8');
			expect(last.createdAt - (T0 + span * MIN)).toBeLessThanOrEqual(W * MIN + MARGIN_MS);
		}
	});

	it('a steady merge every quarter window for an hour: at most one build per window, ending on the head', async () => {
		const steady = Array.from({ length: (4 * 60) / W }, (_, i) => (i * W) / 4);
		const { builds, head } = await simulate({ mergesAt: steady });
		expect(builds[builds.length - 1]!.sha).toBe(head);
		for (let i = 1; i < builds.length; i++) {
			expect(builds[i]!.createdAt - builds[i - 1]!.createdAt).toBeGreaterThanOrEqual(W * MIN);
		}
		expect(builds.length).toBeLessThan(steady.length / 2);
	});

	it('a lone merge builds at once and the catch-up adds nothing', async () => {
		const { builds } = await simulate({ mergesAt: [0] });
		expect(builds.map((b) => b.sha)).toEqual(['m1']);
	});
});
