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
import gen2Table from './regultGen2.candidate.json';
import type { Gen3Policy } from './regultGen3';
import gen1Table from './regultPolicy.json';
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
export function validPolicy(p: unknown): p is Policy {
	return (
		Array.isArray(p) &&
		p.length === 32 &&
		p.every(
			(row: unknown) =>
				Array.isArray(row) &&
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
	gates?: Gates,
	glassAim = false
): Decision {
	const spotted = alert.sees && alert.state === 'spotted' && !!alert.at;
	// Seen only through glass it cannot shoot through (#2353, #3635): walk round instead of attacking,
	// while still counting visual contact as live so Gen 2 does not treat it as lost.
	const seen = spotted && (!alert.glass || glassAim);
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
		? lostContact(lab.gen2, spotted, track && !spotted, alert, last, dt, evidence, gates)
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

/** What can drive a grounded Regult (#2100): the plain rules, or a learned table. `patient` ships (#3290). */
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

/** The tables, checked before use: small enough (1.3 KB) to ship in the page and every server. */
export interface Tables {
	readonly gen1: unknown;
	readonly gen2: unknown;
}
const SHIPPED: Tables = { gen1: gen1Table, gen2: gen2Table };

/**
 * `?regultlab=` (`sim`): Patient Gen 2 for every Regult (#3290, David,
 * 2026-12-26); `off` or `rules` is the kill switch, back to the plain rules.
 * `on` (Gen 1), `gen2` and `patient` are debug words for the training
 * comparisons. The older motor experiment (`?regultai=off`) stays exclusive.
 */
export function pickGeneration(search: string): Generation {
	if (learnedDrives(search)) return 'rules';
	return DEBUG_WORDS[wordOf(search)] ?? (KILLED.includes(wordOf(search)) ? 'rules' : 'patient');
}
const DEBUG_WORDS: Readonly<Record<string, Generation | undefined>> = {
	on: 'gen1',
	gen2: 'gen2',
	patient: 'patient'
};
const KILLED = ['off', 'rules', '0', 'false'];
const wordOf = (search: string) =>
	new URLSearchParams(search).get('regultlab')?.trim().toLowerCase() ?? '';

/** Whether the link asks for the AI editor (the I key) and the foes' whole minds: `?aiedit=on`, or a debug `?regultlab=` word. */
export function editorAsked(search: string): boolean {
	return aiEditEnabled(search) || (!learnedDrives(search) && !!DEBUG_WORDS[wordOf(search)]);
}

/** A generation, its tables checked. Null for the rules, and whenever a table is missing or malformed. */
export function loadGeneration(generation: Generation, tables: Tables = SHIPPED): Trial | null {
	if (generation === 'rules') return null;
	const { gen1: policy, gen2 } = tables;
	if (!validPolicy(policy)) return malformed('Gen 1');
	if (generation === 'gen1') return { generation, policy, gen2: null };
	if (!validGen2(gen2)) return malformed('Gen 2');
	return { generation, policy, gen2: generation === 'patient' ? patientGen2(gen2) : gen2 };
}
function malformed(table: string): null {
	console.warn(`Malformed ${table} table. Regults use the regular rules.`);
	return null;
}

/** The experiment a loaded trial gives the roam rules. */
export function experimentOf(trial: Trial, alarms: Experiment['alarms']): Experiment {
	return { policy: trial.policy, alarms, ...(trial.gen2 ? { gen2: trial.gen2 } : {}) };
}
