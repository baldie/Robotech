import { beforeAll, describe, expect, it } from 'vitest';
import { arrivalCover, arrivalOver, controlWeight, stepArrival } from '../arrival/arrival';
import { allFoes } from '../body/foes';
import { pickPodWalk } from '../foes/podGait';
import { foeLook, PODS } from '../foes/pods';
import { SCRIPTS, play, rulesOf } from '../golden.checks';
import { tellOf } from '../guide/lead';
import { STEP_MS } from '../loop';
import { copyMissiles, stepMissiles, type Missile, type MissileWorld } from '../missile/missile';
import * as onFoot from '../onfoot';
import { capsOf, playerModeOf } from '../playerMode';
import {
	createWorld,
	joinWorld,
	machineOf,
	seatOf,
	SOLO,
	stepWorld,
	type World
} from '../players/world';
import {
	activeHold,
	canReplay,
	countdownLeft,
	driveOffer,
	engineLit,
	heldBy,
	lockedAt,
	missileReady,
	msSinceEnd,
	racksOut,
	repairNow,
	roofDollsOut,
	runThrust,
	spaceGunReady,
	stepReads,
	storeNow,
	useOffer,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import { createLift } from '../spacy/lift';
import { throughJson } from './json.checks';
import { NET_VERSION, type InputRecord, type ServerMessage } from './messages';
import { createLocalServer } from './server';
import { startRun, type RunStart, type StartStage } from './start';
import { createLoopback, createNetClient, type Transport } from './transport';
import { viewOf, type PlayerView, type View } from './view';

/**
 * The view (#2431; multiplayer spec section 4.5, phase 4b item 1): what a
 * client is sent, made from the world the same way for single player's page as
 * for a stranger's. The page never holds the server's own run.
 */

const WAVES = SCRIPTS.find((s) => s.name === 'city waves')!;
let rules: RunRules;
/** The waves as the server has it, every tick. */
let runs: readonly Run[];
beforeAll(() => {
	rules = rulesOf(WAVES);
	runs = play(WAVES, 700).seen;
}, 60_000);

const seen = (run: Run, options?: { minds?: boolean }): View =>
	viewOf(createWorld(run), SOLO, rules, options);
const bytes = (x: unknown) => JSON.stringify(x).length;
const start = (...stages: StartStage[]): Run =>
	startRun(rules, { from: 'chase', speed: 150, stages });
/** One of `runs` with a missile in the air and a foe that has noticed. */
const inTheAir = () =>
	runs.find(
		(r) =>
			r.missiles?.slots.some((m) => m.live) &&
			allFoes(r).some((f) => (f?.roam?.alert?.state ?? 'unaware') !== 'unaware')
	)!;

describe('what a view leaves out (#2431)', () => {
	it('what only the server steps by: the foe ids given, the fire booked, the foes’ minds', () => {
		const run = { ...inTheAir(), carStrikes: [] };
		expect(run.foeSerial).toBeGreaterThan(0);
		const view = seen(run);
		expect(view).not.toHaveProperty('foeSerial');
		expect(view).not.toHaveProperty('carStrikes');
		for (const f of allFoes(view))
			for (const k of ['roam', 'stuck']) expect(f).not.toHaveProperty(k);
	});

	it('a foe says what shows of its mind, and no more', () => {
		const run = inTheAir();
		const foe = allFoes(run).find((f) => f?.roam)!;
		const { alert, velocity, brain } = foe.roam!;
		const told = {
			alert: alert ? { state: alert.state, ms: alert.ms } : null,
			velocity,
			action: brain.action
		};
		const mine = allFoes(seen(run)).find((f) => f?.id === foe.id)!;
		expect(mine.tell).toEqual(told);
		expect(tellOf(mine)).toEqual(told);
		// The same off the sim's own record: one way to read it.
		expect(tellOf(foe)).toEqual(told);
	});

	it('a missile slot with nothing in it is its turn-over alone; one in the air is whole', () => {
		const run = inTheAir();
		const slots = seen(run).missiles!.slots;
		expect(slots).toHaveLength(run.missiles!.slots.length);
		run.missiles!.slots.forEach((m, i) =>
			expect(slots[i]).toEqual(m.live ? m : { live: false, gen: m.gen })
		);
	});

	it('a salvo leaves a view’s pool as it leaves the server’s', () => {
		const run = inTheAir();
		const world: MissileWorld = { occluders: null, target: null };
		const fly = (r: Pick<Run, 'missiles'>) => {
			const pool = copyMissiles(r.missiles!);
			pool.reloadMs = 0;
			for (let t = 0; t < 60; t++) stepMissiles(pool, t === 0, true, run.craft, world, STEP_MS);
			return pool.slots.filter((m) => m.live) as readonly Missile[];
		};
		const view = seen(run);
		expect(view.missiles!.slots.some((m) => !('position' in m))).toBe(true);
		expect(fly(run).length).toBeGreaterThan(0);
		expect(fly(view)).toEqual(fly(run));
	});

	it('the arrival’s rails, once the craft is off them', () => {
		const down = runs[0]!;
		expect(down.arrival!.phase).toBe('descent');
		expect(seen(down).arrival).toEqual(down.arrival);
		const run = runs.find((r) => r.arrival?.phase === 'handover')!;
		const view = seen(run);
		expect(view.arrival!.path.samples).toEqual([]);
		expect(view.arrival!.path.total).toBe(run.arrival!.path.total);
		// What reads an arrival after that reads the same, and it steps on the same.
		for (const read of [arrivalOver, arrivalCover, controlWeight])
			expect(read(view.arrival!)).toBe(read(run.arrival!));
		const { path, ...on } = stepArrival(run.arrival!, run.craft, STEP_MS).arrival;
		expect(path.samples.length).toBeGreaterThan(0);
		expect(stepArrival(view.arrival!, run.craft, STEP_MS).arrival).toMatchObject(on);
	});

	it('so it is under half of the run it is made from', () => {
		const run = inTheAir();
		expect(bytes(seen(run))).toBeLessThan(bytes(run) / 2);
	});

	it('the AI editor’s page is sent the minds whole', () => {
		const run = inTheAir();
		const minds = allFoes(seen(run, { minds: true })).map((f) => f?.roam);
		expect(minds).toEqual(allFoes(run).map((f) => f?.roam));
		expect(allFoes(seen(run)).map((f) => f?.roam)).not.toEqual(minds);
	});
});

/** What the page asks core of its run (main.ts, the HUD): the same answer off a view. */
const READS: Readonly<Record<string, (run: Run) => unknown>> = {
	stepReads: (r) => stepReads(r, rules),
	msSinceEnd,
	canReplay,
	racksOut,
	countdownLeft: (r) => countdownLeft(r, rules),
	repairNow: (r) => repairNow(r, rules),
	activeHold: (r) => activeHold(r, rules),
	useOffer: (r) => useOffer(r, rules),
	driveOffer: (r) => driveOffer(r, rules),
	storeNow: (r) => storeNow(r, rules),
	heldBy: (r) => heldBy(r, rules),
	roofDollsOut: (r) => roofDollsOut(r, rules),
	runThrust: (r) => runThrust(r, 0.5),
	engineLit: (r) => engineLit(r, null),
	missileReady,
	lockedAt,
	spaceGunReady: (r) => spaceGunReady(r, rules),
	playerModeOf,
	capsOf,
	foeLook: (r) =>
		allFoes(r).map((f) => f && foeLook(f, rules.pods ?? PODS, pickPodWalk(''), 0.4, true))
};

describe('what the page reads of a view (#2431)', () => {
	it('every question the page asks core has the answer the server’s run gives', () => {
		let trimmed = 0;
		for (let t = 0; t < runs.length; t += 30) {
			const run = runs[t]!;
			const view = seen(run);
			if (!allFoes(view).some((f) => f?.roam)) trimmed++;
			for (const [name, read] of Object.entries(READS))
				expect(read(view), `${name} at tick ${t}`).toEqual(read(run));
		}
		// Off views with no minds in them, every time.
		expect(trimmed).toBe(Math.ceil(runs.length / 30));
	});

	it('it crosses the wire as JSON and comes back the same', () => {
		const view = seen(inTheAir());
		expect(throughJson(view)).toEqual(view);
		expect(view).not.toEqual(inTheAir());
	});
});

const input = (tick: number): InputRecord => ({
	v: NET_VERSION,
	tick,
	presses: [],
	stick: {
		intent: { pitch: 0, yaw: 0.2, roll: 0, throttle: 0.7, boost: false },
		foot: null
	},
	held: { fire: true, transformDown: false, exitDown: false, look: 0, aim: null }
});
const hands: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0.2, roll: 0, throttle: 0.7, boost: false }),
	fire: () => true
};
const CHASE: RunStart = { from: 'chase', speed: 150, stages: [] };

