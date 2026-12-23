/**
 * What is a tap and what is a hold is the step's to say (#2430; multiplayer
 * spec section 10, phase 4a item 8): a record carries only which buttons are
 * down and which were let go, and each player's own run times them.
 */
import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import * as onFoot from '../onfoot';
import { createWorld, joinWorld, seatOf, stepWorld, type World } from '../players/world';
import type { Run, RunInput, RunRules } from '../run';
import { buildCityRules } from './cityRules';
import { createLatches, handsOnly, latch, replayInput, sampleInput } from './input';
import { PRESSES, type InputRecord, type Press } from './messages';
import { isWireRecord, toWire } from './mp/wire';
import { record } from './mp/script.checks';
import { cityRulesData, type GuardianCode } from './rules';
import { createLocalServer } from './server';
import { startRun, type RunStart } from './start';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const city = (search = '') =>
	buildCityRules(
		cityRulesData(`?cityseed=5${search}`, { seed: 5, lowPower: false, arrival: false }),
		code
	);
const rules = city();
const FLYING: RunStart = { from: 'chase', speed: 150, stages: [] };
/** On foot beside a damaged Veritech, the kit in hand: a tap gets in, a hold repairs. */
const REPAIRING: RunStart = {
	from: 'chase',
	speed: 150,
	stages: [{ kind: 'repair', pose: 'craft', out: null }]
};
/** The tick a press kept down becomes a hold on. */
const HOLD_TICKS = Math.ceil(HOLDS.press / STEP_MS - 1e-6);

type Hands = { transform?: boolean; exit?: boolean; presses?: readonly string[] };
const said = (tick: number, { transform, exit, presses = [] }: Hands): InputRecord => {
	const base = record(tick, { presses: presses as Press[], foot: onFoot.STAND_STILL });
	const held = { ...base.held, transformDown: !!transform, exitDown: !!exit };
	return JSON.parse(JSON.stringify({ ...base, held })) as InputRecord;
};

/** A world stepped from what each player's records say. */
function session(world: World, r: RunRules = rules) {
	const latches = createLatches();
	let tick = 0;
	return {
		at: (id: string) => seatOf(world, id),
		/** `n` ticks with everybody's hands so. */
		step(n: number, hands: Record<string, Hands>) {
			for (let i = 0; i < n; i++, tick++) {
				const inputs: Record<string, RunInput> = {};
				for (const [id, h] of Object.entries(hands)) {
					const sent = said(tick, h);
					latch(latches.of(id), sent);
					inputs[id] = replayInput(latches.of(id), handsOnly(sent));
				}
				world = stepWorld(world, inputs, r).world;
			}
		}
	};
}
const alone = (start: RunStart, r = rules) => session(createWorld(startRun(r, start), 'ada'), r);
const form = (run: Run) => run.mode!.form;
const DOWN = { transform: true };
const LET_GO = { presses: ['transformUp'] };

