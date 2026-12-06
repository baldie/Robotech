// Which CI run's renders `visual:accept` may take as baselines (#113 review).
// Only a finished CI run of this exact commit, from this repository: a branch
// name alone would match an older push, or a fork's PR with the same branch
// name, whose images anyone could have chosen.

export const REPO = 'baldie/Robotech';

/** The fields used from GitHub's `actions/runs` API. */
export interface ApiRun {
	readonly id: number;
	readonly name: string;
	readonly head_sha: string;
	readonly status: string;
	readonly head_repository: { readonly full_name: string } | null;
}

export type Pick = { ok: true; id: number } | { ok: false; reason: string };

export function pickRun(runs: readonly ApiRun[], headSha: string): Pick {
	const mine = runs.filter(
		(run) =>
			run.name === 'CI' && run.head_sha === headSha && run.head_repository?.full_name === REPO
	);
	if (mine.length === 0) {
		return { ok: false, reason: `no CI run of ${headSha.slice(0, 7)} in ${REPO}; push it first` };
	}
	const newest = mine.reduce((a, b) => (b.id > a.id ? b : a));
	if (newest.status !== 'completed') {
		return {
			ok: false,
			reason: `CI run ${newest.id} of this commit has not finished; wait for it`
		};
	}
	return { ok: true, id: newest.id };
}
