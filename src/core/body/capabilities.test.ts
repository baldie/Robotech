import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { createHealth, type Health } from '../combat/damage';
import { FOE_SHIELDS } from '../combat/foeShield';
import { FOE_LOOKS, FOE_MODELS, PODS, type FoeModelId, type PodTuning } from '../foes/pods';
import { createAlert, type Awareness } from '../guide/alert';
import type { Lead, Walker } from '../guide/lead';
import type { Roam } from '../guide/roam';
import { createTactic, type Tactic } from '../guide/tactics';
import { STEP_MS } from '../loop';
import { createBoss } from '../foes/bossMoves';
import type { Role } from '../waves/waves';
import {
	BODY_EVENT_KINDS,
	dispatch,
	stings,
	type BodyEvent,
	type BodyEventKind,
	type BodyHandlers
} from './events';
import { allFoes, mapFoes, withFoe } from './foes';
import { gaitStep, strideFall } from './gait';
import { hurt } from './hurt';
import { fireEvent, reportBodies } from './report';
import {
	cockpitShake,
	STOMP,
	stompCracks,
	stompGlass,
	stompLoud,
	stompShake,
	type Stomp
} from './stomp';

/** Every model, once: an exhaustive Record, so a new model is in every check below. */
const MODELS = Object.keys(FOE_LOOKS) as FoeModelId[];
/** The role that wears each model with the pods on. */
const ROLE_OF = {
	// The power armour (`?pods=off`) is worn by the boss role here, to cover its model.
	queadluun: 'boss',
	// The Male Power Armor (#2047) is a look over a tactical pod's slot.
	battlesuit: 'tactical',
	...Object.fromEntries((Object.keys(FOE_MODELS) as Role[]).map((role) => [FOE_MODELS[role], role]))
} as Record<FoeModelId, Role>;
/** The look a model is worn as over its role's (#2047), if it is one. */
const LOOK_OF: Partial<Record<FoeModelId, Partial<Lead>>> = { battlesuit: { look: 'battlesuit' } };
/** The pods the power armour is worn under: the boss slot given to it. */
const ARMOUR: PodTuning = { ...PODS, models: { ...FOE_MODELS, boss: 'queadluun' } };
const podsOf = (id: FoeModelId): PodTuning => (id === 'queadluun' ? ARMOUR : PODS);
/** The pods the checks below run under: each model's own, set before its checks. */
let pods: PodTuning = PODS;
/** Both slots a foe can hold: the wave's lead, and an escort. */
const SLOTS = { lead: 0, escort: 2 } as const;

const origin = { x: 0, y: 0, z: 0 };

function foe(model: FoeModelId, over: Partial<Lead> = {}): Lead {
	const stand = FOE_LOOKS[model].stand ?? 0;
	const at = { x: 10, y: stand, z: 20 };
	return {
		travelled: 0,
		position: at,
		before: at,
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		moving: false,
		health: createHealth('heavy'),
		role: ROLE_OF[model],
		...LOOK_OF[model],
		...over
	};
}

const legs = (over: Partial<Walker> = {}): Walker => ({
	stand: 13,
	grounded: true,
	stride: 0,
	hopMs: 9000,
	...over
});

const alerted = (state: Awareness) => ({ alert: { ...createAlert(), state } }) as Roam;

/** A run holding `f` in `slot`: the lead, or the second escort. */
function holder(f: Lead, slot: number) {
	const filler = foe('regult');
	if (slot === 0) return { lead: f, waves: { escorts: [filler] } };
	const escorts = [filler, filler, filler];
	escorts[slot - 1] = f;
	return { lead: filler, waves: { escorts } };
}

const report = (was: Lead, now: Lead, slot: number) =>
	reportBodies(holder(was, slot), holder(now, slot), pods, STEP_MS).filter(
		(e) => e.who.foe === slot
	);
const kinds = (events: readonly BodyEvent[]) => events.map((e) => e.kind);

