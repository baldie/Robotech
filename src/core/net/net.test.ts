import { MessageChannel } from 'node:worker_threads';
import { describe, expect, it } from 'vitest';
import { boxOccluders } from '../world/occlusion';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { defaultIntroTuning } from '../intro/launch';
import type { InputIntent } from '../input/intent';
import { defaultMissionTuning } from '../mission/sequencer';
import { defaultShieldTuning } from '../collision/shield';
import { pickDeath } from '../death/death';
import { seatOf, SOLO } from '../players/world';
import {
	countdownLeft,
	createRun,
	stepReads,
	storeNow,
	stepRun,
	suspendRun,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import {
	createLatch,
	createLocalServer,
	createLoopback,
	createNetClient,
	createPortTransport,
	isClientMessage,
	isServerMessage,
	latch,
	PRESSES,
	servePort,
	type ClientMessage,
	type Port,
	NET_VERSION,
	replayInput,
	sampleInput,
	type InputRecord,
	type Press,
	type TickMessage,
	type RunAct,
	type RunStart,
	isRunStart,
	startRun,
	isRunAct,
	PROBE_ACTS,
	applyAct
} from '.';
import { BUY_PRESS } from './input';
import { ECONOMY } from '../economy/economy';
import type { StoreConsole } from '../depot/console';
import { METERS } from '../meters/meters';
import { WAVES } from '../waves/waves';
import { DEATH } from '../death/death';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import { ceilingBreach } from '../arrival/ceiling';
import { cityLayout } from '../city/layout';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

function rules(over: Partial<RunRules> = {}): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 60, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: gunAim
		},
		missiles: true,
		occluders: boxOccluders([street]),
		...over
	};
}

/** The starts the scripts play from (core/net/start): a run is never handed to the server whole. */
const TITLE: RunStart = { from: 'title', speed: 0, stages: [] };
const DECK: RunStart = { from: 'deck', speed: 0, stages: [] };

/** What the player does before step `tick`: presses land on the device, a trigger is held. */
interface Beat {
	readonly press?: readonly Press[];
	readonly fire?: boolean;
	readonly down?: boolean;
	/** What happened after the step (core/net/acts): the street, a pause. */
	readonly act?: RunAct;
}

/** A seeded little player: a few presses, the trigger now and then, the stick wandering. */
function script(seed: number, ticks: number): Beat[] {
	let s = seed >>> 0;
	const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32) as number;
	const keys: Press[] = [
		'transform',
		'transformUp',
		'battloid',
		'missile',
		'exit',
		'drop',
		'launch'
	];
	return Array.from({ length: ticks }, (_, t) => ({
		...(t === 5
			? { press: ['launch'] as Press[] }
			: rand() < 0.04
				? { press: [keys[Math.floor(rand() * keys.length)]!] }
				: {}),
		fire: rand() < 0.3,
		// Transform's button held now and then, past a hold and short of one (#2430).
		down: t % 90 >= 60 && t % 90 < (t % 180 >= 90 ? 85 : 70)
	}));
}

/**
 * A device with today's shape: press latches that a consume clears, and a
 * stick whose sample is stateful (the throttle creeps with every read, as
 * `sampleStep` moves it), so reading it on a step that does not is caught.
 */
function device() {
	const pending = new Set<Press>();
	let fire = false;
	let down = false;
	let reads = 0;
	const take = (key: Press) => () => pending.delete(key);
	const input: RunInput = {
		launch: take('launch'),
		intent(): InputIntent {
			reads++;
			return {
				pitch: Math.sin(reads / 37) * 0.4,
				yaw: Math.cos(reads / 23) * 0.3,
				roll: 0,
				throttle: Math.min(1, 0.4 + reads * 0.001),
				boost: reads % 90 < 20
			};
		},
		transform: take('transform'),
		transformDown: () => down,
		transformUp: take('transformUp'),
		battloid: take('battloid'),
		fire: () => fire,
		missile: take('missile'),
		exit: take('exit'),
		drop: take('drop'),
		skip: take('skip'),
		buy: (item) => pending.delete(BUY_PRESS[item]),
		ready: take('ready')
	};
	return {
		input,
		beat(b: Beat) {
			for (const p of b.press ?? []) pending.add(p);
			fire = !!b.fire;
			down = !!b.down;
		},
		get reads() {
			return reads;
		}
	};
}

