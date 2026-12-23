import { MessageChannel } from 'node:worker_threads';
import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { InputIntent } from '../input/intent';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import {
	buildSpaceRules,
	createLocalServer,
	isClientMessage,
	isRulesData,
	servePort,
	spaceRulesData,
	type GuardianCode,
	type Port,
	NET_VERSION,
	type Press,
	type SpaceRulesData,
	viewOf
} from '.';
import { SOLO } from '../players/id';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim } };

/** A device the shape of today's: press latches a read clears, a stick that wanders. */
function device() {
	const pending = new Set<Press>();
	let fire = false;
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
		battloid: take('battloid'),
		fire: () => fire,
		missile: take('missile'),
		exit: take('exit'),
		drop: take('drop'),
		skip: take('skip')
	};
	return {
		input,
		/** Before step `t`: launch at 5, a transform and a missile now and then, the trigger in bursts. */
		beat(t: number) {
			if (t === 5) pending.add('launch');
			if (t % 97 === 40) pending.add('transform');
			if (t % 61 === 30) pending.add('missile');
			fire = t % 50 < 12;
		}
	};
}

const TICKS = 360;

/** The run after `TICKS` steps of the scripted device, every step through `step`. */
function play(start: Run, step: (run: Run, input: RunInput) => Run): Run {
	const d = device();
	let run = start;
	for (let t = 0; t < TICKS; t++) {
		d.beat(t);
		run = step(run, d.input);
	}
	return run;
}

const direct = (rules: RunRules) => (run: Run, input: RunInput) => stepRun(run, input, rules).run;

describe('space rules from data (#835 slice 3)', () => {
	it('is plain data: the same through structuredClone and JSON', () => {
		for (const search of ['', '?intro=0', '?shield=off&enemy=off', '?shieldregen=old']) {
			const data = spaceRulesData(search);
			expect(structuredClone(data)).toEqual(data);
			expect(JSON.parse(JSON.stringify(data))).toEqual(data);
			expect(isRulesData(data)).toBe(true);
		}
		expect(isRulesData({ world: 'city', search: '' })).toBe(false);
		expect(isRulesData({ ...spaceRulesData(''), search: 3 })).toBe(false);
		expect(isRulesData(null)).toBe(false);
	});

	it('keeps the tunings it is given, by reference, so the dev panel edits them live', () => {
		const flight = spaceRulesData('').flight;
		const rules = buildSpaceRules(spaceRulesData('', { flight }), code);
		expect(rules.flight).toBe(flight);
	});

	it('reads the kill switches from the query string', () => {
		const on = buildSpaceRules(spaceRulesData(''), code);
		expect(on.shield).not.toBeNull();
		expect(on.guardian?.space).toBeTruthy();
		expect(on.intruderAi).not.toBeNull();
		expect(buildSpaceRules(spaceRulesData('?shield=off'), code).shield).toBeNull();
		expect(buildSpaceRules(spaceRulesData('?spacetransform=off'), code).guardian).toBeNull();
		expect(buildSpaceRules(spaceRulesData('?enemy=off'), code).intruderAi).toBeNull();
		expect(buildSpaceRules(spaceRulesData('?intro=0'), code).intro).toBeNull();
		// No Guardian code loaded: a fighter only, as on the page before the chunk arrives.
		expect(buildSpaceRules(spaceRulesData(''), null).guardian).toBeNull();
	});

	for (const search of ['', '?intro=0']) {
		it(`plays the same run from the copied data as from the original ('${search}')`, () => {
			const data = spaceRulesData(search);
			const here = buildSpaceRules(data, code);
			const there = buildSpaceRules(structuredClone(data), code);
			const a = play(createRun(here, 'title'), direct(here));
			const b = play(createRun(there, 'title'), direct(there));
			expect(b).toEqual(a);
			// The run went somewhere: launched, flew, and the clock ran.
			expect(a.clock).toBeGreaterThan(0);
			expect(a.craft.position).not.toEqual(createRun(here, 'title').craft.position);
		});
	}

	it('the server builds the rules from `world` and steps as the page does', () => {
		const data = spaceRulesData('?intro=0');
		const rules = buildSpaceRules(data, code);
		const start = createRun(rules, 'title');
		const server = createLocalServer({ guardian: code });
		server.receive({ kind: 'world', world: structuredClone(data) });
		server.receive({ kind: 'start', start: { from: 'title', speed: 0, stages: [] } });
		expect(server.rules).not.toBe(rules);
		let tick = 0;
		const viaServer = play(start, (_, input) => {
			const reply = server.receive({
				kind: 'input',
				input: {
					v: NET_VERSION,
					tick: tick++,
					presses: (['launch', 'transform', 'missile'] as const).filter((p) => input[p]?.()),
					stick: { intent: input.intent(), foot: null },
					held: {
						fire: !!input.fire?.(),
						transformDown: false,
						exitDown: false,
						look: 0,
						aim: null
					}
				}
			});
			expect(reply.step.run).toEqual(viewOf(server.world!, SOLO, server.rules!));
			return server.run!;
		});
		expect(viaServer).toEqual(play(start, direct(rules)));
	});

	it('crosses a real message channel: the server takes `world` off the wire', async () => {
		const channel = new MessageChannel();
		const server = createLocalServer({ guardian: code });
		const stop = servePort(channel.port2 as unknown as Port, server);
		const world: SpaceRulesData = spaceRulesData('?intro=0');
		const message = { kind: 'world', world };
		expect(isClientMessage(message)).toBe(true);
		expect(isClientMessage({ kind: 'world', world: { world: 'space' } })).toBe(false);
		channel.port1.postMessage(message);
		await new Promise((done) => setTimeout(done, 20));
		expect(server.rules?.guardian?.space).toBeTruthy();
		expect(server.rules?.spaceGun).toBeTruthy();
		stop();
		channel.port1.close();
		channel.port2.close();
	});
});