describe('every foe reports what it does (#971 S4)', () => {
	it('every model declares its weight, thrusters, voice, sting and wound smoke', () => {
		for (const id of MODELS) {
			const m = FOE_LOOKS[id];
			expect(m.weight, id).toBeGreaterThan(0);
			expect(typeof m.thrusters, id).toBe('boolean');
			expect(m.voice.engine, id).toBeGreaterThan(0);
			expect(m.voice.walking, id).toBeGreaterThanOrEqual(0);
			expect(m.voice.walking, id).toBeLessThanOrEqual(1);
			expect(m.sting === null || m.sting === 'heard' || m.sting === 'spotted', id).toBe(true);
			expect(m.woundSmoke === null || m.woundSmoke > 0, id).toBe(true);
		}
	});

	for (const id of MODELS)
		describe(id, () => {
			beforeEach(() => {
				pods = podsOf(id);
			});
			for (const [slotName, slot] of Object.entries(SLOTS)) {
				const tag = `${id} as the ${slotName}`;
				const walks = FOE_LOOKS[id].stand !== null;

				it(`${tag}: ${walks ? 'a stride crossed is one step, a landing one land' : 'no footfalls: it flies'}`, () => {
					const was = foe(id, { walker: walks ? legs({ stride: 8.9 }) : null });
					const stepped = foe(id, { walker: walks ? legs({ stride: 9.2 }) : null });
					const ev = report(was, stepped, slot);
					if (!walks) {
						expect(ev).toEqual([]);
						return;
					}
					expect(kinds(ev)).toEqual(['step']);
					expect(ev[0]).toMatchObject({
						who: { foe: slot, model: id },
						weight: FOE_LOOKS[id].weight
					});
					// Down from a hop, falling at 26 m/s.
					const up = foe(id, {
						walker: legs({ grounded: false }),
						position: { x: 10, y: 20, z: 20 },
						roam: { velocity: { x: 0, y: -26, z: 0 } } as Roam
					});
					const land = report(up, foe(id, { walker: legs() }), slot);
					expect(kinds(land)).toEqual(['land']);
					expect(land[0]!.kind === 'land' && land[0]!.speed).toBeGreaterThanOrEqual(26);
				});

				it(`${tag}: a hit, smoking once at half, down exactly once at zero`, () => {
					const fresh = foe(id);
					const max = fresh.health.max;
					const at = (left: number): Lead => ({ ...fresh, health: { max, left } as Health });
					expect(kinds(report(at(max), at(max - 1), slot))).toEqual(['hit']);
					expect(kinds(report(at(max), at(max / 2), slot))).toEqual(['hit', 'smoking']);
					expect(kinds(report(at(max / 2), at(max / 2 - 1), slot))).toEqual(['hit']);
					expect(kinds(report(at(1), at(0), slot))).toEqual(['hit', 'down']);
					// Already down: nothing more.
					expect(report(at(0), at(-1), slot)).toEqual([]);
					expect(report(at(max), at(max), slot)).toEqual([]);
				});

				it(`${tag}: a shield carved out of its health is no hit; a hit through it is`, () => {
					const fresh = foe(id);
					const shot = hurt(fresh, 1, 0.5, {
						shields: FOE_SHIELDS,
						pods,
						from: origin,
						atMs: 0
					});
					// The first round arms the shield and the shield takes it.
					expect(shot.lead.health.max).toBeLessThan(fresh.health.max);
					expect(report(fresh, shot.lead, slot)).toEqual([]);
					const bare = hurt(fresh, 1, 0.5, { shields: null, pods, from: origin, atMs: 0 });
					expect(kinds(report(fresh, bare.lead, slot))).toEqual(['hit']);
				});

				it(`${tag}: an alert up a state, with its level; none for one down`, () => {
					const a = (s: Awareness) => foe(id, { roam: alerted(s) });
					expect(report(a('unaware'), a('heard'), slot)).toMatchObject([
						{ kind: 'alert', level: 'heard', who: { foe: slot } }
					]);
					// Spotting you, it calls to the others (#1257).
					expect(report(a('heard'), a('spotted'), slot)).toMatchObject([
						{ kind: 'alert', level: 'spotted' },
						{ kind: 'call', why: 'spotted', who: { foe: slot } }
					]);
					expect(report(a('unaware'), a('spotted'), slot)).toMatchObject([
						{ kind: 'alert', level: 'spotted' },
						{ kind: 'call', why: 'spotted' }
					]);
					expect(report(a('spotted'), a('heard'), slot)).toEqual([]);
					// Its model plays the sting on it.
					expect(stings(FOE_LOOKS[id].sting, 'spotted')).toBe(FOE_LOOKS[id].sting !== null);
				});

				it(`${tag}: a callout going out and a sweep laid out are calls (#1257)`, () => {
					const t = (over: Partial<Tactic>) =>
						foe(id, {
							roam: { ...alerted('heard'), tactic: { ...createTactic(), ...over } } as Roam
						});
					expect(report(t({ sinceCall: 400 }), t({ sinceCall: 0 }), slot)).toMatchObject([
						{ kind: 'call', why: 'callout', who: { foe: slot, model: id } }
					]);
					expect(report(t({ sinceCall: 400 }), t({ sinceCall: 416 }), slot)).toEqual([]);
					const at = { x: 40, y: 0, z: 60 };
					expect(report(t({}), t({ swept: at }), slot)).toMatchObject([
						{ kind: 'call', why: 'sweep' }
					]);
					expect(report(t({ swept: at }), t({ swept: { ...at } }), slot)).toEqual([]);
					// A foe going down calls to no one.
					const down = t({ sinceCall: 0 });
					expect(
						kinds(
							report(t({ sinceCall: 400 }), { ...down, health: { ...down.health, left: 0 } }, slot)
						)
					).toEqual(['hit', 'down']);
				});

				it(`${tag}: its fire is its own`, () => {
					expect(fireEvent(foe(id), slot, pods)).toMatchObject({
						kind: 'fire',
						who: { foe: slot, model: id }
					});
				});
			}
		});

	it('every kind of event is made by some check above and has a handler', () => {
		const seen = new Set<BodyEventKind>();
		const handlers = Object.fromEntries(
			(Object.keys(BODY_EVENT_KINDS) as BodyEventKind[]).map((k) => [k, () => seen.add(k)])
		) as unknown as BodyHandlers;
		const f = foe('regult');
		const up = foe('regult', {
			walker: legs({ grounded: false }),
			roam: { velocity: { x: 0, y: -20, z: 0 } } as Roam
		});
		const events: BodyEvent[] = [
			...report(
				foe('regult', { walker: legs({ stride: 8.9 }) }),
				foe('regult', { walker: legs({ stride: 9.1 }) }),
				0
			),
			...report(up, foe('regult', { walker: legs() }), 0),
			...report(f, { ...f, health: { ...f.health, left: f.health.max / 2 } }, 0),
			...report(f, { ...f, health: { ...f.health, left: 0 } }, 0),
			...report(
				foe('regult', { roam: alerted('unaware') }),
				foe('regult', { roam: alerted('spotted') }),
				0
			),
			// The boss's lock, then its salvo (#1395), read off its bay.
			...report(
				{ ...f, boss: createBoss(1) },
				{ ...f, boss: { ...createBoss(1), bay: 'lock', locks: 1, lockedAt: f.position } },
				0
			),
			...report(
				{ ...f, boss: { ...createBoss(1), locks: 1 } },
				{ ...f, boss: { ...createBoss(1), bay: 'away', locks: 1, salvos: 1 } },
				0
			),
			fireEvent(f, 0, PODS)
		];
		dispatch(events, handlers);
		expect([...seen].sort()).toEqual((Object.keys(BODY_EVENT_KINDS) as BodyEventKind[]).sort());
	});
});

