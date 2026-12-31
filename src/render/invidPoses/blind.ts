// Which side of a blind pair is which (#4065, ./README.md): by the town and the script alone,
// and said nowhere on the page. `npx tsx tools/invid/swarm/colony.play.ts --key` says it, for
// after both have been watched.
import { seeded } from '../../core/breach/random';

/**
 * What happens in each, with nobody there. `blast`: a mine goes off in sight of one of them.
 * `fall`: one of theirs is brought down before the rest. `order`: a Soldier sends the Scouts off,
 * and falls. `cell`: one cracks, which they have always gone to: a pair with nothing in it to tell.
 */
export const BLIND = ['blast', 'fall', 'order', 'cell'] as const;
export type BlindScript = (typeof BLIND)[number];
export const SIDES = ['x', 'y'] as const;
export type Side = (typeof SIDES)[number];
/** What plays: Earth's default, or the colony by its hand-set reference. */
export type Plays = 'directed' | 'reference';

export function playsOf(seed: number, script: BlindScript, side: Side): Plays {
	const rnd = seeded((Math.imul(seed, 8) + BLIND.indexOf(script)) ^ 0x4065);
	// The first draws of seeds side by side are close to each other.
	for (let k = 0; k < 4; k++) rnd();
	return rnd() < 0.5 === (side === 'x') ? 'reference' : 'directed';
}
