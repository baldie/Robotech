/**
 * Every player of a world on one tick (#2429; multiplayer spec section 10,
 * phase 4a item 7), on a real city's rules: the world moves once whoever is
 * in it, each player as they would alone, and nobody's death, card or cutscene
 * stops anybody else. The golden (core/golden) steps its scripts through the
 * same `stepWorld`, with one player.
 */
import { describe, expect, it } from 'vitest';
import { allFoes } from '../body/foes';
import { placeFoes } from '../body/placeFoes';
import { startCard } from '../biomeCard/card';
import { RUIN } from '../city/ruin';
import type { Ruined } from '../city/ruinSim';
import { NO_TEARS } from '../city/reliefRuin';
import { citySim } from '../city/simCity';
import type { MovedCar } from '../drive';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode, type InputRecord } from '../net';
import { createLatches, handsOnly, latch, replayInput } from '../net/input';
import { record } from '../net/mp/script.checks';
import { startRun, type StartStage } from '../net/start';
import * as onFoot from '../onfoot';
import {
	collectProtoculture,
	stepPlayer,
	stepReads,
	stepRun,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import { fingerprint } from '../world/fingerprint';
import { stepEvents, heardBy, type ToldEvent, type WorldEvent } from './events';
import {
	createWorld,
	joinWorld,
	machineOf,
	seatOf,
	SOLO,
	stepWorld,
	type World,
	type WorldStep
} from './world';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const dataOf = (arrival: boolean, search = '') =>
	cityRulesData(`?cityseed=5${search}`, { seed: 5, lowPower: false, arrival });
/** The one city every set of rules here stands in: neither switch lays it out differently (#2713). */
const sim = citySim('?cityseed=5', 5, { lowPower: false, graze: dataOf(true).graze });
const city = (arrival: boolean, search = '') =>
	buildCityRules(dataOf(arrival, search), code, { sim });
const rules = city(true);
/** The same city with nobody in it to fight. */
const calm = city(false);
/** ...and one where nobody dies, so a player alone never stops the world. */
const deathless = city(true, '&death=off');
const start = (r: RunRules, ...stages: StartStage[]): Run =>
	startRun(r, { from: 'chase', speed: 150, stages });

/** Hands off everything but what `over` says. */
const hands = (over: Partial<RunInput> = {}): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
	exit: () => false,
	foot: () => onFoot.STAND_STILL,
	...over
});
const walking = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) });
const use = hands({ exit: () => true });

type Inputs = Record<string, RunInput>;

/** `n` ticks, everybody's hands as `inputs` has them (by tick, if asked). */
function go(world: World, n: number, inputs: Inputs | ((t: number) => Inputs), r = rules) {
	const steps: WorldStep[] = [];
	for (let t = 0; t < n; t++) {
		const out = stepWorld(world, typeof inputs === 'function' ? inputs(t) : inputs, r);
		world = out.world;
		steps.push(out);
	}
	return { world, steps, events: steps.flatMap((s) => s.events) };
}

const two = (ada: Run, ben: Run): World => joinWorld(createWorld(ada, 'ada'), 'ben', ben);
const kinds = (events: readonly WorldEvent[], kind: string) =>
	events.filter((e) => e.kind === kind) as ToldEvent[];

/** What is `id`'s own: the player, and their Veritech whatever number it has. */
function own(world: World, id: string) {
	return { player: world.players[id], machine: { ...machineOf(world, id), id: 0 } };
}
/** `own`, by whichever name the world gave its owner. */
const named = (o: ReturnType<typeof own>) =>
	JSON.parse(JSON.stringify(o).replaceAll(/"(ada|ben|solo)"/g, '"me"')) as unknown;
/** Everything that is nobody's own. */
function shared(world: World) {
	const { players, machines, machineSerial, tramHolds = [0, 0], ...rest } = world;
	return Object.keys(players).length && machines && machineSerial ? { ...rest, tramHolds } : null;
}

/** On foot beside a parked Veritech, whole and empty-handed. */
function afoot(r: RunRules): Run {
	const run = start(r, { kind: 'repair', pose: 'craft', out: null });
	return {
		...run,
		repair: { toolkit: false, heldMs: 0, rack: null },
		death: { hits: 0, hitAt: null, mia: null }
	};
}