describe('the page is given views, never the server’s own run (#2431)', () => {
	it('the server answers a start, an act and an input with a view', () => {
		const server = createLocalServer();
		server.receive({ kind: 'rules', rules });
		const now = () => viewOf(server.world!, SOLO, rules);
		const started = server.receive({ kind: 'start', start: CHASE });
		expect(started).toEqual({ kind: 'view', view: now() });
		expect(server.receive({ kind: 'act', act: { kind: 'suspend' } })).toEqual({
			kind: 'view',
			view: now()
		});
		const { step } = server.receive({ kind: 'input', input: input(0) });
		expect(step.run).toEqual(now());
		expect(step.run).not.toHaveProperty('foeSerial');
	});

	it('over the loopback, and over a pipe that copies, the client holds the same view', () => {
		const play = (copies: boolean) => {
			const server = createLocalServer();
			const loop = createLoopback(server);
			const pipe: Transport = copies
				? {
						send: (m) => loop.send(m),
						onMessage: (l) => loop.onMessage((m) => l(throughJson(m) as ServerMessage)),
						close: () => loop.close()
					}
				: loop;
			const client = createNetClient(pipe);
			const views: Run[] = [];
			const mine = (run: Run) => {
				expect(run).not.toBe(server.run);
				expect(run).toEqual(viewOf(server.world!, SOLO, rules));
				expect(run).not.toHaveProperty('foeSerial');
				views.push(run);
				return run;
			};
			let run = mine(client.start(CHASE, rules));
			for (let t = 0; t < 40; t++) {
				run = mine(client.step(run, hands, rules).run);
				if (t === 20) run = mine(client.act(run, { kind: 'suspend' }, rules));
			}
			return views;
		};
		expect(play(true)).toEqual(play(false));
	});

	it('the local server sends the minds only to the page that asks for them', () => {
		const mind = (minds: boolean) => {
			const server = createLocalServer({ minds });
			server.receive({ kind: 'rules', rules });
			server.receive({ kind: 'start', start: { ...CHASE, stages: [{ kind: 'song' }] } });
			let foes: ReturnType<typeof allFoes> = [];
			for (let t = 0; t < 30; t++)
				foes = allFoes(server.receive({ kind: 'input', input: input(t) }).step.run);
			return foes.some((f) => f?.roam);
		};
		expect(mind(true)).toBe(true);
		expect(mind(false)).toBe(false);
	});
});

