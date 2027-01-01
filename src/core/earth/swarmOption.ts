/**
 * Earth's Invid Scouts think as a directed swarm by default (#3734; David's pick on
 * 2026-12-28: "swarm = directed", option C of #3511).
 *
 * `?swarm=current|a|b|c` (`sim`): link switch kept for tests and the experiment's tools
 * under `tools/invid/swarm/`.
 *
 * | Setting | The Scouts go by | A Soldier's or a Royal Command Battloid's word |
 * |---|---|---|
 * | Default (`c`) | the table below, and the others it sees | reaches them, by the normal rules |
 * | `current` | ./scout, as before #3734 | reaches them |
 * | `a` | the table below, each alone | reaches nobody |
 * | `b` | the same table, and the others it sees | reaches nobody |
 *
 * `?colony=` (./colonyOption, #4065) puts more on Directed, and gives way to any of the four words here.
 *
 * With nobody to give orders Directed (`C`) plays as Neighbors (`B`). Soldiers still
 * walk, call, point and shoot under all four: only what ordinary Scouts go by, and
 * whether they are told, is changed.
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
 * The weights Directed (default), A and B all go by: "reference", set by hand (#3505),
 * and trained by nothing.
 */
export const SWARM_TABLE: InstinctTable = REFERENCE;

const MODES: Readonly<Record<string, SwarmMode | null>> = {
	current: null,
	a: 'A',
	b: 'B',
	c: 'C'
};

const wordOf = (search: string) =>
	new URLSearchParams(search).get('swarm')?.trim().toLowerCase() ?? '';
/** Whether `search` names one of the four outright: that link is that setting, and nothing on top (./colonyOption). */
export const saysSwarm = (search: string): boolean => Object.hasOwn(MODES, wordOf(search));

/** The setting `search` asks for (`sim`); Directed (`'C'`) by default (#3734), null only for `?swarm=current`. */
export function pickSwarm(search: string): SwarmMode | null {
	const word = wordOf(search);
	return Object.hasOwn(MODES, word) ? MODES[word]! : 'C';
}

/** What `search` asks of ./swarm; null for `?swarm=current`. */
export function swarmPlan(search: string, table: unknown = SWARM_TABLE): SwarmPlan | null {
	const mode = pickSwarm(search);
	if (!mode) return null;
	return mode === 'C' ? { mind: 'B', table } : { mind: mode, table, orders: 'muted' };
}

/** `rules` with it: Directed by default on Earth, the pre-swarm rules for `?swarm=current`, where there are no Scouts, or with a `table` that is not wholly right. */
export function swarmed(rules: RunRules, search: string, table: unknown = SWARM_TABLE): RunRules {
	const plan = swarmPlan(search, table);
	return withSwarm(rules, plan ?? { mind: 'shipped' }).rules;
}