describe('stepWorld with one player is the step they always had (#2429)', () => {
	it.each<[string, StartStage[]]>([
		['the chase', []],
		['a car driven', [{ kind: 'drive', dying: false }]],
		['the strike', [{ kind: 'beacon', pose: 'strike', fireIn: 1, shot: 'hatch' }]],
		['a tram', [{ kind: 'tram', pose: 'inside' }]]
	])('%s', (_, stages) => {
		let alone = start(rules, ...stages);
		let world = createWorld(alone);
		for (let t = 0; t < 40; t++) {
			alone = stepRun(alone, walking, rules).run;
			const out = stepWorld(world, { [SOLO]: walking }, rules);
			world = out.world;
			expect(out.steps[SOLO]?.run).toEqual(alone);
			expect(seatOf(world, SOLO)).toEqual(alone);
		}
	});
});

describe('two players on one tick (#2429)', () => {
	it.each<[string, () => [Run, Run], Inputs]>([
		[
			'one flying, one walking',
			() => [start(calm), afoot(calm)],
			{ ada: hands({ fire: () => true }), ben: walking }
		],
		[
			'one driving, one riding a tram',
			() => [
				start(calm, { kind: 'drive', dying: false }),
				start(calm, { kind: 'tram', pose: 'inside' })
			],
			{ ada: walking, ben: hands() }
		],
		[
			'both riding one tram, one of them walking about in it',
			() => [
				start(calm, { kind: 'tram', pose: 'inside' }),
				start(calm, { kind: 'tram', pose: 'inside' })
			],
			{ ada: hands(), ben: hands({ foot: () => ({ ...onFoot.STAND_STILL, turn: 0.01 }) }) }
		]
	])('each moves as they would alone: %s', (_, runs, inputs) => {
		const [ada, ben] = runs();
		const both = go(two(ada, ben), 90, inputs, calm).world;
		const a = go(createWorld(ada, 'ada'), 90, inputs, calm).world;
		const b = go(createWorld(ben, 'ben'), 90, inputs, calm).world;
		expect(both.clock).toBeCloseTo(ada.clock + 90 * STEP_MS, 6);
		expect(named(own(both, 'ada'))).toEqual(named(own(a, 'ada')));
		expect(named(own(both, 'ben'))).toEqual(named(own(b, 'ben')));
	});

	it.each<[string, StartStage[], number]>([
		['the chase, its foe loose', [{ kind: 'song' }], 120],
		[
			'the strike, from its walk to its rounds landing',
			[{ kind: 'beacon', pose: 'strike', fireIn: 1, shot: 'hatch' }],
			240
		],
		['a car driven through the street', [{ kind: 'drive', dying: false }], 90]
	])('the world moves once, not once a player: %s', (_, stages, ticks) => {
		const ada = start(deathless, ...stages);
		const inputs = { ada: walking, ben: hands() };
		const alone = go(createWorld(ada, 'ada'), ticks, inputs, deathless);
		const both = go(two(ada, afoot(deathless)), ticks, inputs, deathless);
		expect(both.world.clock).toBeGreaterThan(ada.clock);
		expect(shared(both.world)).toEqual(shared(alone.world));
		// Its rounds did land.
		const strike = both.world.beacon?.strike;
		if (strike) expect(strike.landed).toBeGreaterThan(0);
		// Told once too: every event of the world's and of the foes is in one player's step.
		const others = (events: readonly WorldEvent[]) =>
			events.filter((e) => !e.who || 'foe' in e.who).map((e) => e.kind);
		expect(others(both.events)).toEqual(others(alone.events));
	});

	it('a shoved car skids on once a tick', () => {
		const run = start(calm, { kind: 'drive', dying: false });
		const other = calm.drive!.cars.find((c) => c.id !== run.drive!.id)!;
		const { id, x, y, z, heading } = other;
		const shoved: MovedCar = { id, x, y, z, heading, health: 9, dead: false, vx: 0, vz: 4 };
		const ada: Run = { ...run, drive: null, cars: [shoved] };
		const inputs = { ada: hands(), ben: hands() };
		const alone = go(createWorld(ada, 'ada'), 10, inputs, calm).world;
		const both = go(two(ada, afoot(calm)), 10, inputs, calm).world;
		const car = (w: World) => w.cars!.find((c) => c.id === id)!;
		expect(car(both).z).not.toBe(z);
		expect(car(both)).toEqual(car(alone));
	});

	it('says who did what: one list, with everybody in it', () => {
		const run = start(calm);
		const flown: Run = { ...run, mode: { ...run.mode!, form: 'fighter' } };
		const press = hands({ transform: () => true });
		const { steps, events } = stepWorld(two(flown, flown), { ada: press, ben: press }, calm);
		expect(kinds(events, 'form').map((e) => e.who)).toEqual([{ player: 'ada' }, { player: 'ben' }]);
		expect(Object.keys(steps).sort()).toEqual(['ada', 'ben']);
	});

	it('a player nothing came from this tick lets go of the stick, and the world goes on', () => {
		const ada = start(calm);
		const world = two(ada, afoot(calm));
		const after = go(world, 5, { ada: walking }, calm).world;
		expect(after.clock).toBeCloseTo(ada.clock + 5 * STEP_MS, 6);
		expect(after.players['ben']!.foot!.position.x).toBe(world.players['ben']!.foot!.position.x);
	});

	it('a bounce off the space intruder is carried by whoever it threw, and no one else', () => {
		const drift = (x: number): Vec3 => ({ x, y: 0, z: 0 });
		const run = start(calm);
		const ram = { lastAt: 0, craftDrift: drift(5), foeDrift: drift(1), foeOffset: drift(2) };
		const world = two({ ...run, ram }, run);
		expect(seatOf(world, 'ada').ram).toEqual(ram);
		expect(seatOf(world, 'ben').ram).toEqual({ ...ram, lastAt: null, craftDrift: drift(0) });
	});
});