const two = (ada: Run, ben: Run): World => joinWorld(createWorld(ada, 'ada'), 'ben', ben);
const view = (world: World, id: string) => viewOf(world, id, rules);

describe('two players’ views of one world (#2431)', () => {
	/** Ada flies; Ben walks from his parked Veritech. */
	const played = () => {
		let world = two(start(), start({ kind: 'repair', pose: 'craft', out: null }));
		const walk = { ...hands, foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) };
		for (let t = 0; t < 40; t++) world = stepWorld(world, { ada: hands, ben: walk }, rules).world;
		return world;
	};

	it('each is sent their own record whole, and the other as they can be drawn', () => {
		const world = played();
		for (const [me, other] of [
			['ada', 'ben'],
			['ben', 'ada']
		] as const) {
			const v = view(world, me);
			const run = seatOf(world, me);
			for (const k of ['craft', 'mode', 'foot', 'meters', 'gun', 'shield', 'death', 'you'] as const)
				expect(v[k], k).toEqual(run[k]);
			expect(Object.keys(v.players ?? {})).toEqual([other]);
			const m = machineOf(world, other);
			expect(v.machines).toEqual({
				[m.id]: {
					owner: other,
					reservedFor: null,
					craft: m.craft,
					form: m.mode?.form ?? 'fighter',
					progress: m.mode?.progress ?? 0,
					stand: m.mode?.stand ?? 0,
					park: m.mode?.park ?? 0,
					gear: m.gear?.extension ?? 0,
					shield: m.shield
				}
			});
		}
		const { foot } = world.players['ben']!;
		expect(view(world, 'ada').players!['ben']).toEqual({
			foot: { position: foot!.position, facing: foot!.facing, stance: 'stand' },
			car: null,
			boost: false,
			mia: false
		} satisfies PlayerView);
		expect(view(world, 'ben').players!['ada']).toMatchObject({ foot: null });
	});

	it('both are sent one world: the same foes, waves, cars and city', () => {
		const world = played();
		const [ada, ben] = [view(world, 'ada'), view(world, 'ben')];
		for (const k of ['clock', 'lead', 'waves', 'street', 'ruins', 'supplies', 'broken'] as const)
			expect(ada[k], k).toEqual(ben[k]);
		expect(ada).not.toHaveProperty('foeSerial');
	});

	it('a player down in their own hangar is sent as that alone, and is sent nobody (spec 4.6)', () => {
		const world = played();
		const below: World = {
			...world,
			players: {
				...world.players,
				ada: { ...world.players['ada']!, spacy: { ...createLift(1), inside: true, deck: 1 } }
			}
		};
		// Ada rides down aboard: her Veritech is with her.
		const ben = view(below, 'ben');
		expect(ben.players).toEqual({ ada: { hangar: 1 } });
		expect(ben.machines).toEqual({});
		const ada = view(below, 'ada');
		expect(ada.players).toEqual({});
		expect(ada.machines).toEqual({});
	});

	it('a player alone is sent no others at all, only their own view', () => {
		const v = seen(runs[0]!);
		expect(v).not.toHaveProperty('players');
		expect(v).not.toHaveProperty('machines');
		expect(v).not.toHaveProperty('foeSerial');
	});
});
