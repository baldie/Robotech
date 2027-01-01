/**
 * A colony case as a job for ./batch (#4067): the same workers, bounds, audits and checkpoints
 * as the runner's own. Plain data in and out.
 */
import { audited } from './encounter';
import { caseNamed, rowFor } from './trial';
import { chainOf, type ChainReport } from './trial.cause';
import type { Weights } from './trial.play';
import type { Row } from './trial.report';
import type { Arm, Case } from './scorecard.plan';
import { forgetGround, groundOf, seedFor, stage } from './trial.sites';

export interface TrialJob {
	readonly id: string;
	readonly trial: true;
	/** Of all there is to it, its town: a worker goes on with the one it has open. */
	readonly case: { readonly town: string; readonly id: string };
	readonly arm: Arm;
	/** Which vector it plays, by name, and that vector where the arm's is the one put forward. */
	readonly vector: string;
	readonly weights?: Weights;
	/** Its six runs as a chain (./trial.cause), in place of the one. Its case is a `relay`'s `linked`. */
	readonly chain?: true;
}
export interface TrialResult {
	readonly id: string;
	readonly vector: string;
	/** Null: its town has no ground for it. */
	readonly row: Row | null;
	readonly chain?: ChainReport;
	readonly audited: boolean;
}

export const trialJob = (c: Case, arm: Arm, vector: string, weights?: Weights): TrialJob => ({
	...{ id: `${vector}/${arm}/${c.id}`, trial: true, case: { town: c.town, id: c.id } },
	...{ arm, vector, ...(weights ? { weights } : {}) }
});

export const chainJob = (c: Case, vector: string, weights?: Weights): TrialJob => ({
	...trialJob(c, 'candidate', vector, weights),
	...{ id: `${vector}/chain/${c.id}`, chain: true }
});
function chained(job: TrialJob): ChainReport | null {
	const linked = caseNamed(job.case.id);
	const cut = caseNamed(job.case.id.replace('/linked/', '/broken/'));
	const seed = seedFor(linked);
	const [a, b] = [linked, cut].map((c) => stage(c, groundOf(seed)));
	if (!a!.fixture || !b!.fixture || a!.faults.length || b!.faults.length) return null;
	return chainOf(linked, { linked: a!.fixture, cut: b!.fixture }, seed, job.weights).report;
}

/** `job`, on a town that is kept open unless `cold`. An audited one is made twice, and has to come out the same. */
export function checkedTrial(job: TrialJob, cold: boolean, every: number): TrialResult {
	if (cold) forgetGround();
	if (job.chain) {
		const chain = chained(job);
		return {
			...{ id: job.id, vector: job.vector, row: null, audited: false },
			...(chain ? { chain } : {})
		};
	}
	const twice = audited(job, every);
	const row = rowFor(caseNamed(job.case.id), job.arm, job.weights, twice);
	const { digest, again } = row?.encounter ?? { digest: null, again: null };
	if (again !== null && again !== digest) throw new Error(`${job.id}: went another way`);
	return { id: job.id, vector: job.vector, row, audited: again !== null };
}