describe('nobody stops anybody else (#2429, spec section 7.4)', () => {
	const lost = (run: Run): Run => ({
		...run,
		death: {
			...run.death,
			mia: { atMs: run.clock, afoot: true, at: run.craft.position, from: null }
		}
	});
	const inputs = { ada: walking, ben: walking };

	it.each<[string, (run: Run) => Run]>([
		['missing in action', lost],
		['under the biome card', (run) => ({ ...run, card: startCard() })]
	])('one player %s: the other plays on, and so do the foes', (_, held) => {
		const ben = start(rules, { kind: 'song' });
		// Ada first in the world, and first in its order.
		const both = go(two(held(start(rules, { kind: 'song' })), ben), 60, inputs).world;
		const alone = go(createWorld(ben, 'ben'), 60, inputs).world;
		expect(both.clock).toBeGreaterThan(ben.clock);
		expect(machineOf(both, 'ada').craft).toEqual(machineOf(two(held(ben), ben), 'ada').craft);
		expect(own(both, 'ben').player).toEqual(own(alone, 'ben').player);
		expect(both.lead!.position).toEqual(alone.lead!.position);
		expect(both.waves?.over ?? null).toBeNull();
		// Each page reads its own stick by its own view.
		expect(stepReads(seatOf(both, 'ben'), rules)).toEqual({ stick: true, skip: false });
	});

	it('the run is over once nobody is left, said once', () => {
		const run = start(rules);
		const { world, events } = go(two(lost(run), lost(run)), 5, inputs);
		expect(kinds(events, 'over')).toHaveLength(1);
		expect(world.waves!.over).toBe('mia');
	});

	it('everybody under the card: the world waits', () => {
		const card = (run: Run): Run => ({ ...run, card: startCard() });
		const run = start(rules);
		const { world } = go(two(card(run), card(run)), 5, inputs);
		expect(world.clock).toBe(run.clock);
		expect(world.players['ada']!.card!.phaseMs).toBeGreaterThan(0);
		expect(world.players['ben']!.card!.phaseMs).toBe(world.players['ada']!.card!.phaseMs);
	});
});

