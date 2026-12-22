/**
 * Trains the learned Regult's mind (#627): `npx tsx tools/mind/train.ts`.
 *
 * Neuroevolution, as an evolution strategy (Salimans et al. 2017, "Evolution
 * Strategies as a Scalable Alternative to Reinforcement Learning"): perturb
 * the whole weight vector with mirrored Gaussian noise, score each
 * perturbation by whole episodes in the headless sim (tools/mind/sim.ts),
 * and step the weights along the rank-weighted noise with Adam. Chosen over
 * PPO because it needs no backpropagation, no value network and no
 * per-step reward bookkeeping, scores whole episodes (so sparse drives like
 * "hit the pilot" need no credit assignment), runs embarrassingly parallel on
 * worker threads, and is a page of pure TypeScript with no native deps.
 *
 * Seeded and reproducible: the same flags give the same weights, whatever
 * the worker count. Writes the best mind by a fixed validation set to
 * `--out` (default src/core/mind/regult-mind.json, the committed asset).
 *
 * Flags: --seed 627 --gens 600 --pairs 48 --episodes 6 --sigma 0.04
 *        --lr 0.03 --cities 1,2,3,4,5,6 --workers <cpus-2> --out <path> --log <csv>
 *        --init <mind.json> (start from that mind's weights, not fresh ones)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { decodeWeights, encodeWeights, weightCount, type NetFile } from '../../src/core/mind/net';
import { SHAPE } from '../../src/core/mind/regult';
import { DRIVES, generator, SIM, type QuarryKind } from './sim';
import type { Done, Job } from './worker';

const flags = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2)
	flags.set(process.argv[i]!.replace(/^--/, ''), process.argv[i + 1] ?? '');
const num = (k: string, d: number) => (flags.has(k) ? Number(flags.get(k)) : d);

const SEED = num('seed', 627);
const GENS = num('gens', 600);
const PAIRS = num('pairs', 48);
const EPISODES = num('episodes', 6);
const SIGMA = num('sigma', 0.04);
const LR = num('lr', 0.03);
const DECAY = num('decay', 0.005);
const CITIES = (flags.get('cities') ?? '1,2,3,4,5,6').split(',').map(Number);
const WORKERS = num('workers', Math.max(1, Math.min(24, availableParallelism() - 2)));
const OUT = flags.get('out') ?? 'src/core/mind/regult-mind.json';
const LOG = flags.get('log') ?? '';
/** Start from a mind on disk (a NetFile) instead of fresh seeded weights: a retrain (#697). */
const INIT = flags.get('init') ?? '';

type Episodes = Job['episodes'];

function gaussian(rnd: () => number): () => number {
	let spare: number | null = null;
	return () => {
		if (spare !== null) {
			const s = spare;
			spare = null;
			return s;
		}
		const u = Math.max(rnd(), 1e-12);
		const v = rnd();
		const r = Math.sqrt(-2 * Math.log(u));
		spare = r * Math.sin(2 * Math.PI * v);
		return r * Math.cos(2 * Math.PI * v);
	};
}

/** The episodes every candidate of generation `g` plays: the same for all, so they compare fairly. */
function episodesFor(g: number, n: number, salt: number): Episodes {
	const rnd = generator((SEED * 7919) ^ (g * 104729) ^ salt);
	const out: { seed: number; quarry: QuarryKind; city: number }[] = [];
	for (let e = 0; e < n; e++)
		out.push({
			seed: Math.floor(rnd() * 2 ** 31),
			// The pilot, the Veritech, and no one to find (#697), in turn.
			quarry: (['pilot', 'veritech', 'absent'] as const)[e % 3]!,
			city: CITIES[Math.floor(rnd() * CITIES.length)]!
		});
	return out;
}

const VALIDATION = episodesFor(-1, 24, 0x5a17);

