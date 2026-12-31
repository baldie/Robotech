// Colony cases through the workers (#4067): kept towns, fresh ones, and cut off and gone on with, all one and the same runs.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { runBatch } from './batch';
import { VECTORS } from './pilot.vectors';
import { casesOf } from './scorecard.plan';
import { trialJob, type TrialJob, type TrialResult } from './trial.job';

it('the runs of a colony case are the same however they are played', async () => {
	const [c] = casesOf('development', ['development-01'], [{ total: 1, leaders: 0 }], ['notice']);
	const jobs = ['reference', 'bold', 'gazer'].map((v) =>
		trialJob(c!, 'candidate', v, VECTORS.get(v)!)
	);
	const told = async (list: readonly TrialJob[], more: Parameters<typeof runBatch>[1]) => {
		const { results, missing } = await runBatch<TrialJob, TrialResult>(list, more);
		expect(missing).toEqual([]);
		// Made twice or not, it is the one run.
		return new Map(
			results.map(({ id, row }) => {
				const { again, ...encounter } = row!.encounter;
				if (more?.audit) expect(again).toBe(encounter.digest);
				return [id, JSON.stringify({ ...row, encounter })];
			})
		);
	};
	const dir = mkdtempSync(join(tmpdir(), 'pilot-'));
	try {
		const kept = await told(jobs, { workers: 2, audit: 1 });
		expect(await told([...jobs].reverse(), { workers: 1, audit: 0, plain: true })).toEqual(
			new Map([...kept].reverse())
		);
		// Stopped as soon as it is begun: whatever that left is kept, and the rest is played after.
		const stop = new AbortController();
		const cut = runBatch<TrialJob, TrialResult>(jobs, {
			...{ workers: 1, audit: 0, dir, signal: stop.signal }
		});
		setTimeout(() => stop.abort(), 3000);
		await cut;
		expect(await told(jobs, { workers: 1, audit: 0, dir })).toEqual(kept);
		expect(kept.get(jobs[0]!.id)).not.toBe(kept.get(jobs[1]!.id));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}, 240_000);
