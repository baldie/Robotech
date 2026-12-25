// What the release gate's second job does (spec §4): plan again (main or the
// live game may have moved while it queued), boot the build, then promote or
// report. run.ts gives it the real Vercel, GitHub and browser.
import type { Outcome } from './blocked-issue.ts';
import type { BootResult } from './boot-check.ts';
import { afterCheck, type Move } from './gate.ts';
import { planFromStatus, type PlanDeps } from './plan.ts';
import type { PromoteResult } from './vercel.ts';

export interface ReleaseDeps extends PlanDeps {
	projectId: string | undefined;
	log(line: string): void;
	bootCheck(url: string): Promise<BootResult>;
	promote(deploymentId: string): Promise<PromoteResult>;
	/** Files, updates or closes the release-blocked issue. */
	report(outcome: Outcome): Promise<void>;
	promoteEnabled: boolean;
	runUrl: string;
}

/** Reads the live commit now, and says which way promoting `sha` would move it. */
async function moveTo(sha: string, deps: ReleaseDeps): Promise<Move> {
	try {
		if (!deps.projectId) throw new Error('no project id');
		const live = await deps.liveCommit(deps.projectId);
		return deps.contains(sha, live) ? 'forward' : 'backward';
	} catch (e) {
		deps.log(`::warning::${sha}: not promoting on a guess: ${(e as Error).message}`);
		return 'unknown';
	}
}

/** The job's exit code. */
export async function releaseBuild(
	status: { targetUrl: string; sha: string },
	deps: ReleaseDeps
): Promise<number> {
	const { sha } = status;
	const { runUrl } = deps;
	let url = '(unresolved)';
	try {
		const plan = await planFromStatus(status, deps);
		deps.log(`${sha}: ${plan.reason}`);
		if (!plan.check || !plan.deployment) return 0;
		const deployment = plan.deployment;
		url = deployment.url;

		const result = await deps.bootCheck(url);
		deps.log(JSON.stringify(result));
		const mainHeadNow = deps.mainHead();
		const next = afterCheck({
			ok: result.ok,
			sha,
			mainHeadNow,
			// Last, so nothing slow sits between this read and the promotion.
			move: result.ok ? await moveTo(sha, deps) : 'unknown',
			promoteEnabled: deps.promoteEnabled
		});
		deps.log(`after check: ${next}`);
		if (next.startsWith('skip:')) return 0;
		if (!result.ok) {
			await deps.report({ ...result, sha, url, runUrl });
			return 1;
		}
		if (next === 'promote') {
			// The boot check passed: a failure from here on is a promotion failure,
			// and is reported as one.
			try {
				const promoted = await deps.promote(deployment.id);
				deps.log(
					promoted === 'already-production'
						? `${deployment.id} is already production; nothing to promote`
						: `promoted ${deployment.id} to production`
				);
			} catch (e) {
				const reason = (e as Error).message;
				deps.log(`promotion failed: ${reason}`);
				await deps.report({ ok: false, stage: 'promote', sha, url, reason, errors: [], runUrl });
				return 1;
			}
		}
		await deps.report({ ok: true, sha });
		return 0;
	} catch (e) {
		const reason = (e as Error).message;
		deps.log(reason);
		await deps.report({ ok: false, sha, url, reason, errors: [], runUrl });
		return 1;
	}
}