describe("a passenger goes where the driver goes (#2429, #2608's review)", () => {
	const run = start(calm, { kind: 'drive', dying: false });
	const d = run.drive!;
	const riding: Run = { ...run, drive: { ...d, seat: 'passenger', drivenBy: 'ada' } };
	const at = (w: World, id: string) => {
		const { x, z, heading } = w.players[id]!.drive!;
		return { x, z, heading };
	};
	const car = (w: World) => w.cars!.find((c) => c.id === d.id)!;
	/** On foot at the car's door. */
	const beside = (): Run => {
		const kit = calm.drive!;
		const out = kit.code.leaveCar(d, kit.cars[d.id]!, calm.foot!.world, calm.foot!.tuning)!;
		return { ...run, drive: null, foot: out, footBefore: out };
	};

	it('is carried along, whoever joined first', () => {
		for (const world of [two(run, riding), joinWorld(createWorld(riding, 'ben'), 'ada', run)]) {
			const after = go(world, 60, { ada: walking, ben: hands() }, calm).world;
			expect(Math.hypot(at(after, 'ada').x - d.x, at(after, 'ada').z - d.z)).toBeGreaterThan(1);
			expect(at(after, 'ben')).toEqual(at(after, 'ada'));
			expect(car(after)).toMatchObject({ drivenBy: 'ada', ...at(after, 'ada') });
			const p = after.players['ben']!.foot!.position;
			expect(Math.hypot(p.x - at(after, 'ada').x, p.z - at(after, 'ada').z)).toBeLessThan(2);
		}
	});

	it('both out, driver first: the car is nobody’s, and its wheel can be taken again', () => {
		const still = { ada: hands(), ben: hands() };
		let world = go(two(run, riding), 2, still, calm).world;
		world = go(world, 1, { ...still, ada: use }, calm).world;
		world = go(world, 2, still, calm).world;
		world = go(world, 1, { ...still, ben: use }, calm).world;
		expect([world.players['ada']!.drive, world.players['ben']!.drive]).toEqual([null, null]);
		expect(car(world).drivenBy).toBeUndefined();
		expect(car(world).seatFree).toBeUndefined();
	});

	it('both out on one tick: the same', () => {
		const world = go(two(run, riding), 1, { ada: use, ben: use }, calm).world;
		expect([world.players['ada']!.drive, world.players['ben']!.drive]).toEqual([null, null]);
		expect(car(world).drivenBy).toBeUndefined();
	});

	it('alone in it, the one who gets in beside them drives, and takes them along', () => {
		const alone: Run = { ...run, drive: { ...d, seat: 'passenger' } };
		let world = joinWorld(createWorld(alone, 'ben'), 'ada', beside());
		world = go(world, 1, { ada: use, ben: hands() }, calm).world;
		expect(world.players['ada']!.drive).toMatchObject({ id: d.id, seat: 'driver' });
		world = go(world, 60, { ada: walking, ben: hands() }, calm).world;
		expect(at(world, 'ben')).toEqual(at(world, 'ada'));
		expect(Math.hypot(at(world, 'ada').x - d.x, at(world, 'ada').z - d.z)).toBeGreaterThan(1);
		expect(car(world).drivenBy).toBe('ada');
	});
});

