/**
 * `?swarm=a|b|c` (#3511, Options > Experimental > Invid swarm; `sim`): the swarm
 * experiment (./swarm) in a real run, to play against the Scouts as they are.
 *
 * | Setting | The Scouts go by | A Soldier's or a Royal Command Battloid's word |
 * |---|---|---|
 * | Current | ./scout, as ever | reaches them |
 * | A | the table below, each alone | reaches nobody |
 * | B | the same table, and the others it sees | reaches nobody |
 * | C | as B | reaches them, by the normal rules |
 *
 * With nobody to give orders C is B. Soldiers still walk, call, point and shoot under
 * all four: only what ordinary Scouts go by, and whether they are told, is changed.
 *
 * It is part of a run's rules, built from its query (net/cityRules), so a run and its
 * server always agree. A shared world is made of its seed alone (net/mp/hostedWorld):
 * no page's setting reaches one.
 */
import type { RunRules } from '../run';
import { REFERENCE, type InstinctTable } from './instincts';
import { withSwarm, type SwarmPlan } from './swarm';

export type SwarmMode = 'A' | 'B' | 'C';

/**
 * The weights A, B and C all go by: set by hand (#3505), and trained by nothing.
 * Whoever puts others here says what they are in ./swarm.experiment.
 */
export const SWARM_TABLE: InstinctTable = REFERENCE;

const MODES: Readonly<Record<string, SwarmMode>> = { a: 'A', b: 'B', c: 'C' };

/** The setting `search` asks for; null is Current, and so is a word that is none of them. */
export function pickSwarm(search: string): SwarmMode | null {
	const word = new URLSearchParams(search).get('swarm')?.trim().toLowerCase() ?? '';
	return Object.hasOwn(MODES, word) ? MODES[word]! : null;
}

/** What `search` asks of ./swarm; null for Current. */
export function swarmPlan(search: string, table: unknown = SWARM_TABLE): SwarmPlan | null {
	const mode = pickSwarm(search);
	if (!mode) return null;
	return mode === 'C' ? { mind: 'B', table } : { mind: mode, table, orders: 'muted' };
}

/** `rules` with it: the very same rules for Current, where there are no Scouts, and with a `table` that is not wholly right. */
export function swarmed(rules: RunRules, search: string, table: unknown = SWARM_TABLE): RunRules {
	const plan = swarmPlan(search, table);
	return plan ? withSwarm(rules, plan).rules : rules;
}
