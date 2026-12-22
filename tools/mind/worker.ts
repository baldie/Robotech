/**
 * One of the trainer's workers (#627, tools/mind/train.ts): it builds each
 * city's world once, then runs the episodes it is sent and posts back each
 * candidate's mean fitness. Pure: same message, same answer.
 */
import { parentPort } from 'node:worker_threads';
import { macrossCity } from '../../src/core/city/levels';
import { createNet } from '../../src/core/mind/net';
import { SHAPE } from '../../src/core/mind/regult';
import { mindWorld, type MindWorld } from '../../src/core/mind/world';
import { runEpisode, type QuarryKind } from './sim';

export interface Job {
	readonly id: number;
	readonly weights: Float32Array;
	readonly episodes: readonly { seed: number; quarry: QuarryKind; city: number }[];
}

export interface Done {
	readonly id: number;
	readonly fitness: number;
	readonly hits: number;
	readonly kills: number;
	readonly cells: number;
	readonly sighted: number;
	readonly hurt: number;
	readonly deaths: number;
	/** Cells its feet reached, and rounds fired (#697). */
	readonly walked: number;
	readonly rounds: number;
}

const worlds = new Map<number, MindWorld>();
const world = (city: number) => {
	let w = worlds.get(city);
	if (!w) worlds.set(city, (w = mindWorld(macrossCity(city))));
	return w;
};

parentPort?.on('message', (job: Job) => {
	const net = createNet(SHAPE, job.weights);
	let fitness = 0;
	let hits = 0;
	let kills = 0;
	let cells = 0;
	let sighted = 0;
	let hurt = 0;
	let deaths = 0;
	let walked = 0;
	let rounds = 0;
	for (const e of job.episodes) {
		const r = runEpisode(net, world(e.city), { seed: e.seed, quarry: e.quarry });
		fitness += r.fitness;
		hits += r.hits;
		kills += r.kills;
		cells += r.cells;
		sighted += r.sighted;
		hurt += r.hurt;
		if (r.died) deaths++;
		walked += r.walked;
		rounds += r.rounds;
	}
	const n = job.episodes.length;
	const done: Done = {
		id: job.id,
		fitness: fitness / n,
		hits: hits / n,
		kills: kills / n,
		cells: cells / n,
		sighted: sighted / n,
		hurt: hurt / n,
		deaths: deaths / n,
		walked: walked / n,
		rounds: rounds / n
	};
	parentPort!.postMessage(done);
});
