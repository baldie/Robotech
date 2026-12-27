// The five-bit policy is compiled offline (tools/regult/distill.py). It only
// reads the pod's observations. The actual quarry is deliberately absent.
import { aiEditEnabled } from '../ai/behaviourEdit';
import { learnedDrives } from '../mind/enabled';
import type { Vec3 } from '../math';
import type { Alert } from './alert';
import type { BuildingEvidence } from './buildingSearch';
import {
	ageBucket,
	gen2GivesUp,
	giveUpLegal,
	patientGen2,
	validGen2,
	type Gen2Policy,
	type LostKind
} from './regultGen2';
import type { Gen3Policy } from './regultGen3';
export type Policy = readonly (readonly number[])[];
export type Experiment = {
	policy: Policy;
	alarms: () => readonly { readonly at: Vec3 }[];
	/** Regult Gen 2 (#2133): may give up a lost-contact search. Absent: Gen 1 as shipped. */
	gen2?: Gen2Policy | null;
	/** Regult Gen 3 (#2672): how it moves in a fight. Absent: guide/footwork's rules, as shipped. */
	gen3?: Gen3Policy | null;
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
	/** Gen 2 only: giving up was a legal choice this step (contact lost, no hard gate). */
	readonly mayGiveUp?: boolean;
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
/** The choices an observation allows, in `choices` order: hard rules, never learned. */
export function legalChoices(mask: number): readonly boolean[] {
	const seen = !!(mask & 1);
	const track = !!(mask & 2);
	const weak = !!(mask & 4);
	const listening = !!(mask & 8);
	return [seen, track, seen && weak, listening && !seen && !track, !seen && !track];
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
	const legal = legalChoices(mask);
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
): Pick<Decision, 'lost' | 'lostMs' | 'age' | 'mayGiveUp' | 'gaveUp'> {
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
		mayGiveUp: giveUpLegal(obs),
		...(gen2GivesUp(policy, obs) ? { gaveUp: true as const } : {})
	};
}

/** What drives the one grounded Regult on trial (#2100): the shipped rules, or a learned table. */
export const GENERATIONS = ['rules', 'gen1', 'gen2', 'patient'] as const;
export type Generation = (typeof GENERATIONS)[number];
export const GENERATION_LABEL: Readonly<Record<Generation, string>> = {
	rules: 'Rules',
	gen1: 'Gen 1',
	gen2: 'Gen 2',
	patient: 'Patient Gen 2'
};

/** A learned generation with its tables loaded and checked. */
export interface Trial {
	readonly generation: Exclude<Generation, 'rules'>;
	readonly policy: Policy;
	/** Gen 2's lost-contact table, or its patient version (#2887); null for Gen 1. */
	readonly gen2: Gen2Policy | null;
}

/** Where the tables come from: each its own chunk, fetched only when asked for. */
export interface TableSource {
	gen1(): Promise<unknown>;
	gen2(): Promise<unknown>;
}
const SHIPPED: TableSource = {
	gen1: async () => (await import('./regultPolicy.json')).default,
	gen2: async () => (await import('./regultGen2.candidate.json')).default
};

/**
 * The generation the link asks for; the saved menu pick is already in
 * `search`. `on` was the switch's word before Gen 2, so it stays Gen 1's.
 * Keeps the older motor experiment (`?regultai=off`) exclusive.
 */
export function pickGeneration(search: string): Generation {
	if (learnedDrives(search)) return 'rules';
	const word = new URLSearchParams(search).get('regultlab')?.trim().toLowerCase();
	if (word === 'on') return 'gen1';
	return word === 'gen2' || word === 'patient' ? word : 'rules';
}

/** Whether the link asks for the AI editor (the I key) and the foes' whole minds. */
export function editorAsked(search: string): boolean {
	return aiEditEnabled(search) || pickGeneration(search) !== 'rules';
}

/** Loads a generation. Null for the rules, and whenever a table is missing or malformed. */
export async function loadGeneration(
	generation: Generation,
	tables: TableSource = SHIPPED
): Promise<Trial | null> {
	if (generation === 'rules') return null;
	try {
		const [policy, gen2] = await Promise.all([
			tables.gen1(),
			generation === 'gen1' ? null : tables.gen2()
		]);
		if (!Array.isArray(policy) || !validPolicy(policy)) throw new Error('Malformed Gen 1 table');
		if (generation === 'gen1') return { generation, policy, gen2: null };
		if (!validGen2(gen2)) throw new Error('Malformed Gen 2 table');
		return { generation, policy, gen2: generation === 'patient' ? patientGen2(gen2) : gen2 };
	} catch (error) {
		console.warn('Could not load learned Regult AI. Using the regular rules.', error);
		return null;
	}
}

/** The experiment a loaded trial gives the roam rules. */
export function experimentOf(trial: Trial, alarms: Experiment['alarms']): Experiment {
	return { policy: trial.policy, alarms, ...(trial.gen2 ? { gen2: trial.gen2 } : {}) };
}
