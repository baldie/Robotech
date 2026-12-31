// Batches (#4051): the same results from one worker or three, in any order, gone on with or not.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runBatch } from './batch';
import { checked, playJob, type Result } from './encounter';
import { alone, byId, sample, shuffled, wrecker } from './parity.checks';
import { Scenes } from './scene';

const root = mkdtempSync(join(tmpdir(), 'swarm-batch-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const jobs = sample();
let cold: Result[];
beforeAll(() => {
	cold = alone(jobs);
});

describe('a batch', () => {
	it('is the same by three, asked for in another order, and by the sources as they are', async () => {
		const three = await runBatch(shuffled(jobs), { workers: 3 });
		expect(three.results.map((r) => r.id)).toEqual(shuffled(jobs).map((j) => j.id));
		expect(byId(three.results)).toEqual(byId(cold));
		const plain = await runBatch(jobs, { workers: 2, plain: true });
		expect(byId(plain.results)).toEqual(byId(cold));
		expect(plain.stats.scenes.laid).toBe(0);
	});

	it('goes on from where it was cut off, whatever order it is asked for in', async () => {
		const dir = join(root, 'cut');
		const cancel = new AbortController();
		const files = () => readdirSync(join(dir, 'results')).filter((f) => f.endsWith('.json'));
		const watch = setInterval(() => {
			try {
				if (files().length) cancel.abort();
			} catch {
				// Not begun.
			}
		}, 5);
		const first = await runBatch(jobs, { dir, signal: cancel.signal });
		clearInterval(watch);
		expect(first.results.length).toBeGreaterThan(0);
		expect(first.missing.length).toBeGreaterThan(0);
		expect(first.results.length + first.missing.length).toBe(jobs.length);

		// One kept result is cut short as well: it is played again, not believed.
		const [torn] = files();
		const whole = readFileSync(join(dir, 'results', torn!), 'utf8');
		writeFileSync(join(dir, 'results', torn!), whole.slice(0, -40));
		const then = await runBatch(shuffled(jobs), { dir, workers: 2 });
		expect(byId(then.results)).toEqual(byId(cold));
		expect(then.stats.resumed).toBe(first.results.length - 1);
		expect(then.stats.played).toBe(first.missing.length + 1);
		expect(then.spentMs).toBeGreaterThan(first.spentMs);
		expect(readFileSync(join(dir, 'results', torn!), 'utf8')).toBe(whole);

		// All there: nobody is started, and it is the same again.
		const last = await runBatch(jobs, { dir });
		expect(last.stats).toMatchObject({ workers: 0, played: 0, resumed: jobs.length });
		expect(byId(last.results)).toEqual(byId(cold));
	});
});

it('one that knocks something down leaves nothing of it to whoever is next', () => {
	const scenes = new Scenes();
	const [five] = jobs;
	const wreck = wrecker();
	playJob(five!, scenes);
	const { outcome } = checked(wreck, scenes, 1);
	// No test of anything if the game no longer lets it knock something down.
	expect(scenes.counts).toEqual({ laid: 1, lent: 1, changed: 1 });
	expect(outcome!.summary.ticks).toBe(600);
	expect(playJob(five!, scenes)).toEqual(cold[0]!.outcome);
	expect(scenes.counts.laid).toBe(2);
});
