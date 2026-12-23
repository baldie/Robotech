// The slower cases of stepWorld.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { type InputRecord } from '../net';
import { createLatches, handsOnly, latch, replayInput } from '../net/input';
import { record } from '../net/mp/script.checks';
import { type StartStage } from '../net/start';
import * as onFoot from '../onfoot';
import { stepRun, type RunRules } from '../run';
import { fingerprint } from '../world/fingerprint';
import { afoot, ownCity, rules, start, two, walking } from './stepWorld.checks';
import { createWorld, seatOf, SOLO, stepWorld } from './world';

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
		const again = played(JSON.parse(JSON.stringify(records)) as typeof records, ownCity());
		expect(first.clock).toBeCloseTo(start(rules).clock + 120 * STEP_MS, 6);
		expect(fingerprint(again)).toBe(fingerprint(first));
		// Not one that stood still: the same records but for one press end elsewhere.
		const other = records.map((r, t) =>
			t === 40 ? { ...r, ada: { ...r['ada']!, presses: [] } } : r
		);
		expect(fingerprint(played(other, rules))).not.toBe(fingerprint(first));
	});
});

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
