// The whole gate, from Vercel's status to the promotion, against a fake main:
// commits are letters in merge order, so "a" is an ancestor of "b".
import { describe, expect, it } from 'vitest';
import type { Outcome } from './blocked-issue.ts';
import { planFromStatus } from './plan.ts';
import { releaseBuild, type ReleaseDeps } from './release.ts';
import type { Deployment, DeploymentSummary } from './vercel.ts';

const status = (sha: string) => ({ targetUrl: `https://vercel.com/me/robotech/${sha}`, sha });

function world(o: { head: string; live: string | null; built?: string[] }) {
	const w = {
		head: o.head,
		live: o.live,
		/** Finished production builds, oldest first. */
		built: o.built ?? [],
		booted: [] as string[],
		promoted: [] as string[],
		reports: [] as Outcome[],
		logs: [] as string[],
		/** Runs while the boot check does. */
		during: () => {},
		passes: true,
		comparable: true,
		mainHead: () => w.head,
		deps: {} as ReleaseDeps
	};
	const deployment = (sha: string): Deployment => ({
		id: `dpl_${sha}`,
		url: `https://${sha}.vercel.app`,
		target: 'production',
		readyState: 'READY',
		sha,
		projectId: 'prj'
	});
	w.deps = {
		getDeployment: async (id) => deployment(id.replace('dpl_', '')),
		mainHead: () => w.mainHead(),
		liveCommit: async () => {
			if (w.live === null) throw new Error('Vercel does not say which deployment is live');
			return w.live;
		},
		contains: (newer, older) => {
			if (!w.comparable) throw new Error('compare failed');
			return older <= newer;
		},
		productionDeployments: async () =>
			w.built.map((sha, i): DeploymentSummary => ({
				id: `dpl_${sha}`,
				target: 'production',
				state: 'READY',
				sha,
				createdAt: i
			})),
		projectId: 'prj',
		log: (line) => void w.logs.push(line),
		bootCheck: async (url) => {
			w.booted.push(url);
			w.during();
			return w.passes
				? { ok: true, reason: '', errors: [] }
				: { ok: false, reason: 'black screen', errors: ['boom'] };
		},
		promote: async (id) => {
			w.promoted.push(id);
			return 'promoted';
		},
		report: async (outcome) => void w.reports.push(outcome),
		promoteEnabled: true,
		runUrl: 'https://run'
	};
	return w;
}