describe('the transform’s tap and hold are timed in the step (#2430)', () => {
	it('let go early it is a tap, on the release', () => {
		const s = alone(FLYING);
		s.step(HOLD_TICKS - 1, { ada: DOWN });
		expect(form(s.at('ada'))).toBe('fighter');
		s.step(1, { ada: LET_GO });
		expect(form(s.at('ada'))).toBe('guardian');
	});

	it('down and up between two ticks it is still a tap', () => {
		const s = alone(FLYING);
		s.step(1, { ada: LET_GO });
		expect(form(s.at('ada'))).toBe('guardian');
	});

	it('kept down it is a hold the moment the time is up, once, and its release is nothing', () => {
		const s = alone(FLYING);
		s.step(HOLD_TICKS - 1, { ada: DOWN });
		expect(form(s.at('ada'))).toBe('fighter');
		s.step(1, { ada: DOWN });
		expect(form(s.at('ada'))).toBe('battloid');
		s.step(3 * HOLD_TICKS, { ada: DOWN });
		s.step(1, { ada: LET_GO });
		s.step(10, { ada: {} });
		expect(form(s.at('ada'))).toBe('battloid');
	});

	it('let go and pressed again in one tick it is a tap and a new press', () => {
		const s = alone(FLYING);
		s.step(HOLD_TICKS - 1, { ada: DOWN });
		s.step(1, { ada: { ...DOWN, ...LET_GO } });
		expect(form(s.at('ada'))).toBe('guardian');
		s.step(HOLD_TICKS - 2, { ada: DOWN });
		expect(form(s.at('ada'))).toBe('guardian');
	});

	it('gone without a release (the device cleared, the hold chip let go) it starts again from nothing', () => {
		const s = alone(FLYING);
		s.step(HOLD_TICKS - 1, { ada: DOWN });
		s.step(1, { ada: {} });
		s.step(HOLD_TICKS - 1, { ada: DOWN });
		expect(form(s.at('ada'))).toBe('fighter');
		s.step(1, { ada: DOWN });
		expect(form(s.at('ada'))).toBe('battloid');
	});

	it('is each player’s own', () => {
		const both = joinWorld(
			createWorld(startRun(rules, FLYING), 'ada'),
			'ben',
			startRun(rules, FLYING)
		);
		const s = session(both);
		s.step(HOLD_TICKS - 1, { ada: DOWN, ben: {} });
		s.step(1, { ada: DOWN, ben: DOWN });
		s.step(1, { ada: DOWN, ben: LET_GO });
		expect(form(s.at('ada'))).toBe('battloid');
		expect(form(s.at('ben'))).toBe('guardian');
	});

	it('a clear message drops a press half held', () => {
		const server = createLocalServer();
		server.receive({ kind: 'rules', rules });
		server.receive({ kind: 'start', start: FLYING });
		const send = (tick: number, hands: Hands) =>
			server.receive({ kind: 'input', input: said(tick, hands) });
		for (let t = 0; t < HOLD_TICKS - 1; t++) send(t, DOWN);
		server.receive({ kind: 'clear' });
		for (let t = 0; t < HOLD_TICKS - 1; t++) send(HOLD_TICKS + t, DOWN);
		expect(form(server.run!)).toBe('fighter');
		send(2 * HOLD_TICKS, DOWN);
		expect(form(server.run!)).toBe('battloid');
	});
});

describe('the Use’s tap and hold are timed in the step (#2430)', () => {
	it('kept down it repairs from the hold on', () => {
		const s = alone(REPAIRING);
		s.step(1, { ada: { exit: true, presses: ['exit'] } });
		s.step(HOLD_TICKS - 2, { ada: { exit: true } });
		expect(s.at('ada').repair!.heldMs).toBe(0);
		s.step(10, { ada: { exit: true } });
		expect(s.at('ada').repair!.heldMs).toBeCloseTo(10 * STEP_MS, 6);
		s.step(1, { ada: { presses: ['exitUp'] } });
		expect(s.at('ada').foot).not.toBeNull();
	});

	it('let go early it is a tap: in', () => {
		const s = alone(REPAIRING);
		s.step(1, { ada: { exit: true, presses: ['exit'] } });
		s.step(3, { ada: { exit: true } });
		expect(s.at('ada').foot).not.toBeNull();
		s.step(1, { ada: { presses: ['exitUp'] } });
		expect(s.at('ada').foot).toBeNull();
	});

	it('under `?usekey=old` a press is a hold at once, and never a tap', () => {
		const old = city('&usekey=old');
		const s = alone(REPAIRING, old);
		s.step(2, { ada: { exit: true, presses: ['exit'] } });
		expect(s.at('ada').repair!.heldMs).toBeCloseTo(2 * STEP_MS, 6);
		s.step(1, { ada: { presses: ['exitUp'] } });
		expect(s.at('ada').foot).not.toBeNull();
	});
});

describe('a record says what the hands did, never that it was a tap or a hold (#2430)', () => {
	const device: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
		transformDown: () => true,
		transformUp: () => true,
		exitDown: () => true,
		exitUp: () => true,
		hold: () => true,
		exitTap: () => true
	};

	it('is sampled as the buttons down and the ones let go', () => {
		const out = sampleInput(device, 0, { stick: true, skip: false });
		expect(out.presses).toEqual(['transformUp', 'exitUp']);
		expect(out.held).toEqual({
			fire: false,
			transformDown: true,
			exitDown: true,
			look: 0,
			aim: null
		});
	});

	it('names no tap and no hold on the wire', () => {
		expect(PRESSES).not.toContain('hold');
		expect(PRESSES).not.toContain('exitTap');
		const wire = toWire(said(0, { transform: true, exit: true }));
		expect(wire.held).toMatchObject({ transformDown: true, exitDown: true });
		expect(isWireRecord(wire)).toBe(true);
		expect(isWireRecord({ ...wire, presses: ['hold'] })).toBe(false);
	});
});
