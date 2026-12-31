// The v2 runner on whole 90 s encounters of a development town (#4051): v1's own `play`, a batch
// of the sources as they are, and the bundled one with kept towns all come to the same runs.
import { expect, it } from 'vitest';
import { casesOf, seedsOf } from '../protocol';
import { groundOf, play, siteFor, stage } from '../scenarios';
import { runBatch } from './batch';
import { fixtures } from './bench';
import type { Job } from './encounter';
import { byId, shuffled, wrecker } from './parity.checks';

const TOWN = 'development-01';
const g = groundOf(seedsOf('development', { purpose: 'course' }).get(TOWN)!);
const led = casesOf('development', [TOWN], [{ total: 5, leaders: 1 }]).find(
	(c) => c.kind === 'pursuit'
)!;
const jobs: Job[] = [
	wrecker(),
	...fixtures(1, [1, 5]),
	{
		...{ id: `${led.id}/C`, case: stage(led, 'main', siteFor(led, 'main', g).site!, g.seed, 'C') },
		watch: { role: led.role, total: led.total }
	}
].map((j) => ({ ...j, trace: true, orderLog: true }));

it('plays them as v1 does, from first tick to last', async () => {
	expect(jobs).toHaveLength(12);
	const cold = await runBatch(jobs, { workers: 2, plain: true });
	const warm = await runBatch(shuffled(jobs), { workers: 2 });
	expect(byId(warm.results)).toEqual(byId(cold.results));
	expect(warm.results.every((r) => r.outcome?.summary.ticks)).toBe(true);
	expect(warm.stats.scenes.lent).toBeGreaterThan(0);
	expect(warm.stats.scenes.changed).toBeGreaterThan(0);

	const [c] = casesOf('development', [TOWN], [{ total: 5, leaders: 0 }]).filter(
		(o) => o.kind === 'cascade'
	);
	const { encounter } = play(c!, 'main', g, 'C');
	const { summary, watched } = byId(warm.results)[`${c!.id}/C`]!.outcome!;
	expect(summary.digest).toBe(encounter!.digest);
	// Through JSON, as a result comes from a worker.
	const { events, end, endMs } = encounter!;
	expect(watched).toEqual(JSON.parse(JSON.stringify({ events, end, endMs })));
});
