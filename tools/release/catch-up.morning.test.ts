import { describe, expect, it } from 'vitest';
import { hasProductionBuild, planDeploy, runDeploy, type DeployDeps } from './catch-up.ts';
import type { DeploymentSummary } from './vercel.ts';

const SIX_PDT = new Date('2026-07-15T13:05:00Z');
const SIX_PST = new Date('2026-01-15T14:05:00Z');
const SEVEN_PDT = new Date('2026-07-15T14:05:00Z');
const FIVE_PST = new Date('2026-01-15T13:05:00Z');

const row = (
	sha: string,
	state: string,
	target: string | null = 'production'
): DeploymentSummary => ({
	id: `dpl_${sha}_${state}`,
	target,
	state,
	sha,
	createdAt: null
});

describe('hasProductionBuild', () => {
	it('counts a real production build of the sha, in any state Vercel built', () => {
		expect(hasProductionBuild([row('abc', 'READY')], 'abc')).toBe(true);
		expect(hasProductionBuild([row('abc', 'BUILDING')], 'abc')).toBe(true);
		expect(hasProductionBuild([row('abc', 'ERROR')], 'abc')).toBe(true);
	});
	it('ignores skipped (CANCELED) builds, other shas and previews', () => {
		expect(hasProductionBuild([row('abc', 'CANCELED')], 'abc')).toBe(false);
		expect(hasProductionBuild([row('old', 'READY')], 'abc')).toBe(false);
		expect(hasProductionBuild([row('abc', 'READY', null)], 'abc')).toBe(false);
	});
});

describe('planDeploy, a morning run (cron / dispatch)', () => {
	const base = { headSha: 'abc', deployments: [] as DeploymentSummary[] };
	it('the cron proceeds only at 06:xx Pacific, PST or PDT', () => {
		expect(planDeploy({ ...base, event: 'schedule', now: SIX_PDT }).plan).toBe('deploy');
		expect(planDeploy({ ...base, event: 'schedule', now: SIX_PST }).plan).toBe('deploy');
		expect(planDeploy({ ...base, event: 'schedule', now: SEVEN_PDT }).plan).toBe(
			'skip:not-six-pacific'
		);
		expect(planDeploy({ ...base, event: 'schedule', now: FIVE_PST }).plan).toBe(
			'skip:not-six-pacific'
		);
	});
	it('a dispatch proceeds at any hour', () => {
		expect(planDeploy({ ...base, event: 'workflow_dispatch', now: SEVEN_PDT }).plan).toBe('deploy');
	});
	it('skips when main head already has a production build', () => {
		expect(
			planDeploy({ ...base, event: 'schedule', now: SIX_PDT, deployments: [row('abc', 'READY')] })
				.plan
		).toBe('skip:already-deployed');
	});
	it('builds at once: no batch wait, and still runs with batching off', () => {
		const recent = { ...row('old', 'READY'), createdAt: SIX_PDT.getTime() - 60_000 };
		// headMergedAt is now: the morning run never waits for a merge to settle.
		const plan = (event: string, minutes?: number) =>
			planDeploy({
				...base,
				event,
				now: SIX_PDT,
				headMergedAt: SIX_PDT.getTime(),
				deployments: [recent],
				minutes
			});
		expect(plan('schedule')).toEqual({ plan: 'deploy' });
		expect(plan('workflow_dispatch')).toEqual({ plan: 'deploy' });
		expect(plan('schedule', 0)).toEqual({ plan: 'deploy' });
	});
	it('a dispatch in quiet hours asks nothing: a skipped build would still count (#1534)', () => {
		const night = new Date('2026-07-15T23:00:00-07:00');
		expect(planDeploy({ ...base, event: 'workflow_dispatch', now: night }).plan).toBe(
			'skip:quiet-hours'
		);
	});
});

function fakeDeps(
	over: Partial<Omit<DeployDeps, 'now'>> & { now?: Date; rows?: DeploymentSummary[] } = {}
) {
	const calls: string[] = [];
	const created: unknown[] = [];
	const { now = SIX_PST, rows, ...rest } = over;
	const sleeps: number[] = [];
	const deps: DeployDeps = {
		event: 'schedule',
		now: () => now,
		sleep: async (ms) => {
			sleeps.push(ms);
		},
		log: () => {},
		projectId: 'prj_1',
		repoId: 42,
		mainHead: () => {
			calls.push('mainHead');
			return { sha: 'abc', mergedAt: null };
		},
		vercel: {
			async listProductionDeployments(id) {
				calls.push(`list ${id}`);
				return rows ?? [];
			},
			async getProject(id) {
				calls.push(`project ${id}`);
				return { productionDeploymentId: null, lastAliasRequest: null, name: 'robotech' };
			},
			async createProductionDeployment(project, source) {
				created.push({ project, source });
				return { id: 'dpl_new', url: 'https://robotech-new.vercel.app' };
			}
		},
		...rest
	};
	return { deps, calls, created, sleeps };
}

describe('runDeploy, a morning run', () => {
	it('creates one production build of main head at 06:xx', async () => {
		const f = fakeDeps();
		const r = await runDeploy(f.deps);
		expect(r).toEqual({
			plan: 'deploy',
			sha: 'abc',
			deployment: { id: 'dpl_new', url: 'https://robotech-new.vercel.app' }
		});
		expect(f.created).toEqual([
			{
				project: { id: 'prj_1', name: 'robotech' },
				source: { repoId: 42, ref: 'main', sha: 'abc' }
			}
		]);
	});
	it('the off-hour cron run makes no call at all', async () => {
		const f = fakeDeps({ now: SEVEN_PDT });
		expect((await runDeploy(f.deps)).plan).toBe('skip:not-six-pacific');
		expect(f.calls).toEqual([]);
		expect(f.created).toEqual([]);
	});
	it('creates nothing when main head is already built', async () => {
		const f = fakeDeps({ rows: [row('abc', 'READY')] });
		expect((await runDeploy(f.deps)).plan).toBe('skip:already-deployed');
		expect(f.created).toEqual([]);
	});
	it('rebuilds a head whose only deployment was skipped overnight', async () => {
		const f = fakeDeps({ rows: [row('abc', 'CANCELED')] });
		expect((await runDeploy(f.deps)).plan).toBe('deploy');
		expect(f.created).toHaveLength(1);
	});
	it('never sleeps', async () => {
		const f = fakeDeps({
			rows: [{ ...row('old', 'READY'), createdAt: SIX_PST.getTime() - 60_000 }]
		});
		expect((await runDeploy(f.deps)).plan).toBe('deploy');
		expect(f.sleeps).toEqual([]);
	});
});