describe('releaseBuild', () => {
	it("promotes a build of main's head", async () => {
		const w = world({ head: 'c', live: 'a', built: ['c'] });
		expect(await releaseBuild(status('c'), w.deps)).toBe(0);
		expect(w.promoted).toEqual(['dpl_c']);
		expect(w.reports).toEqual([{ ok: true, sha: 'c' }]);
	});

	it('promotes a build older than main and newer than the live one', async () => {
		const w = world({ head: 'c', live: 'a', built: ['a', 'b'] });
		expect(await releaseBuild(status('b'), w.deps)).toBe(0);
		expect(w.promoted).toEqual(['dpl_b']);
	});

	it('still promotes when main moves during the boot check', async () => {
		const w = world({ head: 'b', live: 'a', built: ['b'] });
		w.during = () => void (w.head = 'c');
		await releaseBuild(status('b'), w.deps);
		expect(w.promoted).toEqual(['dpl_b']);
	});

	it.each(['b', 'c'])('skips a build of b, unbooted, when %s is live', async (live) => {
		const w = world({ head: 'd', live, built: ['b'] });
		expect(await releaseBuild(status('b'), w.deps)).toBe(0);
		expect(w.booted).toEqual([]);
		expect(w.promoted).toEqual([]);
	});

	it('skips when something newer went live during the boot check', async () => {
		const w = world({ head: 'd', live: 'a', built: ['b'] });
		w.during = () => void (w.live = 'c');
		expect(await releaseBuild(status('b'), w.deps)).toBe(0);
		expect(w.booted).toHaveLength(1);
		expect(w.promoted).toEqual([]);
		expect(w.reports).toEqual([]);
	});

	it('goes on when something older than it went live during the boot check', async () => {
		const w = world({ head: 'd', live: 'a', built: ['c'] });
		w.during = () => void (w.live = 'b');
		await releaseBuild(status('c'), w.deps);
		expect(w.promoted).toEqual(['dpl_c']);
	});

	it.each(['b', 'c'])(
		'never promotes on a guess: live or ancestry lost during the check, main at %s',
		async (head) => {
			const lost = world({ head, live: 'a', built: ['b'] });
			lost.during = () => void (lost.live = null);
			expect(await releaseBuild(status('b'), lost.deps)).toBe(0);
			const unknown = world({ head, live: 'a', built: ['b'] });
			unknown.during = () => void (unknown.comparable = false);
			expect(await releaseBuild(status('b'), unknown.deps)).toBe(0);
			for (const w of [lost, unknown]) {
				expect(w.booted).toHaveLength(1);
				expect(w.promoted).toEqual([]);
				expect(w.reports).toEqual([]);
				expect(w.logs.join('\n')).toContain('::warning::');
			}
		}
	);

	it("a failed boot check of main's head is reported, never promoted", async () => {
		const w = world({ head: 'b', live: 'a', built: ['b'] });
		w.passes = false;
		expect(await releaseBuild(status('b'), w.deps)).toBe(1);
		expect(w.promoted).toEqual([]);
		expect(w.reports).toMatchObject([{ ok: false, sha: 'b', reason: 'black screen' }]);
	});

	it('a failed boot check of an older build is neither promoted nor reported', async () => {
		const w = world({ head: 'c', live: 'a', built: ['b'] });
		w.passes = false;
		expect(await releaseBuild(status('b'), w.deps)).toBe(0);
		expect(w.promoted).toEqual([]);
		expect(w.reports).toEqual([]);
	});

	it('a failed promotion is reported as one', async () => {
		const w = world({ head: 'c', live: 'a', built: ['b'] });
		w.deps.promote = async () => {
			throw new Error('alias job failed');
		};
		expect(await releaseBuild(status('b'), w.deps)).toBe(1);
		expect(w.reports).toMatchObject([{ ok: false, stage: 'promote', reason: 'alias job failed' }]);
	});
});

describe('planFromStatus, for a build main has moved past', () => {
	const plan = async (w: ReturnType<typeof world>, patch: Partial<ReleaseDeps> = {}) =>
		(await planFromStatus(status('b'), { ...w.deps, ...patch })).reason;
	const older = () => world({ head: 'c', live: 'a', built: ['a', 'b'] });

	it('checks it', async () => {
		expect(await plan(older())).toBe('check');
	});
	it('takes the project from the deployment when no id is given, as in the plan job', async () => {
		const asked: string[] = [];
		const w = older();
		await plan(w, {
			projectId: undefined,
			liveCommit: async (id) => {
				asked.push(id);
				return 'a';
			}
		});
		expect(asked).toEqual(['prj']);
	});
	it('skips one that is not on main', async () => {
		const w = older();
		w.head = 'a';
		expect(await plan(w)).toBe('skip:not-on-main');
	});
	it('leaves the slot to a newer build that is ready, which it would cancel', async () => {
		const w = older();
		w.built.push('c');
		expect(await plan(w)).toBe('skip:newer-build-ready');
	});
	it('skips whatever it cannot read', async () => {
		const noLive = older();
		noLive.live = null;
		expect(await plan(noLive)).toBe('skip:ancestry-unknown');
		const noCompare = older();
		noCompare.comparable = false;
		expect(await plan(noCompare)).toBe('skip:ancestry-unknown');
		expect(await plan(world({ head: 'c', live: 'a', built: [] }))).toBe('skip:ancestry-unknown');
		const noProject: ReleaseDeps['getDeployment'] = async (id) => {
			const { projectId: _, ...d } = await older().deps.getDeployment(id);
			return d;
		};
		expect(await plan(older(), { projectId: undefined, getDeployment: noProject })).toBe(
			'skip:ancestry-unknown'
		);
	});
});