describe("what one player's step does to another (#2429, the reviews of #2608 and #2640)", () => {
	it('a burning car blows up once, and takes everybody in it', () => {
		const run = start(rules, { kind: 'drive', dying: false });
		const burning = { until: run.clock + 3 * STEP_MS - 1 };
		const drive = { ...run.drive!, health: 0, dead: true, burning };
		const ada: Run = { ...run, drive };
		const ben: Run = { ...run, drive: { ...drive, seat: 'passenger', drivenBy: 'ada' } };
		const idle = { ada: hands(), ben: hands(), cat: hands() };
		// Cat only stands by: hers is a step the world's copy of the car could blow in.
		const world = joinWorld(two(ada, ben), 'cat', afoot(rules));
		const after = go(world, 6, idle);
		const blasts = kinds(after.events, 'carBlasts').flatMap((e) => e.said as { id: number }[]);
		expect(blasts.map((b) => b.id)).toEqual([drive.id]);
		expect(after.world.cars!.find((c) => c.id === drive.id)!.blown).toBe(true);
		expect(after.world.players['ada']!.mia).not.toBeNull();
		expect(after.world.players['ben']!.mia).not.toBeNull();
		expect(after.world.players['cat']!.mia).toBeNull();
	});

	it('a burning car with only a passenger in it blows up once too, whoever joined first', () => {
		const run = start(rules, { kind: 'drive', dying: false });
		const burning = { until: run.clock + 4 * STEP_MS - 1 };
		const drive = { ...run.drive!, health: 0, dead: true, burning };
		const alone: Run = { ...run, drive: { ...drive, seat: 'passenger' } };
		const riding: Run = { ...run, drive: { ...drive, seat: 'passenger', drivenBy: 'ada' } };
		const idle = { ada: hands(), ben: hands(), cat: hands() };
		const worlds: [World, Inputs][] = [
			[two(afoot(rules), alone), idle],
			[joinWorld(createWorld(alone, 'ben'), 'ada', afoot(rules)), idle],
			// The driver gets out on the first tick, and the passenger stays in.
			[joinWorld(two({ ...run, drive }, riding), 'cat', afoot(rules)), { ...idle, ada: use }]
		];
		for (const [world, first] of worlds) {
			const { world: after, events } = go(world, 7, (t) => (t ? idle : first));
			const blasts = kinds(events, 'carBlasts').flatMap((e) => e.said as { id: number }[]);
			expect(blasts.map((b) => b.id)).toEqual([drive.id]);
			expect(after.players['ben']!.mia).not.toBeNull();
			expect(after.players['ada']!.mia).toBeNull();
		}
	});

	it('a car with only a passenger in it is somebody’s, its wheel free to take', () => {
		const run = start(calm, { kind: 'drive', dying: false });
		const alone: Run = { ...run, drive: { ...run.drive!, seat: 'passenger' } };
		const { world } = go(two(afoot(calm), alone), 2, { ada: hands(), ben: hands() }, calm);
		const car = seatOf(world, 'ada').cars!.find((c) => c.id === run.drive!.id);
		expect(car).toMatchObject({ drivenBy: 'ben', seatFree: 'driver' });
		expect((seatOf(world, 'ben').cars ?? []).some((c) => c.id === run.drive!.id)).toBe(false);
	});

	it("the last boombox falls in another's step: whoever carries the disc loses its tick, as alone", () => {
		const { stereos } = rules.cassette!.sites;
		const last = stereos[0]!.building;
		const run = start(rules, { kind: 'repair', pose: 'stereo', out: null });
		// The last one standing, its building at the end of its rumble.
		const cassette = {
			...run.cassette!,
			stereos: run.cassette!.stereos.map((s, i) => ({ ...s, standing: i === 0 }))
		};
		const rumbleAt = run.clock / 1000 - RUIN.rumbleS;
		const hurt = { hp: 0, level: 4, hits: [], rumbleAt };
		const ruins: Ruined = {
			buildings: { hurt: { [last]: hurt }, pending: [] },
			tears: NO_TEARS,
			thrown: []
		};
		// Out from under it, the disc in hand and its tick on every bar.
		const ada: Run = collectProtoculture(
			{ ...run, foot: afoot(rules).foot, cassette, ruins },
			rules
		);
		const idle = { ada: hands(), ben: hands() };
		const alone = go(createWorld(ada, 'ada'), 3, idle).world;
		const ben = { ...afoot(rules), cassette, ruins };
		// Ben first, so it comes down in his step.
		const world = joinWorld(createWorld(ben, 'ben'), 'ada', ada);
		const inHand = {
			...world,
			cassette: ada.cassette!,
			players: { ...world.players, ada: { ...world.players['ada']!, carries: 'tape' as const } }
		};
		const after = go(inHand, 3, idle).world;
		expect(after.cassette!.phase).toBe('silent');
		const { meters, shield } = machineOf(after, 'ada');
		expect(meters!.gun.max).toBeLessThan(ada.meters!.gun.max);
		expect(meters).toEqual(machineOf(alone, 'ada').meters);
		expect(shield.capacity).toBe(machineOf(alone, 'ada').shield.capacity);
		expect(after.players['ada']!.carries).toBeNull();
	});

	it("first contact is everybody's: a teammate's brackets fly in too", () => {
		const run = start(calm);
		const events = stepEvents('ada', run, { run, contact: null, hit: null, acquired: true }, calm);
		expect(kinds(events, 'acquired').map((e) => e.who)).toEqual([null]);
		for (const id of ['ada', 'ben']) expect(heardBy(id, { run, events }).acquired).toBe(true);
	});

	it("the barrage's siren starts for everybody, wherever each of them stands", () => {
		const run = start(calm);
		const zone = { at: run.craft.position, radius: 90, warn: true, left: 5000 };
		const inZone = 'open' as never;
		const barrage = { ...zone, siren: true as const, inZone };
		const events = stepEvents('ada', run, { run, contact: null, hit: null, barrage }, calm);
		expect(heardBy('ada', { run, events }).barrage).toEqual(barrage);
		expect(heardBy('ben', { run, events }).barrage).toEqual({ ...barrage, inZone: null });
	});

	it('a foe in a Battloid’s hands stays in them, whoever is stepped first', () => {
		// Stood on the street, a pod in front of its nose.
		const run = placeFoes({ ...afoot(rules), foot: null, footBefore: null }, rules, 1, 10);
		const foe = allFoes(run)[0]!;
		const grip = { foe: 7, ms: 0, presses: 1, need: 99, fill: 0.9, reach: 9 };
		const mode = { ...run.mode!, form: 'battloid' as const, progress: 1, stand: 1, grounded: true };
		const holder: Run = {
			...run,
			lead: { ...foe, id: 7, grappled: { phase: 'held' } },
			foeSerial: 7,
			mode: { ...mode, grip }
		};
		const alone = go(createWorld(holder, 'ben'), 3, { ben: hands() }).world;
		const world = joinWorld(
			createWorld({ ...afoot(rules), lead: holder.lead, foeSerial: 7 }, 'ada'),
			'ben',
			holder
		);
		const after = go(world, 3, { ada: hands(), ben: hands() }).world;
		expect(after.lead!.position).not.toEqual(foe.position);
		expect(after.lead!.position).toEqual(alone.lead!.position);
	});
});

