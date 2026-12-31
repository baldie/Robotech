// Batches (#4051): one worker's results, what is refused, and the bounds. ./batch.sweep.test.ts has more workers and a run cut off.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REFERENCE } from '../../../../src/core/earth/instincts';
import { make } from '../runner';
import { BOUNDS, runBatch, workersFor } from './batch';
import type { Job, Result } from './encounter';
import { alone, byId, sample } from './parity.checks';

const root = mkdtempSync(join(tmpdir(), 'swarm-batch-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const jobs = sample();
let cold: Result[];
beforeAll(() => {
	cold = alone(jobs);
});
const quick = (id: string, more: Partial<Job['case']> = {}): Job => ({
	...{
		id,
		case: { ...make({ scenario: 'stand', town: 5, rng: 1, scouts: 1, seconds: 1 }), id, ...more }
	}
});

describe('a batch', () => {
	it('is what each job is alone, by one worker, all of them audited', async () => {
		const { results, missing, stats } = await runBatch(jobs, { workers: 1, audit: 1 });
		expect(results.map((r) => r.id)).toEqual(jobs.map((j) => j.id));
		expect(byId(results)).toEqual(byId(cold));
		expect(missing).toEqual([]);
		expect(stats).toMatchObject({ workers: 1, played: jobs.length, audited: jobs.length });
		expect(stats.scenes.lent).toBeGreaterThan(0);
	});

	it('refuses to go on with other jobs, or what other code made', async () => {
		const dir = join(root, 'other');
		const one = quick('one');
		await runBatch([one], { dir });
		await expect(runBatch([quick('one', { rng: 2 })], { dir })).rejects.toThrow('another jobs');
		const file = join(dir, 'begun.json');
		const begun = JSON.parse(readFileSync(file, 'utf8')) as object;
		writeFileSync(file, JSON.stringify({ ...begun, code: 'other' }));
		await expect(runBatch([one], { dir })).rejects.toThrow('another code');
		writeFileSync(file, JSON.stringify({ ...begun, node: 'v1' }));
		await expect(runBatch([one], { dir })).rejects.toThrow('another node');
	});

	it('counts the time of every sitting, and begins nothing past its end', async () => {
		const dir = join(root, 'late');
		const late = await runBatch([quick('one')], { dir, wallMs: 1 });
		expect(late).toMatchObject({ results: [], missing: ['one'] });
		writeFileSync(join(dir, 'spent.json'), '{"ms":60000}');
		const again = await runBatch([quick('one')], { dir, wallMs: 60_000 });
		expect(again.missing).toEqual(['one']);
		expect(again.spentMs).toBeGreaterThan(60_000);
	});

	it('plays every job: two tables that could only choose alike are two runs', async () => {
		const table = { ...REFERENCE, id: 'the same weights by another name' };
		const [a, b] = [quick('a', { mind: 'B' }), quick('b', { mind: 'B', table })];
		const { results, stats } = await runBatch([a, b]);
		expect(stats).toMatchObject({ played: 2, resumed: 0 });
		expect(results[0]!.outcome!.summary.digest).toBe(results[1]!.outcome!.summary.digest);
		for (const f of readdirSync(import.meta.dirname).filter((f) => f.endsWith('.ts')))
			expect(readFileSync(join(import.meta.dirname, f), 'utf8'), f).not.toMatch(
				/from '\.\.\/(earth|first|final)'/
			);
	});

	it('is over quietly if it is called off before some worker has begun', async () => {
		const cancel = new AbortController();
		cancel.abort();
		const jobs = [quick('one'), quick('two')];
		const { missing } = await runBatch(jobs, { workers: 2, signal: cancel.signal });
		expect(missing).toEqual(['one', 'two']);
	});

	it('says which case is at fault and goes on with the rest', async () => {
		const bad = quick('bad', { scouts: 2 });
		const { results } = await runBatch([bad, quick('good')]);
		expect(results[0]).toMatchObject({
			outcome: null,
			failed: 'bad: 2 scouts asked for, 1 placed'
		});
		expect(results[1]!.outcome).not.toBeNull();
	});

	it('stops at one that takes too long, and at two of one name', async () => {
		await expect(runBatch(jobs, { jobMs: 1 })).rejects.toThrow('not over after 1 ms');
		await expect(runBatch([quick('one'), quick('one')])).rejects.toThrow('Two jobs are called one');
	});
});

describe('the bounds', () => {
	it('never has more workers than four, the machine, or its memory', () => {
		const lots = 64 * 1024;
		expect(workersFor(4, 16, lots)).toBe(4);
		expect(workersFor(4, 2, lots)).toBe(2);
		expect(workersFor(4, 16, 2.5 * BOUNDS.workerMb)).toBe(2);
		expect(workersFor(4, 16, 10)).toBe(1);
		for (const n of [0, 5, 1.5, NaN]) expect(() => workersFor(n, 16, lots)).toThrow('1 to 4');
	});
});
