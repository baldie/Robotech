/**
 * Events as one typed list, each with who and where (#2428; multiplayer spec
 * phase 4a item 6), and the page's own feedback keyed on its player's id.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { BodyEvent } from '../body/events';
import { idOf } from '../body/foes';
import { foeEvents } from '../body/report';
import type { Lead } from '../guide/lead';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { startRun, type StartStage } from '../net/start';
import * as onFoot from '../onfoot';
import { applyHit, type Run, type RunInput, type RunStep } from '../run';
import { stepEvents, heardBy, type Told, type ToldEvent, type WorldEvent } from './events';
import { createWorld, joinWorld, seatOf, SOLO, stepSeat } from './world';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules = buildCityRules(
	cityRulesData('?cityseed=5', { seed: 5, lowPower: false, arrival: true }),
	code
);
const start = (...stages: StartStage[]): Run =>
	startRun(rules, { from: 'chase', speed: 150, stages });
const run = start();
const ada = { player: 'ada' };
const v = (x: number, y = 0, z = 0): Vec3 => ({ x, y, z });
const quiet: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
};

/** What a step of Ada's that said `said` tells. */
const told = (said: Partial<RunStep>, was = run): readonly WorldEvent[] =>
	stepEvents('ada', was, { run: was, contact: null, hit: null, ...said }, rules);
const kinds = (events: readonly WorldEvent[]) => events.map((e) => e.kind);
const only = (events: readonly WorldEvent[], kind: string) =>
	events.filter((e) => e.kind === kind) as ToldEvent[];

const step: BodyEvent = { kind: 'step', who: { foe: 3, model: 'regult' }, at: v(9), weight: 1 };
const shot = { to: v(50), travelMs: 40, lands: 'world' } as never;

describe('a step tells one list, each event with who and where (#2428)', () => {
	it('names the player for what they did, at the place it happened', () => {
		const events = told({
			gun: { shots: [shot], from: v(1), muzzle: v(2), events: [] },
			contact: { point: v(3), normal: v(0, 1), impactSpeed: 40 },
			alarm: true
		});
		expect(only(events, 'gun')).toMatchObject([{ who: ada, at: v(2), said: { shots: [shot] } }]);
		expect(only(events, 'contact')).toMatchObject([{ who: ada, at: v(3) }]);
		// No place of its own: where the player is.
		expect(only(events, 'alarm')).toEqual([
			{ kind: 'alarm', who: ada, at: run.craft.position, said: true }
		]);
	});

	it("names nobody for the world's own, still with its place", () => {
		const events = told({
			carBlasts: [{ id: 4, at: v(7) }],
			waves: { rumble: true, breach: null, cleared: null, won: false }
		});
		expect(only(events, 'carBlasts')).toMatchObject([{ who: null, at: v(7) }]);
		expect(only(events, 'waves')).toMatchObject([{ who: null, at: null }]);
	});

	it("carries every foe's events as they are, by the foe's id", () => {
		expect(told({ events: [step] })).toEqual([step]);
	});

	it("tells the player's shield hit apart from a foe's hit", () => {
		const foe: BodyEvent = { ...step, kind: 'hit' } as BodyEvent;
		const hit = { atMs: 0, strength: 1, direction: v(1), down: false } as never;
		const events = told({ hit, events: [foe] });
		expect(kinds(events).sort()).toEqual(['hit', 'shield']);
		expect(only(events, 'shield')).toMatchObject([{ who: ada, said: hit }]);
	});

	it("takes apart what one field says of a player and of the world: the disc, the beacon, the street's jolt", () => {
		const whose = (said: Partial<RunStep>) =>
			(told(said) as ToldEvent[]).map((e) => [e.who, e.said]);
		expect(whose({ cassette: { taken: false, played: false, silenced: true } })).toEqual([
			[null, { taken: false, played: false, silenced: true }]
		]);
		expect(whose({ cassette: { taken: true, played: false, silenced: false } })).toEqual([
			[ada, { taken: true, played: false, silenced: false }]
		]);
		expect(whose({ beacon: { taken: true, landed: [v(5)] } })).toEqual([
			[ada, { taken: true }],
			[null, { landed: [v(5)] }]
		]);
		expect(whose({ street: { lost: 4, pops: [1] } })).toEqual([
			[ada, { lost: 4 }],
			[null, { pops: [1] }]
		]);
	});

	it('tells putting a disc on to the whole world while keeping taking it private (#4392)', () => {
		const played = told({ cassette: { taken: false, played: true, silenced: false } });
		expect(only(played, 'cassette')).toEqual([
			{
				kind: 'cassette',
				who: null,
				at: null,
				said: { taken: false, played: true, silenced: false }
			}
		]);
		expect(heardBy('ada', { run, events: played }).cassette).toEqual({
			taken: false,
			played: true,
			silenced: false
		});
		expect(heardBy('ben', { run, events: played }).cassette).toEqual({
			taken: false,
			played: true,
			silenced: false
		});

		// Taking a disc stays private to the player who picked it up (pickup chime and HUD mark).
		const taken = told({ cassette: { taken: true, played: false, silenced: false } });
		expect(heardBy('ada', { run, events: taken }).cassette).toEqual({
			taken: true,
			played: false,
			silenced: false
		});
		expect(heardBy('ben', { run, events: taken }).cassette).toBeUndefined();
	});
});

