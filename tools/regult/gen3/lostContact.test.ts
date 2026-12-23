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
import { createHealth } from '../../../src/core/combat/damage';
import {
	BOSS_MOVES,
	createBoss,
	stepBoss,
	type BossTuning
} from '../../../src/core/foes/bossMoves';
import type { Gen2Policy } from '../../../src/core/guide/regultGen2';
import type { Experiment } from '../../../src/core/guide/regultLab';
import { createAlert } from '../../../src/core/guide/alert';
import type { Lead } from '../../../src/core/guide/lead';
import { ROAM } from '../../../src/core/guide/roam';
import { STEP_MS } from '../../../src/core/loop';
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

/** `losses`, each fight played once a file: every body and move is replayed from the same ones (#2713). */
const lost = new Map<Experiment | null, Map<Encounter, Fight[]>>();
function losses(e: Encounter, lab: Experiment | null): Fight[] {
	const by = lost.get(lab) ?? new Map<Encounter, Fight[]>();
	lost.set(lab, by);
	const found = by.get(e) ?? playLosses(e, lab);
	by.set(e, found);
	return found;
}

/** The moments a fight's pod has just lost the machine. */
function playLosses(e: Encounter, lab: Experiment | null): Fight[] {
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
function chase(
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

/**
 * The boss's own moves (#2695, core/foes/bossMoves) go by the same rule: her
 * swarm and her feet aim at where she last had you.
 */
describe('The boss’s swarm and feet are not psychic (#2695)', () => {
	const inAir: BossTuning = { ...BOSS_MOVES, airMs: [1e9, 1e9] };
	const health = createHealth('leader');
	const hurt = { ...health, left: health.max * 0.45 };

	/** Every loss replayed with her own moves; `did` says whether a run shows the move under test. */
	function replay(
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

	it('her swarm locks, backs away and lands the same wherever the machine hides', () => {
		const { shown, changed } = replay(
			(lead) => ({ ...lead, health: hurt, boss: createBoss(1, 0, inAir) }),
			inAir,
			(last) => last.boss!.salvos > 0
		);
		expect(changed).toEqual([]);
		expect(shown).toBeGreaterThan(3);
	});

	it('a lock she began before she lost you fires where she last had you', () => {
		const { shown, changed } = replay(
			(lead) => ({
				...lead,
				health: hurt,
				boss: {
					...createBoss(1, 0, inAir),
					bay: 'lock',
					bayMs: BOSS_MOVES.lockMs,
					locks: 1,
					lockedAt: lead.roam!.alert!.at
				}
			}),
			inAir,
			(last) => last.boss!.salvos > 0,
			true
		);
		expect(changed).toEqual([]);
		expect(shown).toBeGreaterThan(3);
	});

	it('her feet land, walk and hold the same wherever the machine hides', () => {
		const { shown, changed } = replay(
			(lead) => ({ ...lead, health, boss: { ...createBoss(1), feetMs: 200 } }),
			BOSS_MOVES,
			(last) => last.boss!.stride > 0
		);
		expect(changed).toEqual([]);
		expect(shown).toBeGreaterThan(3);
	});

	describe('with no lead at all', () => {
		const e = all.find((o) => o.id === '3:open:0:still')!;
		const { world } = e.site;
		const start = as('boss', begin(e)).lead;
		// Over an intersection near the middle of the city, so there is street to walk every way.
		const mid = {
			x: world.xs[Math.floor(world.xs.length / 2)]!,
			y: ROAM.height.hunt,
			z: world.zs[Math.floor(world.zs.length / 2)]!
		};
		const calm: Lead = {
			...start,
			position: mid,
			before: mid,
			health: hurt,
			roam: { ...start.roam!, alert: createAlert() },
			boss: { ...createBoss(1), feetMs: 200 }
		};
		/** Her own moves alone, `off` from the machine, for `ms`. */
		const run = (off: Flat, ms = 9000) => {
			const position = { x: mid.x + off.x, y: 11, z: mid.z + off.z };
			let lead = calm;
			for (let t = 0; t < ms; t += STEP_MS)
				lead = stepBoss(
					lead,
					{ lead: { ...lead, before: lead.position }, shots: [], blasts: [] },
					{ position, afoot: false, forward: null },
					world,
					BOSS_MOVES,
					STEP_MS
				).lead;
			return lead;
		};

		it('does not walk to a machine hidden near her, nor lock on it', () => {
			const lead = run({ x: 0, z: 400 });
			expect(lead).toEqual(run({ x: 0, z: -400 }));
			expect(lead).toEqual(run({ x: 400, z: 0 }));
			expect(lead.boss!.feet).toBe('air');
			expect(lead.boss!.locks).toBe(0);
		});

		it('keeps her walk back toward you when you are far off, as her prowl does (#691)', () => {
			for (const z of [800, -800]) {
				const { boss, position } = run({ x: 0, z });
				expect(boss!.stride).toBeGreaterThan(0);
				expect(Math.sign(position.z - mid.z)).toBe(Math.sign(z));
				expect(boss!.locks).toBe(0);
			}
		});
	});
});