/**
 * The script with an act now and then, as main.ts sends them: a run stranded
 * without its city, a pause. Written as the direct loop applied them before the acts.
 */
function withActs(beats: readonly Beat[]): Beat[] {
	return beats.map((b, t) =>
		t % 41 === 40
			? { ...b, act: { kind: 'strand' } }
			: t % 97 === 96
				? { ...b, act: { kind: 'suspend' } }
				: b
	);
}

/** An act as main.ts applied it before this slice: the run written by the call itself. */
function written(run: Run, act: RunAct): Run {
	if (act.kind === 'suspend') return suspendRun(run);
	if (act.kind === 'strand') return { ...run, arrives: false };
	throw new Error('not scripted: ' + act.kind);
}

function direct(start: Run, r: RunRules, beats: readonly Beat[]) {
	const d = device();
	let run = start;
	const runs: Run[] = [];
	for (const b of beats) {
		d.beat(b);
		run = stepRun(run, d.input, r).run;
		if (b.act) run = written(run, b.act);
		runs.push(run);
	}
	return { runs, reads: d.reads };
}

function viaLoopback(start: RunStart, r: RunRules, beats: readonly Beat[]) {
	const d = device();
	const client = createNetClient(createLoopback());
	let run = client.start(start, r);
	const runs: Run[] = [];
	for (const b of beats) {
		d.beat(b);
		run = client.step(run, d.input, r).run;
		if (b.act) run = client.act(run, b.act, r);
		runs.push(run);
	}
	return { runs, reads: d.reads };
}

/** A depot's store console by the spawn: the pilot stands at it (#1616, #2176). */
const desk: StoreConsole = {
	building: 3,
	room: 'depot',
	at: { x: 10, y: 0, z: 0, yaw: Math.PI / 2 }
};
const DOLLS = 20;

/** The endless economy's rules, the wave just cleared, the pilot out at the depot with dolls in hand. */
function economyRun(): { r: RunRules; start: RunStart } {
	const r = rules({
		foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode },
		shield: defaultShieldTuning,
		death: DEATH,
		meters: METERS,
		waves: WAVES,
		economy: ECONOMY,
		consoles: [desk],
		// The waves step only with an arrival (the next wave breaks in through it).
		arrival: ceilingBreach(cityLayout(7))
	});
	const start: RunStart = {
		from: 'chase',
		speed: 0,
		stages: [
			{ kind: 'store', left: 40, dolls: DOLLS },
			{ kind: 'pilot', at: { x: desk.at.x + 1.2, y: 0, z: desk.at.z }, yaw: 0 }
		]
	};
	return { r, start };
}

/** A seeded shopper: the buys now and then, Ready late on, the trigger and stick as `script`. */
function shopping(seed: number, ticks: number): Beat[] {
	let s = seed >>> 0;
	const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32) as number;
	const buys: Press[] = ['buyBeacon', 'buySwarm', 'buyRockets', 'buyRate', 'buyDamage'];
	return Array.from({ length: ticks }, (_, t) => ({
		...(t === 3
			? { press: ['buyRate'] as Press[] }
			: t === 400
				? { press: ['ready'] as Press[] }
				: rand() < 0.03
					? { press: [buys[Math.floor(rand() * buys.length)]!] }
					: {}),
		fire: rand() < 0.3
	}));
}

const record: InputRecord = {
	v: NET_VERSION,
	tick: 42,
	presses: ['transform', 'missile'],
	stick: {
		intent: {
			pitch: 0.25,
			yaw: -0.5,
			roll: 0,
			throttle: 0.75,
			boost: true,
			hop: true,
			ground: { turn: 0.5, strafe: -1 }
		},
		foot: { forward: 1, right: 0, turn: 0.01, tilt: 0, sprint: true, jump: true }
	},
	held: {
		fire: true,
		transformDown: false,
		exitDown: false,
		look: 0.5,
		aim: { point: { x: 0.1, y: -0.2 }, limits: { x: 0.5, y: 0.25 } }
	}
};

