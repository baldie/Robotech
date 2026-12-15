import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { BATCH_MINUTES } from './batch.mjs';
import { MARGIN_MS, MAX_ROUNDS, lastBuildAt, planDeploy, runDeploy, type DeployDeps } from './catch-up.ts';
import { isQuietHour, pacificHour } from './quiet-hours.mjs';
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
	it('builds a just-merged head at once: no push build exists to race (#1534)', () => {
		expect(
			planDeploy({
				event: 'push',
				now: at(17),
				headSha: 'h',
				headMergedAt: T0 + 16.9 * MIN,
				deployments: [row('old', 'READY', 0)]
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
	it('BATCH_MINUTES=0 builds every head at once: the catch-up is the only way in (#1534)', () => {
		expect(
			planDeploy({
				event: 'push',
				now: at(1),
				headSha: 'h',
				deployments: [row('old', 'READY', 0)],
				minutes: 0
			})
		).toEqual({ plan: 'deploy' });
		expect(
			planDeploy({
				event: 'push',
				now: at(1),
				headSha: 'h',
				deployments: [row('h', 'READY', 0)],
				minutes: 0
			})
		).toEqual({ plan: 'skip:already-deployed' });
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
	it('with batching off it builds the head without waiting (#1534)', async () => {
		const f = fakeDeps([row('old', 'READY', 4)], { minutes: 0 });
		expect((await runDeploy(f.deps)).plan).toBe('deploy');
		expect(f.sleeps).toEqual([]);
		expect(f.created).toHaveLength(1);
	});
});


// ---------------------------------------------------------------------------
// A simulated burst (#1534): main has no Git deploys, so the only production
// builds are the ones the catch-up asks for. Each merge starts a catch-up run
// at once (push) and another when its CI finishes; a newer run cancels an
// older one (the workflow's cancel-in-progress). One virtual clock.

interface Build {
	sha: string;
	createdAt: number;
}

function simulate(opts: {
	mergesAt: number[];
	earlierBuildAt?: number;
	ciMinutes?: number;
	minutes?: number;
}) {
	const ci = (opts.ciMinutes ?? 8) * MIN;
	const chain = ['base', ...opts.mergesAt.map((_, i) => `m${i + 1}`)];
	const mergedAt = new Map<string, number>([['base', T0 - 120 * MIN]]);
	opts.mergesAt.forEach((m, i) => mergedAt.set(`m${i + 1}`, T0 + m * MIN));
	const builds: Build[] = [];
	if (opts.earlierBuildAt !== undefined) {
		builds.push({ sha: 'base', createdAt: T0 + opts.earlierBuildAt * MIN });
	}
	const headAt = (t: number) =>
		[...chain].reverse().find((s) => (mergedAt.get(s) ?? Infinity) <= t)!;
	const rows = (now: number): DeploymentSummary[] =>
		builds
			.filter((b) => b.createdAt <= now)
			.map((b, i) => ({
				id: `dpl_${i}`,
				target: 'production',
				state: 'READY',
				sha: b.sha,
				createdAt: b.createdAt
			}));

	// Every trigger, in time order, gets the next run number.
	const triggers = opts.mergesAt
		.flatMap((m) => [T0 + m * MIN, T0 + m * MIN + ci])
		.sort((a, b) => a - b)
		.map((t, i) => ({ t, run: i + 1 }));
	const queue = [...triggers];
	const startedBy = (t: number) => triggers.filter((x) => x.t <= t).length;

	while (queue.length) {
		queue.sort((a, b) => a.t - b.t || a.run - b.run);
		const ev = queue.shift()!;
		if (startedBy(ev.t) !== ev.run) continue; // a newer run cancelled this one
		const p = planDeploy({
			event: 'push',
			now: new Date(ev.t),
			headSha: headAt(ev.t),
			headMergedAt: mergedAt.get(headAt(ev.t)) ?? null,
			deployments: rows(ev.t),
			minutes: opts.minutes
		});
		if (p.plan === 'wait') queue.push({ t: ev.t + p.ms, run: ev.run });
		if (p.plan === 'deploy') builds.push({ sha: headAt(ev.t), createdAt: ev.t });
	}
	return {
		builds: builds.filter((b) => b.sha !== 'base'),
		head: chain[chain.length - 1]!
	};
}

describe('a simulated burst of 8 merges inside one window (API deploys only)', () => {
	const span = W - 2; // the burst's length in minutes, inside one window
	const burst = Array.from({ length: 8 }, (_, i) => (i * span) / 7); // 0 … span min

	it('inside a batch window: exactly one production build, of the last merge', () => {
		const { builds, head } = simulate({ mergesAt: burst, earlierBuildAt: -1 });
		expect(builds.map((b) => b.sha)).toEqual([head]);
	});

	it('after a quiet spell: the first merge builds at once, then the last merge once', () => {
		const { builds, head } = simulate({ mergesAt: burst });
		expect(builds.map((b) => b.sha)).toEqual(['m1', head]);
		expect(builds[0]!.createdAt).toBe(T0);
		expect(builds[1]!.createdAt - builds[0]!.createdAt).toBeGreaterThanOrEqual(W * MIN);
	});

	it('the head deploys within the window (plus margin) of its merge, whenever CI finishes', () => {
		for (const ciMinutes of [2, W / 2, W - 1, 3 * W]) {
			const { builds } = simulate({ mergesAt: burst, earlierBuildAt: -1, ciMinutes });
			const last = builds[builds.length - 1]!;
			expect(last.sha).toBe('m8');
			expect(last.createdAt - (T0 + span * MIN)).toBeLessThanOrEqual(W * MIN + MARGIN_MS);
		}
	});

	it('a steady merge every quarter window for an hour: at most one build per window, ending on the head', () => {
		const steady = Array.from({ length: (4 * 60) / W }, (_, i) => (i * W) / 4);
		const { builds, head } = simulate({ mergesAt: steady });
		expect(builds[builds.length - 1]!.sha).toBe(head);
		for (let i = 1; i < builds.length; i++) {
			expect(builds[i]!.createdAt - builds[i - 1]!.createdAt).toBeGreaterThanOrEqual(W * MIN);
		}
		expect(builds.length).toBeLessThan(steady.length / 2);
	});

	it('a lone merge builds at once, on its push, and CI adds nothing', () => {
		const { builds } = simulate({ mergesAt: [0] });
		expect(builds).toEqual([{ sha: 'm1', createdAt: T0 }]);
	});

	it('BATCH_MINUTES=0: every merge builds itself, on its push', () => {
		const { builds } = simulate({ mergesAt: [0, 1, 2], minutes: 0 });
		expect(builds.map((b) => b.sha)).toEqual(['m1', 'm2', 'm3']);
	});
});

// ---------------------------------------------------------------------------
// Quiet hours (#944, #1534): with Git deploys of main off, the catch-up is the
// only thing that asks Vercel for a build, so it alone keeps the rule. Every
// trigger, every 15 minutes of a PDT and a PST day, any batching.

describe('nothing asks Vercel for a build from 22:00 to 06:00 Pacific', () => {
	const events = ['push', 'workflow_run', 'schedule', 'workflow_dispatch'];
	const instants = ['2026-07-15', '2026-01-15'].flatMap((day) =>
		Array.from({ length: 96 }, (_, q) => new Date(Date.parse(`${day}T00:00:00Z`) + q * 15 * MIN))
	);
	it('no trigger plans a deploy (or a wait) in a quiet hour', () => {
		for (const now of instants) {
			if (!isQuietHour(pacificHour(now))) continue;
			for (const event of events) {
				for (const minutes of [undefined, 0]) {
					const p = planDeploy({ event, now, headSha: 'h', deployments: [], minutes });
					expect(p.plan, `${event} ${now.toISOString()}`).toMatch(/^skip:/);
				}
			}
		}
	});
	it('runDeploy makes no call at all then, a dispatch included', async () => {
		const night = new Date('2026-07-15T23:00:00-07:00');
		for (const event of events) {
			const f = fakeDeps([], {
				event,
				now: () => night,
				mainHead: () => {
					throw new Error('must not read');
				}
			});
			expect((await runDeploy(f.deps)).plan).toMatch(/^skip:/);
			expect(f.created).toEqual([]);
		}
	});
	it('in the day every trigger may build main head (the cron only at 06:xx)', () => {
		for (const now of instants) {
			const hour = pacificHour(now);
			if (isQuietHour(hour)) continue;
			for (const event of ['push', 'workflow_run', 'workflow_dispatch']) {
				expect(planDeploy({ event, now, headSha: 'h', deployments: [] }).plan).toBe('deploy');
			}
			expect(planDeploy({ event: 'schedule', now, headSha: 'h', deployments: [] }).plan).toBe(
				hour === 6 ? 'deploy' : 'skip:not-six-pacific'
			);
		}
	});
});

describe('vercel.json (#1534)', () => {
	const config = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
		git?: { deploymentEnabled?: Record<string, boolean> };
	};
	it('no branch deploys on push: main reaches production only through the API', () => {
		expect(config.git?.deploymentEnabled).toEqual({ '**': false, main: false });
	});
});
