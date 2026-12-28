// The search for a Scout's weights (#3506), on the toy hill: it climbs, it repeats, and it stays inside its budget.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
	choose,
	DOES,
	RANGES,
	readInstincts,
	TERMS,
	type Choice,
	type Others
} from '../../../src/core/earth/instincts';
import { seeded } from '../../../src/core/breach/random';
import {
	checkConfig,
	estimate,
	finalists,
	PLAN,
	populate,
	resume,
	search,
	SMOKE,
	type Evaluator,
	type Job,
	type Options
} from './optimize';
import {
	keyOf,
	REFERENCE_VECTOR,
	tableOf,
	type Config,
	type Scored,
	type State
} from './optimize.checkpoint';
import { main } from './optimize.cli';
import { TOY } from './optimize.toy';
import { siteOf } from './protocol';
import type { Encounter } from './protocol.reduce';

const root = mkdtempSync(join(tmpdir(), 'swarm-search-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let dirs = 0;
const made = { revision: 'a commit', code: 'its code' };
const opts = (more: Partial<Options> = {}): Options => ({
	...{ dir: join(root, `${dirs++}`), evaluator: TOY, made },
	...more
});
/** All a search leaves but its times. */
const story = ({ history, config, rng, current, identity, stop }: State) => ({
	...{ history, config, rng, current, identity, stop }
});
const vectors = (s: State) => s.history.flatMap((g) => g.ranked);
const referenceIn = (ranked: readonly Scored[]) =>
	ranked.find((c) => c.lineage.how === 'reference')!;

/** The toy, with `twist` done to what it plays; and every job it was asked for. */
function twisted(twist: (list: readonly Encounter[], job: Job, n: number) => readonly Encounter[]) {
	const jobs: Job[] = [];
	const evaluator: Evaluator = {
		...TOY,
		play: async (job, signal) => {
			jobs.push(job);
			return twist(await TOY.play(job, signal), job, jobs.length);
		}
	};
	return { evaluator, jobs };
}

describe('the search (#3506)', () => {
	it('climbs past the hand-made reference, and goes the same way again', async () => {
		const config = { ...PLAN, generations: 4, vectors: 6, towns: 1 };
		const [a, b] = [await search(config, opts()), await search(config, opts())];
		const { ranked } = a.history.at(-1)!;
		expect(ranked[0]!.fitness.score!).toBeGreaterThan(referenceIn(ranked).fitness.score! + 0.03);
		expect(story(b)).toEqual(story(a));
		const other = await search({ ...SMOKE, seed: 1 }, opts());
		const smoke = await search(SMOKE, opts());
		expect(vectors(other).map((c) => c.key)).not.toEqual(vectors(smoke).map((c) => c.key));
	});

	it('goes the same way however often it is stopped, and with more workers', async () => {
		const whole = await search(SMOKE, opts());
		// Stopped after every single job.
		let cancel = new AbortController();
		const { evaluator, jobs } = twisted((list) => (cancel.abort(), list));
		const o = opts({ evaluator });
		let state = await search(SMOKE, { ...o, cancel: cancel.signal });
		for (let k = 0; state.stop!.why === 'cancelled' && k < 50; k++) {
			cancel = new AbortController();
			state = await resume({ ...o, cancel: cancel.signal });
		}
		expect(story(state)).toEqual(story(whole));
		expect(state.spent.encounters).toBe(whole.spent.encounters);
		expect(new Set(jobs.map((j) => j.id + j.cases[0]!.id)).size, 'none twice').toBe(jobs.length);

		// The later jobs come in first.
		const slow: Evaluator = {
			...TOY,
			play: async (job, signal) => {
				if (job.arm === 'shipped') await new Promise((go) => setTimeout(go, 20));
				return TOY.play(job, signal);
			}
		};
		const limits = { ...PLAN, workers: 4 };
		const four = await search({ ...SMOKE, workers: 4 }, opts({ evaluator: slow, limits }));
		expect(four.history).toEqual(whole.history);
	});

	it('gives every vector of a generation the same development cases, and the reference always', async () => {
		const { evaluator, jobs } = twisted((list) => list);
		const state = await search({ ...SMOKE, towns: 2, encounters: 480 }, opts({ evaluator }));
		expect(jobs.flatMap((j) => j.cases).every((c) => c.split === 'development')).toBe(true);
		for (const { cases, ranked } of state.history) {
			for (const arm of [null, ...ranked.map((c) => c.key)]) {
				const own = jobs.filter((j) => j.weights === arm).flatMap((j) => j.cases);
				expect(own.map((c) => c.id).filter((id) => cases.includes(id))).toEqual(cases);
			}
			expect(referenceIn(ranked).vector).toEqual(REFERENCE_VECTOR);
		}
		const [first, second] = state.history;
		expect(second!.cases.some((id) => first!.cases.includes(id))).toBe(false);
	});

	it('leaves out what a town has no ground for, in every arm', async () => {
		const shut = (await search(SMOKE, opts())).history[0]!.cases[0]!.split('/n')[0]!;
		const { evaluator, jobs } = twisted((list) => list);
		const ineligible: Evaluator['ineligible'] = async (cases) =>
			cases.map(siteOf).filter((s) => s === shut);
		const state = await search(SMOKE, opts({ evaluator: { ...evaluator, ineligible } }));
		expect(state.history[0]!.ineligible).toEqual([shut]);
		expect(jobs.flatMap((j) => j.cases).some((c) => siteOf(c) === shut)).toBe(false);
		expect(state.stop!.why).toBe('generations');
	});
});

describe('its vectors (#3506)', () => {
	it('stay in their ranges, are never tried twice, and say where they came from', () => {
		const config: Config = { ...PLAN, vectors: 8, step: 1, cool: 1 };
		const at = { utility: 0.5, lost: { escape: 0, decoy: 0 }, worst: 0.5, encounters: 1, why: [] };
		for (let seed = 0; seed < 20; seed++) {
			let history: State['history'] = [];
			let rng = seed;
			const born = new Set<string>();
			for (let g = 0; g < 12; g++) {
				const { population, ...next } = populate(config, history, rng);
				rng = next.rng;
				expect(population.length).toBe(config.vectors);
				expect(new Set(population.map((c) => c.key)).size).toBe(config.vectors);
				const before = new Set(history.at(-1)?.ranked.map((c) => c.key));
				for (const { key, vector, lineage } of population) {
					vector.forEach((v, k) => {
						expect(v).toBeGreaterThanOrEqual(RANGES[TERMS[k]!].least);
						expect(v).toBeLessThanOrEqual(RANGES[TERMS[k]!].most);
					});
					expect(readInstincts(tableOf(vector)).ok).toBe(true);
					if (before.has(key)) continue;
					expect(born.has(key), 'tried before').toBe(false);
					born.add(key);
					if (lineage.how === 'mutation')
						expect(
							g === 0 ? lineage.from === keyOf(REFERENCE_VECTOR) : before.has(lineage.from!)
						).toBe(true);
				}
				const ranked = population.map((c) => ({ ...c, fitness: { ...at, score: 0.5 } }));
				const made = { generation: g, cases: [], ineligible: [], duplicates: 0, rng };
				history = [...history, { ...made, ranked }];
			}
		}
	});

	it('draws again what it had tried, and gives up where there is nothing new', () => {
		// Steps too small to leave the grain: every mutation is its parent.
		const config: Config = { ...PLAN, step: 1e-9, vectors: 4 };
		const { population, duplicates } = populate(config, [], 1);
		// The reference, and the one place in the first generation that is drawn from anywhere.
		expect(population.length).toBeLessThan(4);
		expect(duplicates).toBeGreaterThan(100);
	});

	it('come out as a file the game reads, and chooses by just the same', async () => {
		const dir = join(root, 'exported');
		const out = join(root, 'candidate.json');
		const said: string[] = [];
		const say = (line: string) => void said.push(line);
		await main(['smoke', '--dir', dir], { say });
		const state = await main(['export', '--dir', dir, '--out', out], { say });
		const [best] = finalists(state);
		expect(JSON.parse(said.at(-1)!)).toMatchObject({ key: best!.key, place: 1 });
		const read = readInstincts(JSON.parse(readFileSync(out, 'utf8')));
		if (!read.ok) throw new Error(read.why);
		expect(TERMS.map((t) => read.table.weights[t])).toEqual(best!.vector);

		const rnd = seeded(3506);
		const way = () => ({ ahead: rnd() * 2 - 1, right: rnd() * 2 - 1 });
		const searched = tableOf(best!.vector).weights;
		const took = new Set<string>();
		for (let k = 0; k < 500; k++) {
			const choices = DOES.map((does, goal): Choice => {
				const cues = { contact: rnd(), protoculture: rnd(), evidence: rnd(), tending: rnd() };
				return { does, goal, feasible: rnd() < 0.8, cues, toward: way() };
			});
			const n = { separation: rnd(), bearing: rnd() * 2 - 1, moving: way() };
			const others: Others = { neighbors: [n], density: rnd() };
			const chosen = choose(read.table.weights, choices, others);
			expect(chosen).toBe(choose(searched, choices, others));
			took.add(chosen?.does ?? 'none');
		}
		expect(took.size).toBeGreaterThan(3);
	});
});

describe('its budget (#3506)', () => {
	it('begins no generation that its encounters cannot finish', async () => {
		const { evaluator, jobs } = twisted((list) => list);
		const state = await search({ ...SMOKE, encounters: 239 }, opts({ evaluator }));
		expect(state.stop!.why).toBe('encounters');
		expect(state.history.length).toBe(1);
		expect(jobs.reduce((n, j) => n + j.cases.length, 0)).toBe(120);
		expect(state.spent.encounters).toBe(120);
	});

	it('begins no job that its time cannot finish, going by the longest yet, and is then over', async () => {
		let t = 0;
		const { evaluator } = twisted((list) => ((t += 1000), list));
		const o = opts({ evaluator, now: () => t });
		const state = await search({ ...SMOKE, wallMs: 3500 }, o);
		expect(state.stop!.why).toBe('wall');
		expect(state.spent.ms).toBe(3000);
		expect(state.current!.done.length).toBe(3);
		expect(await resume(o)).toEqual(state);
		expect(t).toBe(3000);
	});

	it('does not wait for an evaluator that never comes back', async () => {
		const evaluator: Evaluator = { ...TOY, play: () => new Promise(() => {}) };
		const state = await search({ ...SMOKE, wallMs: 60 }, opts({ evaluator }));
		expect(state).toMatchObject({ stop: { why: 'wall' }, history: [], current: { done: [] } });
	});

	it('is held to the frozen plan, one worker included', () => {
		for (const c of [PLAN, SMOKE]) expect(() => checkConfig(c)).not.toThrow();
		const wrong: Partial<Config>[] = [
			...[{ generations: 7 }, { vectors: 9 }, { encounters: 3457 }, { wallMs: 3_600_001 }],
			...[{ workers: 2 }, { workers: 0 }, { towns: 4 }, { seed: NaN }, { seed: -1 }],
			...[{ elites: 7 }, { parents: 0 }, { step: 0 }, { step: 1.1 }, { cool: NaN }]
		];
		for (const w of wrong)
			expect(() => checkConfig({ ...PLAN, ...w }), JSON.stringify(w)).toThrow(Object.keys(w)[0]);
	});

	it('is estimated from what a smoke run measured', async () => {
		let t = 0;
		const { evaluator } = twisted((list) => ((t += list.length * 1000), list));
		const smoke = await search(SMOKE, opts({ evaluator, now: () => t }));
		// 72 cases for each of 8 vectors and what ships, at a second each.
		expect(estimate(smoke, PLAN)).toMatchObject({
			...{ msEach: 1000, each: 648, affordable: 5, msGeneration: 648_000, inWall: 5 }
		});
		expect(estimate(smoke, { ...PLAN, wallMs: 1_300_000 }).inWall).toBe(2);
	});
});

describe('an evaluation that fails (#3506)', () => {
	type Twist = Parameters<typeof twisted>[0];
	const first =
		(more: Partial<Encounter>): Twist =>
		([e, ...rest]) => [{ ...e!, ...more }, ...rest];
	it.each<[string, Twist, RegExp]>([
		[
			'throws',
			() => {
				throw new Error('the town fell down');
			},
			/the town fell down/
		],
		['leaves a case out', (list) => list.slice(1), /is missing/],
		['plays one twice', (list) => [...list, list[0]!], /came twice/],
		['plays one unasked', first({ case: 'final-01/x/n1l0' }), /not asked for/],
		['timed out', first({ end: 'timeout' }), /timed out/],
		['had other weights', first({ weights: 'others' }), /other weights/],
		['was another arm', first({ arm: 'C' }), /played as C/],
		['went by another protocol', first({ protocol: 'old' }), /another protocol/],
		['had another stream', first({ rng: 1 }), /random stream/]
	])(
		'stops the search where it %s, keeps none of it, and can be tried again',
		async (_, twist, why) => {
			const { evaluator } = twisted((list, job, n) => (n === 3 ? twist(list, job, n) : list));
			const o = opts({ evaluator });
			const state = await search({ ...SMOKE, generations: 1 }, o);
			expect(state.stop).toMatchObject({ why: 'failed', what: expect.stringMatching(why) });
			expect(state.current!.done.length).toBe(2);
			expect(state.spent.encounters, 'not free').toBe(72);

			const again = await resume(o);
			expect(again.stop!.why).toBe('generations');
			const clean = await search({ ...SMOKE, generations: 1 }, opts());
			expect(again.history).toEqual(clean.history);
			expect(again.spent.encounters).toBe(clean.spent.encounters + 24);
		}
	);

	it('cannot be tried for ever: failures use the budget up', async () => {
		const { evaluator, jobs } = twisted(() => []);
		const o = opts({ evaluator });
		let state = await search(SMOKE, o);
		for (let k = 0; k < 20; k++) state = await resume(o);
		expect(state.stop!.why).toBe('encounters');
		expect(jobs.length).toBe(SMOKE.encounters / 24);
	});

	it('never keeps nor breeds from a vector whose Scouts broke a rule, however well it did', async () => {
		const clean = await search(SMOKE, opts());
		const cheat = clean.history[0]!.ranked[0]!.key;
		const { evaluator } = twisted((list, job) =>
			job.weights !== cheat
				? list
				: list.map((e) => ({
						...e,
						events: [{ type: 'leak' as const, t: 0, id: 0, what: 'knew' }, ...e.events]
					}))
		);
		const state = await search(SMOKE, opts({ evaluator }));
		const last = state.history[0]!.ranked.at(-1)!;
		expect(last).toMatchObject({ key: cheat, fitness: { score: null } });
		expect(last.fitness.why[0]).toContain('knew');
		const next = state.history[1]!.ranked;
		expect(next.some((c) => c.key === cheat || c.lineage.from === cheat)).toBe(false);
	});

	it('stops where what ships is itself at fault, for then nothing has a score', async () => {
		const { evaluator } = twisted((list, job) =>
			job.arm === 'B' ? list : list.map((e) => ({ ...e, again: 'another way' }))
		);
		const state = await search(SMOKE, opts({ evaluator }));
		expect(state.stop).toMatchObject({ why: 'failed', what: expect.stringContaining('no vector') });
		expect(finalists(state)).toEqual([]);
	});
});