describe('the messages (#835) are plain data', () => {
	it('an input record survives structuredClone and JSON unchanged', () => {
		expect(structuredClone(record)).toEqual(record);
		expect(JSON.parse(JSON.stringify({ kind: 'input', input: record }))).toEqual({
			kind: 'input',
			input: record
		});
	});

	it("a step's reply survives structuredClone: the snapshot and its events cross a worker", () => {
		const r = rules();
		const server = createLocalServer();
		server.receive({ kind: 'rules', rules: r });
		server.receive({ kind: 'start', start: TITLE });
		let reply: TickMessage | null = null;
		for (let t = 0; t < 120; t++) {
			reply = server.receive({
				kind: 'input',
				input: { ...record, tick: t, presses: t === 60 ? ['missile'] : [] }
			});
		}
		const run = server.run!;
		expect(reply!.step.run).toBe(run);
		expect(structuredClone(reply)).toEqual(reply);
	});

	it('a reply is the run and one list of events, each with who and where (#2428)', () => {
		const r = rules();
		const server = createLocalServer();
		server.receive({ kind: 'rules', rules: r });
		server.receive({ kind: 'start', start: TITLE });
		const said = new Set<string>();
		for (let t = 0; t < 120; t++) {
			const reply = server.receive({
				kind: 'input',
				input: { ...record, tick: t, presses: t === 60 ? ['missile'] : [] }
			})!;
			expect(Object.keys(reply.step).sort()).toEqual(['events', 'run']);
			for (const e of reply.step.events ?? []) {
				expect(e.who).toEqual({ player: SOLO });
				expect(e.at).not.toBeUndefined();
				said.add(e.kind);
			}
		}
		expect(said).toContain('missiles');
	});
});

describe('the press latch (#835, #813: press edges from the input record)', () => {
	it('holds a press until a step reads it, then it is gone', () => {
		const held = createLatch();
		latch(held, { ...record, presses: ['missile'] });
		latch(held, { ...record, presses: ['missile'] });
		const input = replayInput(held, { ...record, presses: [] });
		expect(input.missile!()).toBe(true);
		expect(input.missile!()).toBe(false);
		expect(input.transform!()).toBe(false);
	});

	it('samples the stick only for a step that reads it', () => {
		const d = device();
		const off = sampleInput(d.input, 0, { stick: false, skip: false });
		expect(off.stick).toBeNull();
		expect(d.reads).toBe(0);
		const on = sampleInput(d.input, 1, { stick: true, skip: false });
		expect(on.stick?.intent.throttle).toBeCloseTo(0.401);
		expect(d.reads).toBe(1);
	});

	it('leaves the skip on the device unless the step reads it', () => {
		const d = device();
		d.beat({ press: ['skip'] });
		expect(sampleInput(d.input, 0, { stick: true, skip: false }).presses).toEqual([]);
		expect(sampleInput(d.input, 1, { stick: true, skip: true }).presses).toEqual(['skip']);
	});
});