describe('what the page worked out from two runs is told, with whose it is (#2428)', () => {
	const from = (was: Partial<Run>, now: Partial<Run>, said: Partial<RunStep> = {}) =>
		stepEvents(
			'ada',
			{ ...run, ...was },
			{ run: { ...run, ...now }, contact: null, hit: null, ...said },
			rules
		) as ToldEvent[];
	const intro = (phase: string, phaseMs = 500) =>
		({ intro: { ...({} as object), phase, phaseMs } }) as unknown as Partial<Run>;

	it('the catapult, and the controls handed over', () => {
		const at = run.craft.position;
		expect(from(intro('deck'), intro('launch'))).toEqual([
			{ kind: 'catapult', who: ada, at, said: true }
		]);
		expect(from(intro('launch'), intro('flight'))).toEqual([
			{ kind: 'controls', who: ada, at, said: true }
		]);
	});

	it("the doors, the SDF-1's alarm and its breach, which is the world's", () => {
		const ended = (phaseMs: number, opened = false) =>
			({
				doors: true,
				mission: { ...run.mission, phase: 'ended', phaseMs, opened }
			}) as Partial<Run>;
		expect(kinds(from(ended(0), ended(60_000)))).toEqual(['doors']);
		expect(kinds(from(intro('deck', 0), intro('deck', 16)))).toEqual(['siren']);
		const breach = from({ mission: { ...run.mission, opened: false } }, ended(0, true));
		expect(breach).toMatchObject([
			{ kind: 'breach', who: null, at: run.mission.ship.breach.center }
		]);
	});

	it('somebody coming in by the doors sounds the alarm for everybody in the world (#3032)', () => {
		const at = (ms: number) => ({ arrival: { ...run.arrival!, ms } });
		const others = { onFoot: [], racks: [], up: true as const };
		expect(from(at(0), at(16))).toMatchObject([{ kind: 'siren', who: ada }]);
		const among = from({ ...at(0), others }, { ...at(16), others });
		expect(among).toMatchObject([{ kind: 'siren', who: null }]);
		expect(heardBy('ben', { run, events: among }).siren).toBe(true);
	});

	it('a Veritech lost is heard by the others: where it was, and nothing else of it (#3032)', () => {
		const lost = told({ death: { hull: true, mia: true } });
		expect(heardBy('ben', { run, events: lost }).fallen).toEqual([run.craft.position]);
		expect(heardBy('ben', { run, events: lost }).death).toBeUndefined();
		expect(heardBy('ada', { run, events: lost }).fallen).toBeUndefined();
		// A hit is no loss, and a pilot shot on foot leaves their Veritech standing.
		for (const death of [
			{ hull: true, mia: false },
			{ hull: false, mia: true }
		])
			expect(heardBy('ben', { run, events: told({ death }) }).fallen).toBeUndefined();
	});

	it('a change of form, and a takeoff', () => {
		const mode = (form: string) => ({ mode: { ...run.mode!, form } }) as Partial<Run>;
		expect(from(mode('fighter'), mode('guardian'))).toMatchObject([
			{ kind: 'form', who: ada, said: { to: 'guardian', tookOff: false } }
		]);
		expect(from(mode('guardian'), mode('fighter'))).toMatchObject([
			{ kind: 'form', who: ada, said: { to: 'fighter', tookOff: true } }
		]);
	});

	it('what a pickup raised comes with the pickup', () => {
		const m = run.meters!;
		const more = { meters: { ...m, gun: { ...m.gun, max: m.gun.max + 2 } } };
		const collected = [{ id: 'a', kind: 'doll', at: v(4) }] as never;
		expect(from({}, more, { collected })).toMatchObject([
			{ kind: 'collected', who: ada, at: v(4) },
			{ kind: 'gains', who: ada, said: { shield: 0, missiles: 0, gun: 2 } }
		]);
	});
});

