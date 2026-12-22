// A cutscene holds the pilot, never the trams (#2560): whoever rides one when
// a wave breaks in, or the Destroid fires, is still aboard when it ends. On
// the real city's rules, the pilot staged in a car (core/city/tramPose).
import { describe, expect, it } from 'vitest';
import { beaconPose } from '../beacon/pose';
import { cutWatching } from '../beacon/cutscene';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { STEP_MS } from '../loop';
import { sub } from '../math';
import { cityRulesData, type GuardianCode } from '../net';
import { buildCityRules } from '../net/cityRules';
import * as onFoot from '../onfoot';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { aboard, cabinAt } from '../world/movers';
import { WAVES } from '../waves/waves';
import { tramPose } from './tramPose';
import { NO_HOLDS, tramFrame, tramState } from './trams';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rulesOf = (seed: number): RunRules =>
	buildCityRules(
		cityRulesData(`?cityseed=${seed}`, { seed, lowPower: false, arrival: true }),
		code
	);

/** Hands off, but for the skip when `skip` says. */
const hands = (skip = false): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	foot: () => onFoot.STAND_STILL,
	skip: () => skip
});

const frameOf = (run: Run, rules: RunRules) =>
	tramFrame(rules.foot!.tram!, run.clock / 1000, run.tramHolds ?? NO_HOLDS);
const trainOf = (run: Run, rules: RunRules) =>
	tramState(rules.foot!.tram!, 0, run.clock / 1000, run.tramHolds?.[0] ?? 0);

/** The pilot aboard track 0's train, stood `seconds` on, an item put down on the car's floor by them. */
function riding(rules: RunRules, seconds: number): Run {
	const start = createRun(rules, 'chase', 150);
	let run = tramPose(start, rules, 'inside')!;
	expect(run).toBeTruthy();
	const at = { ...run.foot!.position, x: run.foot!.position.x + 1 };
	run = {
		...run,
		hand: {
			next: 1,
			dropped: [{ id: 0, item: { kind: 'kit', heldMs: 0, rack: 0 }, at, yaw: 0, downAt: run.clock }]
		}
	};
	for (let i = 0; i < (seconds * 1000) / STEP_MS; i++) run = stepRun(run, hands(), rules).run;
	expect(cabinAt(frameOf(run, rules), run.foot!.position)?.mover).toBe(0);
	return run;
}

/** That run with its next wave about to break in, stepped to the blast. */
function toBlast(run: Run, rules: RunRules): Run {
	const waves = { index: 0, phase: 'rumble', phaseMs: WAVES.rumbleMs, escorts: [] } as const;
	let out: Run = { ...run, lead: null, waves };
	for (let i = 0; i < 5 && !out.raid?.scene; i++) out = stepRun(out, hands(), rules).run;
	expect(out.raid?.scene).toBeTruthy();
	return out;
}

/** Steps while `on`, the skip pressed on step `skipAt`; then a second more, in play. */
function watch(from: Run, rules: RunRules, on: (run: Run) => boolean, skipAt = -1): Run {
	let run = from;
	let steps = 0;
	for (; on(run) && steps < (60 * 1000) / STEP_MS; steps++) {
		const was = run;
		run = stepRun(run, hands(steps === skipAt), rules).run;
		// Drawn between steps as the train is.
		expect(run.footBefore).toBe(was.foot);
	}
	expect(on(run)).toBe(false);
	if (skipAt >= 0) expect(steps).toBe(skipAt + 1);
	for (let i = 0; i < 1000 / STEP_MS; i++) run = stepRun(run, hands(), rules).run;
	return run;
}

/** `after` rides where `before` did: the pilot and the item, in the same place in the train. */
function stillAboard(before: Run, after: Run, rules: RunRules) {
	const place = (run: Run) => sub(run.foot!.position, frameOf(run, rules).at[0]!);
	const lies = (run: Run) => sub(run.hand!.dropped[0]!.at, frameOf(run, rules).at[0]!);
	expect(after.death.mia).toBeNull();
	expect(place(after).x, 'the pilot along the train').toBeCloseTo(place(before).x, 3);
	expect(place(after).y, 'the pilot on its floor').toBeCloseTo(place(before).y, 3);
	expect(lies(after).x, 'the item along the train').toBeCloseTo(lies(before).x, 3);
	expect(lies(after).y, 'the item on its floor').toBeCloseTo(lies(before).y, 3);
	expect(aboard(frameOf(after, rules), after.foot!.position)).toBe(true);
}

const raidOn = (run: Run) => !!run.raid?.scene;

describe('riding a tram through a cutscene (#2560)', () => {
	it.each([
		[5, 22],
		[7, 26]
	])('city %i: a wave breaks in between stations, the pilot rides on', (seed, seconds) => {
		const rules = rulesOf(seed);
		const blast = toBlast(riding(rules, seconds), rules);
		expect(Math.abs(trainOf(blast, rules).v)).toBeGreaterThan(5);
		const after = watch(blast, rules, raidOn);
		// It went on under the scene: the train is not held for them.
		expect(Math.abs(after.foot!.position.x - blast.foot!.position.x)).toBeGreaterThan(50);
		stillAboard(blast, after, rules);
	});

	// Both from the one ride: its city's rules and its walk to speed are the slow part.
	const five = rulesOf(5);
	let shared: Run | null = null;
	const ridden = () => (shared ??= riding(five, 22));

	it('skipped after a second, the pilot is aboard', () => {
		const rules = five;
		const blast = toBlast(ridden(), rules);
		stillAboard(blast, watch(blast, rules, raidOn, 60), rules);
	});

	it("the Destroid's cutscene: the pilot rides on", () => {
		const rules = five;
		const run = ridden();
		const { beacon } = beaconPose(run, rules, 'cut')!;
		const struck: Run = { ...run, beacon: beacon! };
		const cut = rules.beacon!.cut!.tuning;
		const on = (r: Run) => cutWatching(r.beacon, r.clock, cut, rules.beacon!.tuning);
		expect(on(struck)).toBe(true);
		const after = watch(struck, rules, on);
		expect(Math.abs(after.foot!.position.x - struck.foot!.position.x)).toBeGreaterThan(50);
		stillAboard(struck, after, rules);
	});
});
