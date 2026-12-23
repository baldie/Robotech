import { describe, expect, it } from 'vitest';
import { SCRIPTS, rulesOf, type Script } from '../golden.checks';
import { pickedUp, type Run } from '../run';
import { NET_VERSION, type InputRecord, type ServerMessage } from './messages';
import { createLocalServer } from './server';
import { jsonUnsafe, throughJson } from './json.checks';

/**
 * The run survives JSON (#1979): phase 4b sends a step's reply over a socket
 * as JSON, which writes `±Infinity` as `null`. A run that said "never" with
 * `-Infinity` would read back as "at 0": B's HUD flashing a fresh hit, the
 * shield and meter timers restarting. `net.test.ts` checks structuredClone,
 * which keeps Infinity, so it never caught this.
 */

/** A city run with the economy (dolls in a wallet), from the arrival. */
const CITY: Script = {
	...SCRIPTS.find((s) => s.name === 'city brawl')!,
	name: 'json',
	search: '&economy=on'
};

const input = (tick: number, fire: boolean): InputRecord => ({
	v: NET_VERSION,
	tick,
	presses: [],
	stick: {
		intent: { pitch: 0, yaw: 0.2, roll: 0, throttle: 0.7, boost: false },
		foot: { forward: 0, right: 0, turn: 0, tilt: 0, sprint: false, jump: false }
	},
	held: { fire, transformDown: false, exitDown: false, look: 0, aim: null }
});

describe('a step reply crosses the wire as JSON (#1979)', () => {
	it('fires, is hit, takes a doll on the step and loses a machine: every reply equals its JSON round trip', () => {
		const rules = rulesOf(CITY);
		const server = createLocalServer();
		server.receive({ kind: 'rules', rules });
		server.receive({ kind: 'start', start: CITY.start });
		const replies: ServerMessage[] = [];
		const runs: Run[] = [];
		for (let t = 0; t < 180; t++) {
			if (t === 40) server.receive({ kind: 'act', act: { kind: 'shieldProbe', hits: 1 } });
			if (t === 120)
				server.receive({ kind: 'act', act: { kind: 'kill', from: { x: 0, y: 0, z: 30 } } });
			const reply = server.receive({ kind: 'input', input: input(t, t % 3 !== 0) })!;
			replies.push(reply);
			runs.push(reply.step.run);
		}
		// The script did what it is for: the gun fired, the shield took a hit,
		// and the machine was lost.
		expect(runs.some((r) => r.meters !== null && Number.isFinite(r.meters?.gunIdleMs ?? NaN))).toBe(
			true
		);
		expect(runs.some((r) => typeof r.shield.hitAt === 'number' && r.shield.hitAt > 0)).toBe(true);
		expect(runs.at(-1)!.death.mia).toBeTruthy();

		// A doll picked up on the step (#2425: a rooftop one a machine set down beside)
		// crosses too: the run's list of what is taken, and the step's word of it.
		const doll = rules.dolls?.spots[0]?.id;
		expect(doll, 'the economy lays out rooftop dolls').toBeTruthy();
		const took = pickedUp(
			{ run: replies[100]!.step.run, contact: null, hit: null, roofDoll: doll! },
			rules
		);
		expect(took.run.collected).toEqual([doll]);
		expect(took.collected?.map((c) => c.id)).toEqual([doll]);
		expect(jsonUnsafe(took, 'the doll')).toEqual([]);
		expect(throughJson(took)).toEqual(took);

		for (const [t, reply] of replies.entries()) {
			expect(jsonUnsafe(reply, `tick ${t}`)).toEqual([]);
			expect(throughJson(reply)).toEqual(reply);
		}
	});

	it('the run as each golden script starts it carries no Infinity', () => {
		for (const script of SCRIPTS) {
			const server = createLocalServer();
			server.receive({ kind: 'rules', rules: rulesOf(script) });
			server.receive({ kind: 'start', start: script.start });
			const reply = server.receive({ kind: 'input', input: input(0, true) })!;
			expect(jsonUnsafe(reply, script.name)).toEqual([]);
			expect(throughJson(reply)).toEqual(reply);
		}
	});
});