describe("a page answers its own player's events, never a teammate's (#2428)", () => {
	const by = (player: string): ToldEvent => ({
		kind: 'alarm',
		who: { player },
		at: v(0),
		said: true
	});
	const world: ToldEvent = { kind: 'carBlasts', who: null, at: v(7), said: [{ id: 4, at: v(7) }] };
	const both: Told<Run> = { run, events: [by('ben'), world, step] };

	it("hears the world and the foes, and its own; a teammate's is not its feedback", () => {
		const ben = heardBy('ben', both);
		expect(ben).toMatchObject({ alarm: true, carBlasts: world.said, events: [step] });
		const mine = heardBy('ada', both);
		expect(mine.alarm).toBeUndefined();
		expect(mine).toMatchObject({ carBlasts: world.said, events: [step] });
	});

	it('hears back everything its own step said', () => {
		const said: Partial<RunStep> = {
			gun: { shots: [shot], from: v(1), events: ['killed'] },
			cassette: { taken: true, played: false, silenced: true },
			beacon: { planted: true, landed: [v(5)], events: ['killed'] },
			street: { lost: 4, pops: [1] },
			events: [step]
		};
		expect(heardBy('ada', { run, events: told(said) })).toEqual({
			run,
			contact: null,
			hit: null,
			...said
		});
	});

	it("puts two of the world's of one kind together: neither is lost", () => {
		const other: ToldEvent = { ...world, said: [{ id: 5, at: v(8) }] } as ToldEvent;
		expect(heardBy('ada', { run, events: [world, other] }).carBlasts).toEqual([
			{ id: 4, at: v(7) },
			{ id: 5, at: v(8) }
		]);
	});
});

describe('a step in the world tells its player (#2428)', () => {
	it('names whoever was stepped', () => {
		const lifted: Run = { ...run, mode: { ...run.mode!, form: 'fighter' } };
		const world = joinWorld(createWorld(lifted, 'ada'), 'ben', lifted);
		const input: RunInput = { ...quiet, transform: () => true };
		for (const id of ['ada', 'ben'])
			expect(only(stepSeat(world, id, input, rules).events, 'form')).toMatchObject([
				{ who: { player: id }, said: { to: 'guardian' } }
			]);
	});

	it("knows whose run it is; a player alone's says nothing, as ever", () => {
		const world = joinWorld(createWorld(run, SOLO), 'ben', run);
		expect(seatOf(world, 'ben').you).toBe('ben');
		expect('you' in seatOf(world, SOLO)).toBe(false);
	});
});