describe('the loopback and the direct loop (#835): same seed, same inputs, same run', () => {
	/** Ticks: the deck's 4 s, the 5.5 s launch (#2457) and over 2 s of play. */
	const PAST_LAUNCH = 720;
	const cases: [string, () => { r: RunRules; start: RunStart }][] = [
		[
			'from the deck, through the launch',
			() => ({ r: rules({ intro: { ...defaultIntroTuning } }), start: DECK })
		],
		['in free flight, Guardian and missiles', () => ({ r: rules(), start: TITLE })]
	];
	for (const [name, make] of cases)
		it(name, () => {
			const { r, start } = make();
			const beats = script(835, PAST_LAUNCH);
			const a = direct(startRun(r, start), r, beats);
			const b = viaLoopback(start, r, beats);
			// The device was read the same: every stateful stick sample, no more.
			expect(b.reads).toBe(a.reads);
			for (let t = 0; t < beats.length; t += 50) expect(b.runs[t]).toEqual(a.runs[t]);
			expect(b.runs.at(-1)).toEqual(a.runs.at(-1));
		});

	it('in the endless economy (#1704): the store and Ready, pressed between waves', () => {
		const { r, start } = economyRun();
		const beats = shopping(1704, 600);
		const a = direct(startRun(r, start), r, beats);
		const b = viaLoopback(start, r, beats);
		expect(b.reads).toBe(a.reads);
		for (let t = 0; t < beats.length; t += 50) expect(b.runs[t]).toEqual(a.runs[t]);
		expect(b.runs.at(-1)).toEqual(a.runs.at(-1));
		// The comparison means something: the store opened, sold, and Ready ended the countdown.
		const first = a.runs[0]!;
		expect(storeNow(first, r)).toBe(desk.building);
		expect(first.waves?.phase).toBe('quiet');
		const sold = a.runs.find((run) => run.wallet!.levels.rate > 0);
		expect(sold?.wallet?.dolls).toBeLessThan(DOLLS);
		expect(countdownLeft(a.runs.at(-1)!, r)).toBeNull();
		expect(a.runs.at(-1)!.waves?.phase).not.toBe('quiet');
	});

	it('acts between steps reach the server as acts, and the runs stay the same', () => {
		const r = rules();
		const start = createRun(r, 'title');
		const beats = withActs(script(1835, 400));
		const a = direct(start, r, beats);
		const b = viaLoopback(TITLE, r, beats);
		expect(b.reads).toBe(a.reads);
		expect(b.runs).toEqual(a.runs);
		// The acts did something: without them the runs are others.
		expect(direct(start, r, script(1835, 400)).runs).not.toEqual(a.runs);
	});

	it('the scripts reach past the rails and into play, so the comparison means something', () => {
		const r = rules({ intro: { ...defaultIntroTuning } });
		const a = direct(createRun(r, 'deck'), r, script(835, PAST_LAUNCH));
		expect(a.runs[0]!.intro?.phase).not.toBe('flight');
		expect(stepReads(a.runs[0]!, r).stick).toBe(false);
		expect(a.runs.at(-1)!.intro?.phase).toBe('flight');
		expect(stepReads(a.runs.at(-1)!, r).stick).toBe(true);
		expect(a.reads).toBeGreaterThan(100);
	});

	it('a run changed between steps without a start or an act is refused, never sent (no amends)', () => {
		const r = rules();
		const d = device();
		const client = createNetClient(createLoopback());
		// A run the client did not start: the page made it itself.
		expect(() => client.step(createRun(r, 'title'), d.input, r)).toThrow(/without a start/);
		let run = client.step(client.start(TITLE, r), d.input, r).run;
		run = { ...run, clock: run.clock + 1000 };
		expect(() => client.step(run, d.input, r)).toThrow(/without a start or an act/);
		expect(() => client.act(run, { kind: 'suspend' }, r)).toThrow(/without a start or an act/);
	});

	it('keeps the record its last step sent, for the multiplayer room (#1556)', () => {
		const r = rules();
		const d = device();
		const loop = createLoopback();
		const sent: InputRecord[] = [];
		const client = createNetClient({
			...loop,
			send(m) {
				if (m.kind === 'input') sent.push(m.input);
				loop.send(m);
			}
		});
		expect(client.record).toBeNull();
		let run = client.start(TITLE, r);
		d.beat({ press: ['transform'] });
		run = client.step(run, d.input, r).run;
		d.beat({});
		client.step(run, d.input, r);
		expect(sent).toHaveLength(2);
		expect(client.record).toBe(sent[1]);
	});

	it('clear drops the presses the server still holds, as the device clear does', () => {
		const server = createLocalServer();
		const r = rules({ intro: { ...defaultIntroTuning } });
		const client = createNetClient(createLoopback(server));
		const d = device();
		// On the deck's rails a drop press is drained but never read: the server holds it.
		d.beat({ press: ['drop'] });
		client.step(client.start(DECK, r), d.input, r);
		expect(server.latched).toEqual(['drop']);
		client.clear();
		expect(server.latched).toEqual([]);
	});
});

/** Node's ports are the browser's: an EventTarget whose messages cross by structured clone. */
const asPort = (p: unknown) => p as Port;

/**
 * The scripted player through a real message channel to a server on the far
 * end, waiting for each reply as the channel delivers it. The server is handed
 * its run and rules on its own side, as the worker will build them from data.
 */
