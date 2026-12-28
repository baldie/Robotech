/**
 * A stand-in for the game (#3506): the nearer a vector is to `BEST`, the sooner its
 * made-up Scouts make contact, and one that cares little for protoculture is no longer
 * drawn by a decoy. It proves the search, and says nothing about Invid.
 */
import { RANGES, TERMS } from '../../../src/core/earth/instincts';
import type { Evaluator, Job } from './optimize';
import { sha } from './optimize.checkpoint';
import { townNames, type Case } from './protocol';
import { played } from './protocol.checks';
import type { Encounter } from './protocol.reduce';

/** Where the toy's hill is highest, in the order of TERMS. */
export const BEST = [0.55, 0.7, 0.9, 0.6, 1.5, 1.2] as const;
/** The least care for protoculture that still takes the bait. */
export const BAIT = 0.3;
const TOWNS = townNames('development');

/** 0 at `BEST`, 1 as far from it as the ranges go. */
export const awayFromBest = (weights: Readonly<Record<string, number>>) =>
	TERMS.reduce(
		(sum, t, k) => sum + Math.abs(weights[t]! - BEST[k]!) / (RANGES[t].most - RANGES[t].least),
		0
	) / TERMS.length;

function toyRun({ arm, table, weights }: Job, c: Case): Encounter {
	const contactAt = table ? 5000 + Math.round(120_000 * awayFromBest(table.weights)) : 60_000;
	const draws = table && table.weights.protoculture < BAIT ? 0 : 10;
	const e = played(c, arm, { contactAt, draws }, TOWNS.indexOf(c.town));
	const digest = sha(JSON.stringify([c.id, weights, e.events]));
	return { ...e, weights, digest, again: digest };
}

export const TOY: Evaluator = {
	id: 'toy@1',
	ineligible: async () => [],
	play: async (job) => job.cases.map((c) => toyRun(job, c))
};