describe('kill credit: the last player to hurt a foe (#2428)', () => {
	const lead = run.lead!;
	const victim = { kind: 'foe', id: idOf(lead, 0) } as const;
	const hit = (from: Run, by?: string, damage = 1) =>
		applyHit(from, { victim, damage, ...(by ? { by } : {}) }, rules).run;

	it('a foe remembers who hurt it last, whatever else hits it', () => {
		const first = hit(run, 'ada');
		expect(first.lead!.hitBy).toBe('ada');
		expect(hit(first, 'ben').lead!.hitBy).toBe('ben');
		expect(hit(first).lead!.hitBy).toBe('ada');
		expect(hit(first, 'ben', 0).lead!.hitBy).toBe('ada');
	});

	it('its going down says whose kill it is, and a blow on the wreck takes it from nobody', () => {
		const dead = hit(hit(run, 'ada'), 'ben', 1e6);
		const after = hit(dead, 'ada').lead!;
		const events = foeEvents(lead, after, 0, rules.pods, STEP_MS);
		expect(events.find((e) => e.kind === 'down')).toMatchObject({ by: 'ben' });
	});

	it("a thrown foe's slam is the thrower's, whoever's step it lands in", () => {
		const at = lead.position;
		const flight = { phase: 'flying', from: at, to: at, ms: 1e6, wall: false, by: 'ada' } as const;
		const thrown: Lead = { ...lead, roam: lead.roam ?? null, grappled: flight };
		const world = joinWorld(createWorld({ ...run, lead: thrown }, 'ada'), 'ben', run);
		const { world: after } = stepSeat(world, 'ben', quiet, rules);
		expect(after.lead!.hitBy).toBe('ada');
	});
});

describe('every death of a pilot goes through the one damage path (#2428)', () => {
	it('a blow that goes through finds the pilot in the car, and says what came down on them', () => {
		const driving = start({ kind: 'drive', dying: false });
		const struck = applyHit(
			driving,
			{ victim: { kind: 'pilot' }, damage: 1, through: true, building: 12 },
			rules
		).run;
		expect(struck.drive!.health).toBe(driving.drive!.health);
		expect(struck.death.mia).toMatchObject({ afoot: true, building: 12 });
	});

	it('nothing but `applyHit` kills a pilot', () => {
		const root = join(import.meta.dirname, '..');
		const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(
			(f) => f.endsWith('.ts') && !f.endsWith('.test.ts')
		);
		const calls = files.flatMap((f) =>
			[...readFileSync(join(root, f), 'utf8').matchAll(/(?<!function )\bpilotKilled\(/g)].map(() =>
				f.replaceAll('\\', '/')
			)
		);
		expect(calls).toEqual(['run.ts']);
	});
});

describe('the other players are heard from where they are (#3034)', () => {
	const by = (who: string, said: Partial<RunStep>) =>
		stepEvents(who, run, { run, contact: null, hit: null, ...said }, rules);
	const hears = (me: string, events: readonly WorldEvent[], over: Partial<Run> = {}) =>
		heardBy(me, { run: { ...run, ...over }, events } as Told);
	const fired = { gun: { shots: [shot], from: v(1), muzzle: v(2), events: [] } };
	const foot = { exited: false, boarded: false, footfall: true };

	it('their guns and their feet, each at its place, by whose they are', () => {
		const events = [
			...by('ben', { ...fired, guardian: { footfall: true, landed: null } }),
			...by('cal', { foot }),
			...by('dee', { guardian: { footfall: false, landed: 9 } })
		];
		const at = run.craft.position;
		expect(hears('ada', events).mates).toEqual([
			{ kind: 'step', who: 'ben', at },
			{ kind: 'gun', who: 'ben', at: v(2) },
			{ kind: 'foot', who: 'cal', at },
			{ kind: 'landed', who: 'dee', at }
		]);
		// Not this page's own, which it hears as ever.
		const mine = hears('ben', events);
		expect(mine.gun).toBeDefined();
		expect(mine.mates!.map((m) => m.who)).toEqual(['cal', 'dee']);
	});

	it('nothing of one down in a hangar reaches the street, nor the street one down there', () => {
		const events = by('ben', fired);
		const players = { ben: { hangar: 0 } } as never;
		expect(hears('ada', events).mates).toHaveLength(1);
		expect(hears('ada', events, { players } as never).mates).toBeUndefined();
		const below = { spacy: { inside: true, hangar: 0 } } as never;
		expect(hears('ada', events, below).mates).toBeUndefined();
	});
});