describe("stepPlayer: a player's own part, for the page to predict (#2429, spec section 4.7)", () => {
	it.each<[string, StartStage[]]>([
		['the chase', [{ kind: 'song' }]],
		['a car driven', [{ kind: 'drive', dying: false }]],
		['a tram', [{ kind: 'tram', pose: 'inside' }]]
	])('agrees with the server on the player, and moves nothing of the world: %s', (_, stages) => {
		const run = start(rules, ...stages);
		const server = createWorld(stepRun(run, walking, rules).run);
		const out = stepPlayer(run, walking, rules);
		const mine = createWorld(out.run);
		const craft = (w: World) => machineOf(w, SOLO).craft;
		expect(out.run.clock).toBe(run.clock + STEP_MS);
		expect(craft(mine)).toEqual(craft(server));
		expect(mine.players[SOLO]!.foot).toEqual(server.players[SOLO]!.foot);
		expect(mine.players[SOLO]!.drive).toEqual(server.players[SOLO]!.drive);
		expect(out.run.lead).toBe(run.lead);
		expect(out.run.waves).toBe(run.waves);
		expect(out.run.mission).toBe(run.mission);
		expect('others' in out.run).toBe(false);
	});
});

describe('record and replay (#2429, #835 slice 4 for any number of players)', () => {
	/** Two players' records for `ticks` ticks: one flying and firing, one walking about. */
	const session = (ticks: number) =>
		Array.from({ length: ticks }, (_, t): Record<string, InputRecord> => ({
			ada: record(t, {
				fire: t % 50 < 30,
				presses: t === 40 ? ['transform'] : t % 90 === 60 ? ['missile'] : [],
				intent: {
					pitch: Math.sin(t / 31) * 0.3,
					yaw: Math.cos(t / 17) * 0.4,
					roll: 0,
					throttle: 0.7,
					boost: t % 80 < 20
				}
			}),
			ben: record(t, {
				presses: t === 5 ? ['exit'] : [],
				foot: { ...onFoot.STAND_STILL, forward: 1, turn: Math.sin(t / 19) * 0.02 }
			})
		}));

	/** The world after `records`, played on rules of their own. */
	function played(records: readonly Record<string, InputRecord>[], r: RunRules) {
		const latches = createLatches();
		let world = two(start(r, { kind: 'song' }), afoot(r));
		for (const tick of records) {
			const inputs = Object.fromEntries(
				Object.entries(tick).map(([id, rec]) => {
					latch(latches.of(id), rec);
					return [id, replayInput(latches.of(id), handsOnly(rec))];
				})
			);
			world = stepWorld(world, inputs, r).world;
		}
		return world;
	}

	it("a session of two players' records, sent as text, replays to the same world", () => {
		const records = session(120);
		const first = played(records, rules);
		const again = played(JSON.parse(JSON.stringify(records)) as typeof records, city(true));
		expect(first.clock).toBeCloseTo(start(rules).clock + 120 * STEP_MS, 6);
		expect(fingerprint(again)).toBe(fingerprint(first));
		// Not one that stood still: the same records but for one press end elsewhere.
		const other = records.map((r, t) =>
			t === 40 ? { ...r, ada: { ...r['ada']!, presses: [] } } : r
		);
		expect(fingerprint(played(other, rules))).not.toBe(fingerprint(first));
	});
});