describe('gaitStep: the only footfall source', () => {
	it('reads the legs alone: a stride, a landing, or nothing in the air or for a flier', () => {
		expect(strideFall(legs({ stride: 8 }), legs({ stride: 9.5 }))).toBe('step');
		expect(strideFall(legs({ stride: 1 }), legs({ stride: 2 }))).toBeNull();
		expect(strideFall(legs({ grounded: false }), legs())).toBe('land');
		expect(strideFall(legs(), legs({ grounded: false }))).toBeNull();
		expect(strideFall(null, legs())).toBeNull();
		expect(gaitStep(foe('queadluun'), foe('queadluun'), STEP_MS)).toBeNull();
	});

	it('no other module counts a stride into a footfall', () => {
		for (const file of [
			'../run.ts',
			'../guide/roam.ts',
			'../mind/regult.ts',
			'../mind/learned.ts'
		]) {
			const src = readFileSync(new URL(file, import.meta.url), 'utf8');
			expect(src, file).not.toMatch(/\.stepped\b|stepped\??: '|stepped\??: Moved/);
			expect(src, file).not.toMatch(/Math\.floor\([^)]*stride[^)]*\/\s*(GAIT\.stride|STRIDE)/);
		}
	});
});

describe('hurt: the only change to a foe health', () => {
	it('run.ts lowers a foe health only through hurt, under applyHit', () => {
		const src = readFileSync(new URL('../run.ts', import.meta.url), 'utf8');
		expect(src).not.toMatch(/shootLead\(|shootShielded\(|hitTarget\(/);
		expect(src.match(/\bhurt\(/g)).toHaveLength(1);
	});
});

describe('allFoes: the one foe list', () => {
	it('lists the lead, then the escorts; withFoe and mapFoes write back by the same index', () => {
		const [a, b, c] = [foe('regult'), foe('glaug'), foe('queadluun')];
		const run = { lead: a, waves: { escorts: [b, c] } };
		expect(allFoes(run)).toEqual([a, b, c]);
		expect(allFoes({ lead: null })).toEqual([null]);
		expect(allFoes(withFoe(run, 2, a))).toEqual([a, b, a]);
		expect(allFoes(withFoe(run, 0, c))).toEqual([c, b, c]);
		expect(mapFoes(run, (f) => f)).toBe(run);
		expect(allFoes(mapFoes(run, (f, k) => (k === 1 ? c : f)))).toEqual([a, c, c]);
	});

	it('no hand-built foe arrays are left in run.ts or main.ts', () => {
		for (const file of ['../run.ts', '../../main.ts']) {
			const src = readFileSync(new URL(file, import.meta.url), 'utf8');
			expect(src, file).not.toMatch(/\[\s*run\.lead\s*,\s*\.\.\./);
		}
	});
});

describe('stomps: by weight and speed, never by kind', () => {
	const step = (model: FoeModelId): Stomp => ({
		kind: 'step',
		who: { foe: 0, model },
		at: { x: 0, y: 0, z: 0 },
		weight: FOE_LOOKS[model].weight
	});
	const land = (model: FoeModelId, speed: number): Stomp => ({
		...step(model),
		kind: 'land',
		speed
	});
	const ear = { x: 20, y: 0, z: 0 };

	for (const id of MODELS)
		it(`${id}: a landing is louder and shakes harder than a step; a step breaks no glass, cracks nothing, never kicks the cockpit`, () => {
			expect(stompLoud(land(id, 26))).toBeGreaterThan(stompLoud(step(id)));
			expect(stompLoud(land(id, 99))).toBeLessThanOrEqual(STOMP.loudest);
			expect(stompShake(ear, land(id, 26))).toBeGreaterThan(stompShake(ear, step(id)));
			expect(stompGlass(step(id))).toBe(0);
			expect(stompCracks(step(id))).toBe(false);
			expect(cockpitShake(ear, step(id))).toBe(0);
			expect(cockpitShake(ear, land(id, 26))).toBeGreaterThan(0);
		});

	it('a Regult step sounds and shakes as before; a Glaug hop cracks the street, a Regult hop does not, its drop does', () => {
		expect(stompLoud(step('regult'))).toBe(1);
		expect(stompCracks(land('glaug', 26))).toBe(true);
		expect(stompCracks(land('regult', 26))).toBe(false);
		expect(stompCracks(land('regult', 50))).toBe(true);
		expect(stompGlass(land('glaug', 26))).toBeGreaterThan(stompGlass(land('regult', 26)));
	});
});