async function viaPort(from: RunStart, r: RunRules, beats: readonly Beat[]) {
	const { port1, port2 } = new MessageChannel();
	const server = createLocalServer();
	server.receive({ kind: 'rules', rules: r });
	server.receive({ kind: 'start', start: from });
	const start = server.run!;
	const stop = servePort(asPort(port2), server);
	const transport = createPortTransport(asPort(port1));
	const d = device();
	let run = start;
	const runs: Run[] = [];
	for (const [t, b] of beats.entries()) {
		d.beat(b);
		const record = sampleInput(d.input, t, stepReads(run, r));
		const reply = new Promise<TickMessage>((done) => {
			const off = transport.onMessage((m) => {
				if (m.kind !== 'tick') return;
				off();
				done(m);
			});
		});
		transport.send({ kind: 'input', input: record });
		const got = await reply;
		expect(got.tick).toBe(t);
		run = got.step.run;
		// An act crosses the wire; the client keeps the same rule's run as the server.
		if (b.act) {
			transport.send({ kind: 'act', act: b.act });
			run = written(run, b.act);
		}
		runs.push(run);
	}
	stop();
	transport.close();
	port2.close();
	return { runs, reads: d.reads };
}

describe('the server across a message channel (#835 slice 2: the worker pipe)', () => {
	it('the same seed, inputs and acts give the same run as the direct loop, every reply a copy', async () => {
		const r = rules({ intro: { ...defaultIntroTuning } });
		const start = createRun(r, 'deck');
		const beats = withActs(script(835, 400));
		const a = direct(start, r, beats);
		const b = await viaPort(DECK, r, beats);
		expect(b.reads).toBe(a.reads);
		for (let t = 0; t < beats.length; t += 50) expect(b.runs[t]).toEqual(a.runs[t]);
		expect(b.runs.at(-1)).toEqual(a.runs.at(-1));
		expect(b.runs.at(-1)).not.toBe(a.runs.at(-1));
	});

	it('refuses to put the same-thread message on the wire', () => {
		const { port1, port2 } = new MessageChannel();
		const transport = createPortTransport(asPort(port1));
		const r = rules();
		expect(() => transport.send({ kind: 'rules', rules: r })).toThrow(/same-thread only/);
		transport.close();
		port2.close();
	});

	it("the server's end drops what is not a wire message, and still steps what is", async () => {
		const { port1, port2 } = new MessageChannel();
		const r = rules();
		const server = createLocalServer();
		server.receive({ kind: 'rules', rules: r });
		server.receive({ kind: 'start', start: TITLE });
		const start = server.run!;
		servePort(asPort(port2), server);
		const replies: unknown[] = [];
		asPort(port1).addEventListener('message', (e) => replies.push(e.data));
		// Posted past the transport: slice 1's amend, a run copy that would replace the server's.
		port1.postMessage({ kind: 'amend', run: { ...start, clock: 99_000 } });
		port1.postMessage({ kind: 'input', input: { ...record, tick: 0, presses: [] } });
		// Until the input's reply is in (#1979: a fixed 20 ms lost the race on a
		// loaded CI runner). The port keeps order, so a reply to the amend
		// would have come first.
		for (const until = Date.now() + 5000; !replies.length && Date.now() < until;)
			await new Promise<void>((done) => setTimeout(done, 5));
		expect(replies).toHaveLength(1);
		expect(isServerMessage(replies[0])).toBe(true);
		expect(server.tick).toBe(1);
		expect(server.run!.clock).toBeLessThan(99_000);
		port1.close();
	});
});

describe('the wire check (#835): only client messages reach the server', () => {
	const input = (over: Partial<InputRecord>): ClientMessage => ({
		kind: 'input',
		input: { ...record, ...over }
	});

	it('takes a clear and an input record carrying any press', () => {
		expect(isClientMessage({ kind: 'clear' })).toBe(true);
		for (const p of PRESSES) expect(isClientMessage(input({ presses: [p] }))).toBe(true);
		expect(isClientMessage(input({ presses: [...PRESSES] }))).toBe(true);
		expect(isClientMessage(input({ stick: null }))).toBe(true);
		expect(isClientMessage(JSON.parse(JSON.stringify(input({}))))).toBe(true);
	});

	it('takes an act of the right shape, and refuses one of the wrong', () => {
		expect(isClientMessage({ kind: 'act', act: { kind: 'suspend' } })).toBe(true);
		expect(isClientMessage({ kind: 'act', act: { kind: 'amend' } })).toBe(false);
		// The Victory choice and the ESC menu's End run (#1590).
		expect(isClientMessage({ kind: 'act', act: { kind: 'endless' } })).toBe(true);
		expect(isClientMessage({ kind: 'act', act: { kind: 'quit' } })).toBe(true);
		expect(isClientMessage({ kind: 'act' })).toBe(false);
	});

	it('refuses the same-thread messages, other versions, unknown presses and junk', () => {
		const r = rules();
		const refused: unknown[] = [
			{ kind: 'amend', run: createRun(r, 'title') },
			{ kind: 'rules', rules: r },
			{ kind: 'tick', tick: 0, step: {} },
			input({ v: (NET_VERSION + 1) as never }),
			input({ presses: ['warp' as Press] }),
			input({ tick: '3' as never }),
			{ kind: 'input' },
			{ kind: 'input', input: null },
			null,
			'clear',
			42
		];
		for (const x of refused) expect(isClientMessage(x)).toBe(false);
	});

	it("tells a server's reply from anything else", () => {
		expect(isServerMessage({ kind: 'tick', tick: 3, step: { run: {} } })).toBe(true);
		for (const x of [{ kind: 'clear' }, { kind: 'tick', tick: 3 }, null, 'tick'])
			expect(isServerMessage(x)).toBe(false);
	});
});