class Pool {
	private readonly workers: Worker[] = [];
	private readonly idle: Worker[] = [];
	private readonly queue: { job: Job; resolve: (d: Done) => void }[] = [];
	private readonly waiting = new Map<number, (d: Done) => void>();
	private next = 0;
	constructor(n: number) {
		for (let i = 0; i < n; i++) {
			const w = new Worker(new URL('./boot.mjs', import.meta.url), {
				workerData: { entry: new URL('./worker.ts', import.meta.url).href }
			});
			w.on('message', (d: Done) => {
				this.waiting.get(d.id)!(d);
				this.waiting.delete(d.id);
				this.idle.push(w);
				this.pump();
			});
			w.on('error', (e) => {
				console.error(e);
				process.exit(1);
			});
			this.workers.push(w);
			this.idle.push(w);
		}
	}
	run(weights: Float32Array, episodes: Episodes): Promise<Done> {
		return new Promise((resolve) => {
			this.queue.push({ job: { id: this.next++, weights, episodes }, resolve });
			this.pump();
		});
	}
	private pump() {
		while (this.idle.length && this.queue.length) {
			const w = this.idle.pop()!;
			const { job, resolve } = this.queue.shift()!;
			this.waiting.set(job.id, resolve);
			w.postMessage(job);
		}
	}
	close() {
		for (const w of this.workers) void w.terminate();
	}
}

/** Centred ranks: -0.5 for the worst to 0.5 for the best, so one lucky episode cannot dominate. */
function ranks(f: readonly number[]): number[] {
	const order = f.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const out = new Array<number>(f.length);
	order.forEach(([, i], r) => (out[i] = r / (f.length - 1) - 0.5));
	return out;
}

async function main() {
	const n = weightCount(SHAPE);
	const init = gaussian(generator(SEED));
	const theta = new Float32Array(n);
	// Glorot-ish: each weight from N(0, 1/fan-in); biases zero. Or a mind on disk.
	if (INIT) theta.set(decodeWeights((JSON.parse(readFileSync(INIT, 'utf8')) as NetFile).weights));
	else {
		let k = 0;
		const { inputs, hidden, outputs } = SHAPE;
		for (let j = 0; j < hidden; j++)
			for (let i = 0; i < inputs; i++) theta[k++] = init() / Math.sqrt(inputs);
		k += hidden;
		for (let o = 0; o < outputs; o++)
			for (let j = 0; j < hidden; j++) theta[k++] = init() / Math.sqrt(hidden);
	}
	const m = new Float64Array(n);
	const v = new Float64Array(n);
	const pool = new Pool(WORKERS);
	const started = Date.now();
	let best = { fitness: -Infinity, gen: -1, weights: theta.slice(), stats: null as Done | null };
	const log: string[] = [
		'gen,ms,mean,best,valFitness,valHits,valKills,valCells,valSighted,valHurt,valDeaths,valWalked,valRounds'
	];
	console.log(
		`ES: ${n} weights, ${PAIRS} pairs x ${EPISODES} episodes, ${GENS} gens, sigma ${SIGMA}, lr ${LR}, ${WORKERS} workers, cities ${CITIES.join(',')}`
	);
	for (let g = 0; g < GENS; g++) {
		const noise = gaussian(generator((SEED + 1) * 31 + g * 977));
		const eps: Float32Array[] = [];
		for (let p = 0; p < PAIRS; p++) {
			const e = new Float32Array(n);
			for (let i = 0; i < n; i++) e[i] = noise();
			eps.push(e);
		}
		const episodes = episodesFor(g, EPISODES, 0);
		const jobs: Promise<Done>[] = [];
		for (let p = 0; p < PAIRS; p++)
			for (const sign of [1, -1]) {
				const w = new Float32Array(n);
				for (let i = 0; i < n; i++) w[i] = theta[i]! + sign * SIGMA * eps[p]![i]!;
				jobs.push(pool.run(w, episodes));
			}
		const done = await Promise.all(jobs);
		const f = done.map((d) => d.fitness);
		const r = ranks(f);
		const grad = new Float64Array(n);
		for (let p = 0; p < PAIRS; p++) {
			const a = r[2 * p]! - r[2 * p + 1]!;
			const e = eps[p]!;
			for (let i = 0; i < n; i++) grad[i]! += a * e[i]!;
		}
		const t = g + 1;
		for (let i = 0; i < n; i++) {
			// Ascent: the gradient of fitness, less a little weight decay.
			const gi = grad[i]! / (PAIRS * SIGMA) - DECAY * theta[i]!;
			m[i] = 0.9 * m[i]! + 0.1 * gi;
			v[i] = 0.999 * v[i]! + 0.001 * gi * gi;
			const mh = m[i]! / (1 - 0.9 ** t);
			const vh = v[i]! / (1 - 0.999 ** t);
			theta[i]! += (LR * mh) / (Math.sqrt(vh) + 1e-8);
		}
		const mean = f.reduce((a, b) => a + b, 0) / f.length;
		const top = Math.max(...f);
		let line = `${g},${Date.now() - started},${mean.toFixed(3)},${top.toFixed(3)}`;
		if (g % 10 === 9 || g === GENS - 1) {
			const val = await pool.run(theta.slice(), VALIDATION);
			line += `,${val.fitness.toFixed(3)},${val.hits.toFixed(2)},${val.kills.toFixed(2)},${val.cells.toFixed(1)},${val.sighted.toFixed(1)},${val.hurt.toFixed(3)},${val.deaths.toFixed(2)},${val.walked.toFixed(1)},${val.rounds.toFixed(0)}`;
			if (val.fitness > best.fitness)
				best = { fitness: val.fitness, gen: g, weights: theta.slice(), stats: val };
			console.log(
				`gen ${g} ${((Date.now() - started) / 1000).toFixed(0)}s mean ${mean.toFixed(2)} top ${top.toFixed(2)} | val ${val.fitness.toFixed(2)} hits ${val.hits.toFixed(2)} kills ${val.kills.toFixed(2)} cells ${val.cells.toFixed(0)} sighted ${val.sighted.toFixed(0)} hurt ${val.hurt.toFixed(2)} deaths ${val.deaths.toFixed(2)} walked ${val.walked.toFixed(0)} rounds ${val.rounds.toFixed(0)}`
			);
			save(best, Date.now() - started, g + 1);
		}
		log.push(line);
		if (LOG) writeFileSync(LOG, log.join('\n') + '\n');
	}
	pool.close();
	save(best, Date.now() - started, GENS);
	console.log(
		`done in ${((Date.now() - started) / 60000).toFixed(1)} min; best val ${best.fitness.toFixed(2)} at gen ${best.gen}`
	);
}

