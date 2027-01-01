/**
 * What blew up or came down in a step, each with the key all reports of it share
 * (./evidence `Fact.key`). Its smoke is ./aftermath's (#4056); its flash, its bang and
 * its shake are #4057's to report under the same key, and then the two are one
 * occurrence: one blast, seen and heard.
 *
 * The Invid's own missiles (`RunStep.scouts.bursts`) are not among these.
 */
import type { Vec3 } from '../../math';
import type { RunStep } from '../../run';

export interface Blast {
	readonly kind: 'mine' | 'car' | 'burst' | 'house';
	/** One of its own for every blast, so that a second on the same spot is a second. */
	readonly key: string;
	/** Where it went off. Absent for a `house`: all over it. */
	readonly at?: Vec3;
	/** `house`: which, by its place in the layout. */
	readonly building?: number;
}

export function blastsIn(step: RunStep, tick: number): readonly Blast[] {
	const out: Blast[] = [];
	const each = (kind: 'mine' | 'burst', spots: readonly Vec3[] = []) =>
		spots.forEach((at, k) => out.push({ kind, key: `${kind}:${tick}:${k}`, at }));
	each('mine', step.mines?.blew);
	// A car blows once, whoever keeps its record.
	for (const { id, at } of [...(step.carBlasts ?? []), ...(step.street?.blasts ?? [])])
		out.push({ kind: 'car', key: `car:${id}`, at });
	each(
		'burst',
		[...(step.missiles?.bursts ?? []), ...(step.armour?.bursts ?? [])].map((b) => b.at)
	);
	for (const { kind, building } of step.ruins?.events ?? [])
		if (kind === 'fall') out.push({ kind: 'house', key: `house:${building}`, building });
	return out;
}