describe('a new run is a start the server builds (#835, no-amends 2)', () => {
	const every: RunStart = {
		from: 'chase',
		speed: 150,
		stages: [
			{ kind: 'song' },
			{ kind: 'doors' },
			{ kind: 'spare' },
			{ kind: 'repair', pose: 'rack', out: { x: 0, z: 1 } },
			{ kind: 'repair', pose: 'craft', out: null },
			{ kind: 'beacon', pose: 'strike', fireIn: 1200, shot: 'hatch' },
			{ kind: 'tram', pose: 'inside' }
		]
	};

	it('a start is plain data: it survives structuredClone and JSON, and the wire check takes it', () => {
		expect(structuredClone(every)).toEqual(every);
		const wire = JSON.parse(JSON.stringify({ kind: 'start', start: every }));
		expect(wire).toEqual({ kind: 'start', start: every });
		expect(isClientMessage(wire)).toBe(true);
		expect(isRunStart(every)).toBe(true);
	});

	it('refuses a start of the wrong shape', () => {
		const bad: unknown[] = [
			{ ...TITLE, from: 'moon' },
			{ ...TITLE, speed: Infinity },
			{ ...TITLE, speed: '0' },
			{ from: 'title', speed: 0 },
			{ ...TITLE, stages: [{ kind: 'warp' }] },
			{ ...TITLE, stages: [{ kind: 'repair', pose: 'nap', out: null }] },
			{ ...TITLE, stages: [{ kind: 'repair', pose: 'rack' }] },
			{ ...TITLE, stages: [{ kind: 'beacon', pose: 'cut', fireIn: 1, shot: 'nowhere' }] },
			{ ...TITLE, stages: [{ kind: 'tram', pose: 'roof' }] },
			null
		];
		for (const x of bad) {
			expect(isRunStart(x)).toBe(false);
			expect(isClientMessage({ kind: 'start', start: x })).toBe(false);
		}
	});

	it('the server builds the same run the client does, on its own side', () => {
		const r = rules({ intro: { ...defaultIntroTuning } });
		const server = createLocalServer();
		// A pipe that copies (a worker, a socket) shares no object: the client builds its own.
		const pipe = createLoopback(server);
		const client = createNetClient({
			send: (m) => pipe.send(m),
			onMessage: (l) => pipe.onMessage(l),
			close: () => pipe.close()
		});
		for (const start of [TITLE, DECK, { ...every, from: 'arrival' as const }]) {
			const run = client.start(start, r);
			expect(server.run).toEqual(run);
			expect(server.run).not.toBe(run);
			expect(run).toEqual(startRun(r, start));
		}
	});

	it("on the same thread the client holds the server's own run after a start or an act (#1176)", () => {
		const r = rules({ intro: { ...defaultIntroTuning } });
		const server = createLocalServer();
		const client = createNetClient(createLoopback(server));
		let run = client.start(DECK, r);
		expect(run).toBe(server.run);
		expect(run).toEqual(startRun(r, DECK));
		run = client.step(run, device().input, r).run;
		run = client.act(run, { kind: 'suspend' }, r);
		expect(run).toBe(server.run);
	});

	it('what the server keeps is a world with one player, and the run is that player’s view (#2427)', () => {
		const r = rules();
		const server = createLocalServer();
		const client = createNetClient(createLoopback(server));
		let run = client.start(DECK, r);
		expect(Object.keys(server.world?.players ?? {})).toEqual([SOLO]);
		for (let t = 0; t < 30; t++) run = client.step(run, device().input, r).run;
		expect(server.world!.clock).toBe(run.clock);
		expect(Object.values(server.world!.machines).map((m) => m.craft)).toEqual([run.craft]);
		expect(seatOf(server.world!, SOLO)).toEqual(run);
	});

	it('a start needs the rules first, and a stage the run cannot take leaves it as it was', () => {
		expect(() => createLocalServer().receive({ kind: 'start', start: TITLE })).toThrow(/rules/);
		const r = rules();
		// No arrival, spare, foot, beacon or tram in these rules: every stage is a no-op.
		expect(startRun(r, { ...every, from: 'title', speed: 0 })).toEqual(startRun(r, TITLE));
	});

	it('a replay is a new start: the client steps on from it and the server agrees', () => {
		const r = rules();
		const server = createLocalServer();
		const client = createNetClient(createLoopback(server));
		const d = device();
		let run = client.start(TITLE, r);
		for (let t = 0; t < 30; t++) run = client.step(run, d.input, r).run;
		run = client.start(TITLE, r);
		expect(run.clock).toBe(0);
		run = client.step(run, d.input, r).run;
		expect(server.run).toBe(run);
		// One step into the new run, not thirty-one into the old.
		expect(run.clock).toBeLessThan(30);
	});
});

