/**
 * The biome card holds the player's run in core, not the page's feed of steps
 * (#2426; spec section 10, phase 4a item 4, the #1942 audit's SIM-11 / PRS-10).
 *
 * Before this the page held the run by skipping `netClient.step` while the card
 * was up (`cardHolds` in main.ts), so the client's ticks and records stopped
 * with it: a rule about time that lived only on one client. Now the card is the
 * run's (the player's, as #1604 made hit-stop and MIA the screen's): raised and
 * told the biome is drawn by acts, stepped on the fixed tick inside `stepRun`,
 * which holds that run's clock while it is up. The client steps every tick.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { STEP_MS } from '../loop';
import { defaultMissionTuning } from '../mission/sequencer';
import { stepReads, stepRun, type Run, type RunInput, type RunRules } from '../run';
import {
	applyAct,
	createLoopback,
	createNetClient,
	isRunAct,
	startRun,
	type RunAct,
	type RunStart
} from '../net';
import { defaultCardTuning } from './card';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const rules: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	spawn: { position: { x: 0, y: 60, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } }
};
const start: RunStart = { from: 'chase', speed: 0, stages: [] };
const input: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0.3, yaw: 0.1, roll: 0, throttle: 1, boost: false })
};
const raise: RunAct = { kind: 'card', entry: 'start', cut: false };
const shown: RunAct = { kind: 'shown' };
const stepsFor = (ms: number) => Math.ceil(ms / STEP_MS);

const client = () => createNetClient(createLoopback());

describe('the biome card holds the player in core (#2426)', () => {
	it('raised by an act, it holds the run’s clock while the client steps every tick', () => {
		const c = client();
		let run = c.start(start, rules);
		run = c.act(run, raise, rules);
		expect(run.card?.phase).toBe('black');
		const clock = run.clock;
		const tick = c.tick;
		for (let i = 0; i < 30; i++) {
			const step = c.step(run, input, rules);
			expect(step.held).toBe('card');
			run = step.run;
		}
		expect(c.tick).toBe(tick + 30);
		expect(run.clock).toBe(clock);
		expect(run.card?.phase).toBe('black');
		expect(run.card?.phaseMs).toBeCloseTo(30 * STEP_MS);
	});

	it('under the card the step reads no stick and no skip', () => {
		const run = applyAct(startRun(rules, start), rules, raise);
		expect(stepReads(run, rules)).toEqual({ stick: false, skip: false });
	});

	it('told the biome is drawn by an act, it fades, opens, and the run’s clock starts', () => {
		const c = client();
		let run = c.start(start, rules);
		run = c.act(run, raise, rules);
		run = c.act(run, shown, rules);
		const clock = run.clock;
		const held = stepsFor(defaultCardTuning.minMs) + stepsFor(defaultCardTuning.fadeMs);
		for (let i = 0; i < held; i++) run = c.step(run, input, rules).run;
		expect(run.card?.phase).toBe('open');
		expect(run.clock).toBe(clock);
		const step = c.step(run, input, rules);
		expect(step.held).toBeUndefined();
		expect(step.run.clock).toBe(clock + STEP_MS);
	});

	it('never told, it gives up at the cap rather than hold the run on black', () => {
		let run = applyAct(startRun(rules, start), rules, raise);
		for (let i = 0; i < stepsFor(defaultCardTuning.capMs); i++)
			run = stepRun(run, input, rules).run;
		expect(run.card?.phase).toBe('fade');
		expect(run.card?.capped).toBe(true);
	});

	it('reduced motion cuts: no fade', () => {
		let run = applyAct(startRun(rules, start), rules, { ...raise, cut: true } as RunAct);
		run = applyAct(run, rules, shown);
		for (let i = 0; i < stepsFor(defaultCardTuning.minMs); i++)
			run = stepRun(run, input, rules).run;
		expect(run.card?.phase).toBe('open');
	});

	it('steps the same through the loopback as directly, card and all', () => {
		const direct = (() => {
			let run = applyAct(startRun(rules, start), rules, raise);
			const runs: Run[] = [];
			for (let i = 0; i < 200; i++) {
				if (i === 20) run = applyAct(run, rules, shown);
				run = stepRun(run, input, rules).run;
				runs.push(run);
			}
			return runs;
		})();
		const c = client();
		let run = c.start(start, rules);
		run = c.act(run, raise, rules);
		for (let i = 0; i < 200; i++) {
			if (i === 20) run = c.act(run, shown, rules);
			run = c.step(run, input, rules).run;
			// As it would cross the wire. Not the string: the server's view puts its keys in its own order (#2427).
			expect(JSON.parse(JSON.stringify(run))).toEqual(JSON.parse(JSON.stringify(direct[i])));
		}
		expect(run.card?.phase).toBe('open');
	});

	it('its acts pass the wire check, and malformed ones do not', () => {
		expect(isRunAct(raise)).toBe(true);
		expect(isRunAct({ kind: 'card', entry: 'arrival', cut: true })).toBe(true);
		expect(isRunAct(shown)).toBe(true);
		expect(isRunAct({ kind: 'card', entry: 'space', cut: false })).toBe(false);
		expect(isRunAct({ kind: 'card', entry: 'start' })).toBe(false);
	});
});