function save(
	best: { fitness: number; gen: number; weights: Float32Array; stats: Done | null },
	wallMs: number,
	gens: number
) {
	const file: NetFile = {
		shape: SHAPE,
		weights: encodeWeights(best.weights),
		meta: {
			issue: 697,
			first: 627,
			method: 'evolution strategy (mirrored Gaussian, centred ranks, Adam)',
			command: 'npx tsx tools/mind/train.ts',
			init: INIT || null,
			seed: SEED,
			generations: gens,
			bestGeneration: best.gen,
			pairs: PAIRS,
			episodes: EPISODES,
			sigma: SIGMA,
			lr: LR,
			decay: DECAY,
			cities: CITIES,
			episodeSeconds: SIM.seconds,
			absentSeconds: SIM.absentSeconds,
			quarries: ['pilot', 'veritech', 'absent'],
			drives: DRIVES,
			wallMinutes: Math.round(wallMs / 6000) / 10,
			validation: best.stats
				? {
						fitness: round(best.stats.fitness),
						hits: round(best.stats.hits),
						kills: round(best.stats.kills),
						cells: round(best.stats.cells),
						sighted: round(best.stats.sighted),
						hurt: round(best.stats.hurt),
						deaths: round(best.stats.deaths),
						walked: round(best.stats.walked),
						rounds: round(best.stats.rounds)
					}
				: null
		}
	};
	writeFileSync(OUT, JSON.stringify(file, null, '\t') + '\n');
}

const round = (x: number) => Math.round(x * 1000) / 1000;

void main();
