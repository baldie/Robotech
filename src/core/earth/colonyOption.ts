/**
 * The Invid colony as one setting (#4065; the design is tools/invid/swarm/colony-v2.md,
 * section 8): Options > Experimental > Invid colony, or `?colony=reference` (`sim`).
 *
 * | Setting | The Invid |
 * |---|---|
 * | none, or any other word | Directed (./swarmOption), as Earth ships. Nothing is sensed, kept or shown |
 * | `reference` | Directed, and what happens in the town is sensed (./colony), minded and shown (./colony/attend) by the hand-set weights. Nothing about it is trained |
 *
 * **What comes first.** A shared world is made of its seed alone, and has none of this
 * (net/mp/hostedWorld). Then `?swarm=current|a|b|c`: those links are for comparing what they
 * always were, so each is that and no more, whatever `colony` says or the menu holds. Then
 * `colony`. Then Directed. A `swarm` word that is none of the four is no word.
 *
 * It is part of a run's rules, built from its query (net/cityRules), so a run and its server
 * always agree; the runner (tools/invid/swarm/colony.arms) puts the same `withReference` on.
 * What takes a part of it away is there and in no link.
 */
import type { RunRules } from '../run';
import { withColony } from './colony';
import { withCuriosity } from './colony/attend';
import { CURIOUS_REFERENCE } from './colony/curiosity';
import { saysSwarm } from './swarmOption';

export type ColonyMode = 'reference';

/** The setting `search` asks for (`sim`); null for Directed as it ships. */
export function pickColony(search: string): ColonyMode | null {
	if (saysSwarm(search)) return null;
	const word = new URLSearchParams(search).get('colony')?.trim().toLowerCase();
	return word === 'reference' ? word : null;
}

/** `rules` with the whole of it by `table`: the very same `rules` where that is not wholly right, or there are no Scouts. */
export function withReference(rules: RunRules, table: unknown = CURIOUS_REFERENCE): RunRules {
	const { rules: minded, why } = withCuriosity(withColony(rules), { table });
	return why ? rules : minded;
}

/** `rules`, Directed already, as `search` asks. */
export const colonised = (rules: RunRules, search: string, table?: unknown): RunRules =>
	pickColony(search) ? withReference(rules, table) : rules;
