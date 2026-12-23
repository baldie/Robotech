/**
 * Smart, not psychic (#2687): out of its sight and silent, a foe knows where it
 * last saw or heard you and nothing else. One lost-contact moment is replayed
 * with the machine hidden in different places, and the foe must do the same in
 * each until it gives you up. Only its prowl after that (#691) knows roughly
 * where you are, on purpose.
 */
import { describe, expect, it } from 'vitest';
import gen1 from '../../../src/core/guide/regultPolicy.json';
import gen2 from '../../../src/core/guide/regultGen2.candidate.json';
import type { Gen2Policy } from '../../../src/core/guide/regultGen2';
import type { Experiment } from '../../../src/core/guide/regultLab';
import { ROAM } from '../../../src/core/guide/roam';
import {
	begin,
	encounters,
	flat,
	play,
	sites,
	type Encounter,
	type Fight,
	type Flat
} from './encounters';

const LABS: Record<string, Experiment | null> = {
	Rules: null,
	'Gen 1': { policy: gen1, alarms: () => [] },
	'Gen 2': { policy: gen1, alarms: () => [], gen2: gen2 as unknown as Gen2Policy }
};

const all: Encounter[] = [2, 3]
	.flatMap((seed) =>
		encounters(sites(seed, { edge: 1, open: 1, blocked: 0 }), ['still', 'leave', 'peek'])
	)
	.map((e) => ({ ...e, loud: false, armed: false, weak: false }));

/** Hiding places off the machine's spot, metres: near, across town, and off the map either way. */
const PLACES: readonly Flat[] = [
	{ x: 300, z: 300 },
	{ x: -200, z: 150 },
	{ x: 900, z: -400 },
	{ x: 5000, z: 5000 },
	{ x: -7000, z: -7000 }
];
const REPLAY_MS = 16000;

type Body = 'on the ground' | 'in the air' | 'officer' | 'flyer' | 'boss';

/** The same pod, mid-hop, or another foe altogether in its place. */
function as(body: Body, f: Fight): Fight {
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

/** The moments a fight's pod has just lost the machine. */
function losses(e: Encounter, lab: Experiment | null): Fight[] {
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
function fading(e: Encounter, from: Fight, lab: Experiment | null): Fight {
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
function chase(e: Encounter, from: Fight, lab: Experiment | null, off: Flat): string[] | null {
	const { target } = e.site;
	const at = { x: target.x + off.x, z: target.z + off.z };
	const out: string[] = [];
	let seen = false;
	let over = false;
	play(e, from, lab, REPLAY_MS, {
		quarryAt: () => at,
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
function audit(body: Body, lab: Experiment | null): { moments: number; changed: string[] } {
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

describe('A foe that has lost you is not psychic (#2687)', () => {
	for (const [name, lab] of Object.entries(LABS))
		for (const body of ['on the ground', 'in the air'] as const)
			it(`${name}, ${body}: a hidden machine changes nothing it does`, () => {
				const { moments, changed } = audit(body, lab);
				expect(moments).toBeGreaterThan(3);
				expect(changed).toEqual([]);
			});

	for (const body of ['officer', 'flyer', 'boss'] as const)
		it(`${body}: a hidden machine changes nothing it does`, () => {
			const { moments, changed } = audit(body, null);
			expect(moments).toBeGreaterThan(3);
			expect(changed).toEqual([]);
		});

	it('cannot tell which way a hidden machine points', () => {
		let moments = 0;
		for (const e of all)
			for (const from of losses(e, null)) {
				const at = from.lead.roam!.alert!.at!;
				const d = flat(from.lead.position, at);
				const nose = (way: number) => ({
					x: (way * (from.lead.position.x - at.x)) / d,
					y: 0,
					z: (way * (from.lead.position.z - at.z)) / d
				});
				const run = (way: number) =>
					play(e, from, null, 6000, { quarryAt: () => PLACES[3]!, nose: nose(way) }).fight.lead;
				moments++;
				expect(run(1), e.id).toEqual(run(-1));
			}
		expect(moments).toBeGreaterThan(3);
	});

	it('keeps its prowl back toward you once it has given you up (#691)', () => {
		const e = all.find((o) => o.id === '3:open:0:still')!;
		const start = begin(e);
		const calm: Fight = {
			...start,
			lead: {
				...start.lead,
				roam: {
					...start.lead.roam!,
					alert: { ...start.lead.roam!.alert!, state: 'unaware', at: null }
				}
			}
		};
		// Off the edge of the city, so it never comes near enough to see it.
		for (const x of [6000, -6000]) {
			const at = { x: e.site.target.x + x, z: e.site.target.z };
			const { fight } = play(e, calm, null, 30000, { quarryAt: () => at });
			expect(fight.lead.roam!.alert!.state).toBe('unaware');
			expect(flat(fight.lead.position, at)).toBeLessThan(flat(calm.lead.position, at) - 200);
		}
	});
});
