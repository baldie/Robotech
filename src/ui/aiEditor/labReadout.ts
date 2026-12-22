/**
 * What the `I` panel says about the Regult on trial (#2100): its last
 * evidence, how long it has searched, what it was allowed to do, what it
 * chose, and whether its body did that. Text only, from the recorder's frame.
 */
import type { Roam, RoamTrace } from '../../core/guide/roam';
import { AGE_BUCKETS, gen2Row } from '../../core/guide/regultGen2';
import {
	choices,
	GENERATION_LABEL,
	legalChoices,
	type Decision,
	type Trial
} from '../../core/guide/regultLab';

type Point = { readonly x: number; readonly z: number };
const spot = (p: Point) => `${Math.round(p.x)}, ${Math.round(p.z)}`;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** What it is looking for, and for how long: the same words whichever generation drives it. */
export interface Evidence {
	readonly kind: 'watched it enter a building' | 'lost sight of it' | 'heard something';
	readonly at: Point;
	readonly ms: number;
}

/** The pod's own evidence, from its memory alone. Null while it sees the target or has no lead. */
export function evidenceOf(
	roam: Pick<Roam, 'alert' | 'buildingSearch'> | undefined
): Evidence | null {
	const alert = roam?.alert;
	if (!alert || alert.sees) return null;
	const building = roam.buildingSearch;
	if (building?.active)
		return { kind: 'watched it enter a building', at: building.entrance, ms: building.searchMs };
	if (!alert.at) return null;
	return alert.state === 'spotted'
		? { kind: 'lost sight of it', at: alert.at, ms: alert.unseenMs }
		: { kind: 'heard something', at: alert.at, ms: alert.ms };
}

export function evidenceLine(e: Evidence | null): string {
	return e
		? `Evidence · ${e.kind} at ${spot(e.at)} · searching ${seconds(e.ms)}`
		: 'Evidence · none';
}

/** The last time it gave up a search: one fixed step long, so the recorder keeps it. */
export interface GaveUp {
	readonly ms: number;
	readonly afterMs: number;
}

/** Whether the body did what the policy chose, or what took over. */
export function outcome(
	d: Pick<Decision, 'choice'>,
	trace: Pick<RoamTrace, 'action' | 'source'>,
	evidence: Evidence | null = null
): string {
	if (trace.source === 'retreat')
		return d.choice === 'withdraw' ? 'as chosen' : 'overridden: still retreating';
	if (trace.source === 'stand ground') return 'overridden: cannot withdraw yet, fights on';
	// Gen 1 has no say in this: its alert faded, but the building search (#2115) still walks it.
	if (d.choice === 'patrol' && evidence?.kind === 'watched it enter a building')
		return 'overridden: the rules still search the building';
	const fights = d.choice === 'attack' || d.choice === 'withdraw';
	return trace.action === (fights ? 'hunt' : 'wander') ? 'as chosen' : 'MISMATCH';
}

/** The policy's part of the panel, a line each. */
export function labLines(
	trial: Trial,
	trace: Pick<RoamTrace, 'action' | 'source' | 'proposal' | 'waypoint'> | null,
	gaveUp: GaveUp | null,
	nowMs: number,
	evidence: Evidence | null = null
): string[] {
	const title =
		`${GENERATION_LABEL[trial.generation]} is driving` + (trial.gen2 ? ` · ${trial.gen2.id}` : '');
	const quit = gaveUp
		? [`Gave up a search ${seconds(nowMs - gaveUp.ms)} ago, after ${seconds(gaveUp.afterMs)}`]
		: [];
	const d = trace?.proposal;
	if (!trace || !d) return [title, 'No choice this step: orders, a reaction or no pod', ...quit];
	const legal = legalChoices(d.mask);
	const allowed = choices.filter((_, k) => legal[k]);
	const scores = trial.policy[d.mask]!;
	const lines = [
		title,
		`Objective · ${d.choice}${d.target ? ` at ${spot(d.target)}` : ''}`,
		`Body · ${trace.action} toward ${spot(trace.waypoint)} · ${outcome(d, trace, evidence)}`,
		`Allowed · ${allowed.join(', ')}${d.mayGiveUp ? ', give up' : ''}`,
		`Alarm · ${d.listening ? 'heard' : 'none'}${d.familiar ? ', familiar' : ', new to it'}`,
		`Scores · ${choices.map((c, k) => `${c} ${Math.round(scores[k]! / 100)}%`).join(' / ')}`
	];
	if (trial.gen2 && d.lost) {
		const [search, leave] = trial.gen2.rows[gen2Row({ lost: d.lost, age: d.age ?? 0 })]!;
		lines.push(
			`Search · keep ${Math.round(search! / 100)}% / give up ${Math.round(leave! / 100)}%` +
				` · lost ${seconds(d.lostMs ?? 0)}, step ${(d.age ?? 0) + 1} of ${AGE_BUCKETS}`
		);
	}
	return [...lines, ...quit];
}
