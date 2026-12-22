// The five-bit policy is compiled offline (tools/regult/distill.py). It only
// reads the pod's observations. The actual quarry is deliberately absent.
import { learnedDrives } from '../mind/enabled';
import type { Vec3 } from '../math';
import type { Alert } from './alert';
import type { BuildingEvidence } from './buildingSearch';
import { ageBucket, gen2GivesUp, giveUpLegal, type Gen2Policy, type LostKind } from './regultGen2';
export type Policy = readonly (readonly number[])[];
export type Experiment = {
	policy: Policy;
	alarms: () => readonly { readonly at: Vec3 }[];
	/** Regult Gen 2 (#2133): may give up a lost-contact search. Absent: Gen 1 as shipped. */
	gen2?: Gen2Policy | null;
};
export const choices = ['attack', 'search', 'withdraw', 'investigate', 'patrol'] as const;
export interface Decision {
	readonly choice: (typeof choices)[number];
	readonly mask: number;
	readonly target: Vec3 | null;
	readonly listening: boolean;
	readonly familiar: boolean;
	readonly elapsed: number;
	readonly evidence?: BuildingEvidence;
	/** Gen 2 only (#2133): what kind of contact it lost, and how long it has searched. */
	readonly lost?: LostKind;
	readonly lostMs?: number;
	readonly age?: number;
	/** Gen 2 gave up the search this step: the pod forgets its lead (guide/roam). */
	readonly gaveUp?: true;
}

/** Hard gates for Gen 2 (#2133): threats and retreats it may not give up under. */
export interface Gates {
	readonly shot: boolean;
	readonly retreating: boolean;
}
export function validPolicy(p: Policy) {
	return (
		p.length === 32 &&
		p.every(
			(row) =>
				row.length === 5 &&
				row.every((n) => Number.isInteger(n) && n >= 0 && n <= 10000) &&
				Math.abs(row.reduce((a, b) => a + b, 0) - 10000) <= 3
		)
	);
}
export function decide(
	lab: Experiment,
	eye: Vec3,
	alert: Alert,
	weak: boolean,
	last: Decision | undefined,
	dt: number,
	evidence?: BuildingEvidence,
	gates?: Gates
): Decision {
	const seen = alert.sees && alert.state === 'spotted' && !!alert.at;
	const track = !!alert.at && !seen;
	let nearest: Vec3 | null = null;
	let distance = 450;
	for (const { at } of lab.alarms()) {
		const gap = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z);
		if (gap <= distance) {
			distance = gap;
			nearest = at;
		}
	}
	// Habituate only after actually investigating. A continuous siren is one event.
	const listening = !!nearest;
	const elapsed = last?.choice === 'investigate' && listening ? last.elapsed + dt : 0;
	const familiar =
		!!last?.familiar ||
		(last?.choice === 'investigate' && (elapsed >= 4000 || (!listening && last.elapsed >= 500)));
	const mask =
		Number(seen) +
		2 * Number(track) +
		4 * Number(weak) +
		8 * Number(listening) +
		16 * Number(familiar);
	const scores = lab.policy[mask]!;
	const legal = [seen, track, seen && weak, listening && !seen && !track, !seen && !track];
	let best = -1;
	for (let i = 0; i < 5; i++) if (legal[i] && (best < 0 || scores[i]! > scores[best]!)) best = i;
	const ruled = choices[best]!;
	const gen2 = lab.gen2
		? lostContact(lab.gen2, seen, track, alert, last, dt, evidence, gates)
		: null;
	const choice = gen2?.gaveUp ? 'patrol' : ruled;
	return {
		mask,
		choice,
		elapsed,
		familiar,
		listening,
		target: choice === 'investigate' ? nearest : choice === 'patrol' ? null : alert.at,
		...(evidence ? { evidence } : {}),
		...(gen2 ?? {})
	};
}

/** Gen 2's observation and choice (#2133): only what this pod saw, heard and remembers. */
function lostContact(
	policy: Gen2Policy,
	seen: boolean,
	track: boolean,
	alert: Alert,
	last: Decision | undefined,
	dt: number,
	evidence: BuildingEvidence | undefined,
	gates: Gates | undefined
): Pick<Decision, 'lost' | 'lostMs' | 'age' | 'gaveUp'> {
	const lost: LostKind = evidence?.witnessedBuilding != null ? 2 : track && !alert.world ? 1 : 0;
	const lostMs = lost !== 0 && last?.lost ? (last.lostMs ?? 0) + dt : 0;
	const age = ageBucket(lostMs);
	const obs = {
		lost,
		age,
		seen,
		shot: !!gates?.shot || !!alert.shot,
		retreating: !!gates?.retreating
	};
	return {
		lost,
		lostMs,
		age,
		...(giveUpLegal(obs) && gen2GivesUp(policy, obs) ? { gaveUp: true as const } : {})
	};
}

/** The saved menu preference is already in search. Keep the older motor experiment exclusive. */
export async function loadTrial(search: string): Promise<Policy | null> {
	if (new URLSearchParams(search).get('regultlab') !== 'on' || learnedDrives(search)) return null;
	try {
		const { default: policy } = await import('./regultPolicy.json');
		if (validPolicy(policy)) return policy;
	} catch (error) {
		console.warn('Could not load learned Regult AI. Using the regular rules.', error);
	}
	return null;
}