describe('the capture and test probes are acts (#835, no-amends 2)', () => {
	const probes: RunAct[] = [
		{ kind: 'shieldProbe', hits: 3 },
		{ kind: 'ramCourse', back: 120 },
		{ kind: 'transfix', ahead: 40 },
		{ kind: 'transfix', ahead: null },
		{ kind: 'kill', from: { x: 0, y: 0, z: 50 } },
		{ kind: 'strand' }
	];

	it('each crosses the wire as plain data, and the server makes the same change', () => {
		const r = rules({ shield: { ...defaultShieldTuning }, death: pickDeath('') });
		for (const act of probes) {
			expect(isRunAct(JSON.parse(JSON.stringify(act)))).toBe(true);
			const server = createLocalServer();
			const client = createNetClient(createLoopback(server));
			const d = device();
			let run = client.start(TITLE, r);
			for (let t = 0; t < 10; t++) run = client.step(run, d.input, r).run;
			const before = run;
			run = client.act(run, act, r);
			expect(server.run).toEqual(run);
			expect(run).toEqual(applyAct(before, r, act));
			// And the next step carries on from the probed run, no amend.
			run = client.step(run, d.input, r).run;
			expect(server.run).toBe(run);
		}
	});

	it('the probes change what they say, and nothing without what they need', () => {
		const r = rules({ shield: { ...defaultShieldTuning }, death: pickDeath('') });
		const run = startRun(r, TITLE);
		expect(applyAct(run, r, { kind: 'shieldProbe', hits: 2 }).shield).not.toEqual(run.shield);
		expect(applyAct(run, rules({ shield: null }), { kind: 'shieldProbe', hits: 2 })).toEqual(run);
		expect(applyAct(run, r, { kind: 'kill', from: { x: 0, y: 0, z: 50 } }).death.mia).toBeTruthy();
		expect(
			applyAct(run, rules({ death: null }), { kind: 'kill', from: { x: 0, y: 0, z: 50 } })
		).toBe(run);
		expect(applyAct(run, r, { kind: 'strand' }).arrives).toBe(false);
		// No intruder in view: the line-up leaves the craft where it is.
		expect(applyAct(run, r, { kind: 'ramCourse', back: 120 })).toBe(run);
	});

	it('the probes are listed for a hosted server to refuse, and a shape off the wire is checked', () => {
		for (const k of PROBE_ACTS) expect(probes.some((p) => p.kind === k)).toBe(true);
		const bad: unknown[] = [
			{ kind: 'shieldProbe', hits: 1e9 },
			{ kind: 'shieldProbe', hits: 1.5 },
			{ kind: 'ramCourse' },
			{ kind: 'transfix' },
			{ kind: 'kill', from: { x: 0, y: 0 } }
		];
		for (const x of bad) expect(isRunAct(x)).toBe(false);
	});
});
