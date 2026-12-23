// What lostContact.test.ts and lostContact.sweep.test.ts share (#2713).
import { expect, it } from 'vitest';
import gen1 from '../../../src/core/guide/regultPolicy.json';
import gen2 from '../../../src/core/guide/regultGen2.candidate.json';
import { createHealth } from '../../../src/core/combat/damage';
import { BOSS_MOVES, type BossTuning } from '../../../src/core/foes/bossMoves';
import type { Gen2Policy } from '../../../src/core/guide/regultGen2';
import type { Experiment } from '../../../src/core/guide/regultLab';
import type { Lead } from '../../../src/core/guide/lead';
import { ROAM } from '../../../src/core/guide/roam';
import {
	begin,
	encounters,
	play,
	sites,
	type Encounter,
	type Fight,
	type Flat
} from './encounters';

export const LABS: Record<string, Experiment | null> = {
	Rules: null,
	'Gen 1': { policy: gen1, alarms: () => [] },
	'Gen 2': { policy: gen1, alarms: () => [], gen2: gen2 as unknown as Gen2Policy }
};

export const all: Encounter[] = [2, 3]
	.flatMap((seed) =>
		encounters(sites(seed, { edge: 1, open: 1, blocked: 0 }), ['still', 'leave', 'peek'])
	)
	.map((e) => ({ ...e, loud: false, armed: false, weak: false }));

/** Hiding places off the machine's spot, metres: near, across town, and off the map either way. */
export const PLACES: readonly Flat[] = [
	{ x: 300, z: 300 },
	{ x: -200, z: 150 },
	{ x: 900, z: -400 },
	{ x: 5000, z: 5000 },
	{ x: -7000, z: -7000 }
];
export const REPLAY_MS = 16000;

export type Body = 'on the ground' | 'in the air' | 'officer' | 'flyer' | 'boss';

/** The same pod, mid-hop, or another foe altogether in its place. */
export function as(body: Body, f: Fight): Fight {
	const { lead } = f;
	const roam = lead.roam!;
	switch (body) {
		case 'on the ground':
			return f;
		case 'in the air':
			return {
				...f,
				lead: {
					...lead,
					position: { ...lead.position, y: lead.position.y + 12 },
					walker: { ...lead.walker!, grounded: false },
					roam: { ...roam, velocity: { ...roam.velocity, y: 20 } }
				}
			};
		case 'officer':
			return { ...f, lead: { ...lead, role: 'officer' } };
		default: {
			const flyer = { ...lead };
			delete (flyer as { walker?: unknown }).walker;
			return {
				...f,
				lead: {
					...flyer,
					position: { ...lead.position, y: ROAM.height.hunt },
					role: body === 'boss' ? 'boss' : 'tactical'
				}
			};
		}
	}
}

/** `losses`, each fight played once a file: every body and move is replayed from the same ones (#2713). */
export const lost = new Map<Experiment | null, Map<Encounter, Fight[]>>();
export function losses(e: Encounter, lab: Experiment | null): Fight[] {
	const by = lost.get(lab) ?? new Map<Encounter, Fight[]>();
	lost.set(lab, by);
	const found = by.get(e) ?? playLosses(e, lab);
	by.set(e, found);
	return found;
}

/** The moments a fight's pod has just lost the machine. */
export function playLosses(e: Encounter, lab: Experiment | null): Fight[] {
	const out: Fight[] = [];
	let blind = 0;
	play(e, begin(e), lab, 30000, {
		tick({ after, sees }) {
			blind = sees ? 0 : blind + 1;
			if (blind === 6 && after.lead.roam!.alert!.state === 'spotted' && out.length < 2)
				out.push(after);
		}
	});
	return out;
}

/**
 * The same loss, a few steps before it stops thinking it has the machine: a pod
 * mid-hop then is still up when its rules take over from its policy.
 */
export function fading(e: Encounter, from: Fight, lab: Experiment | null): Fight {
	const steps: Fight[] = [];
	play(e, from, lab, 8000, {
		quarryAt: () => PLACES[3]!,
		tick: ({ after }) => {
			if (after.lead.roam!.alert!.state === 'spotted') steps.push(after);
		}
	});
	return steps.at(-6) ?? from;
}

/** What it did, step by step, until it gave the machine up; null if it saw it again. */
export function chase(
	e: Encounter,
	from: Fight,
	lab: Experiment | null,
	off: Flat,
	moves: BossTuning | null = null
): string[] | null {
	const { target } = e.site;
	const at = { x: target.x + off.x, z: target.z + off.z };
	const out: string[] = [];
	let seen = false;
	let over = false;
	play(e, from, lab, REPLAY_MS, {
		quarryAt: () => at,
		moves,
		tick({ after, sees, trace }) {
			over ||= after.lead.roam!.alert!.state === 'unaware';
			if (over) return;
			seen ||= sees;
			out.push(`${trace.action} ${JSON.stringify(after.lead)}`);
		}
	});
	return seen ? null : out;
}

/** Lost-contact moments replayed, and those a hiding place changed. */
export function audit(body: Body, lab: Experiment | null): { moments: number; changed: string[] } {
	let moments = 0;
	const changed: string[] = [];
	for (const e of all)
		for (const lost of losses(e, lab)) {
			const from = as(body, body === 'in the air' ? fading(e, lost, lab) : lost);
			const runs = PLACES.map((p) => chase(e, from, lab, p)).filter((r) => r !== null);
			if (runs.length < 2) continue;
			moments++;
			const first = runs[0]!;
			for (const r of runs.slice(1)) {
				const k = first.findIndex((step, n) => step !== r[n]);
				if (k >= 0 || r.length !== first.length) {
					changed.push(`${e.id}: step ${k}, ${first[k]?.split(' ')[0]}`);
					break;
				}
			}
		}
	return { moments, changed };
}
export const inAir: BossTuning = { ...BOSS_MOVES, airMs: [1e9, 1e9] };
export const health = createHealth('leader');
export const hurt = { ...health, left: health.max * 0.45 };

/** Every loss replayed with her own moves; `did` says whether a run shows the move under test. */
export function replay(
	set: (lead: Lead) => Lead,
	moves: BossTuning,
	did: (last: Lead) => boolean,
	late = false
) {
	let shown = 0;
	const changed: string[] = [];
	for (const e of all)
		for (const lost of losses(e, null)) {
			const boss = as('boss', late ? fading(e, lost, null) : lost);
			const from = { ...boss, lead: set(boss.lead) };
			const runs = PLACES.map((p) => chase(e, from, null, p, moves)).filter((r) => r !== null);
			if (runs.length < 2) continue;
			const leads = runs.map((r) => JSON.parse(r.at(-1)!.replace(/^\S+ /, '')) as Lead);
			if (leads.some(did)) shown++;
			const k = runs[0]!.findIndex((step, n) => runs.some((r) => step !== r[n]));
			if (k >= 0 || runs.some((r) => r.length !== runs[0]!.length))
				changed.push(`${e.id}: step ${k}`);
		}
	return { shown, changed };
}

/** A pod under each of these labs' rules, on its feet and mid-hop: a hidden machine changes nothing. */
export function labChecks(names: readonly (keyof typeof LABS)[]) {
	for (const name of names)
		for (const body of ['on the ground', 'in the air'] as const)
			it(`${name}, ${body}: a hidden machine changes nothing it does`, () => {
				const { moments, changed } = audit(body, LABS[name] ?? null);
				expect(moments).toBeGreaterThan(3);
				expect(changed).toEqual([]);
			});
}
